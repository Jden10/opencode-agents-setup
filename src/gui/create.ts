import { lstat, mkdir, realpath, stat, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import type { CategoryId, CreateKind, DiscoveryFile } from "./contract"
import { isInside, isInsideOrEqual } from "./discovery"

/**
 * Creation of one starter file. Runs only in the Electron main process.
 *
 * The window sends a kind, a name and an optional one-line description. This
 * module builds the path itself from the fixed source directories, so a file
 * name can never contain a separator or leave the scope root. A file is never
 * overwritten: the write uses the `wx` flag, and an existing target, a missing
 * permission or a symlinked parent directory is reported instead.
 *
 * New files are UTF-8 without a BOM and with LF newlines. Every kind gets a
 * small template with the frontmatter fields OpenCode reads and a short hint.
 */

const MAX_NAME_LENGTH = 48
const MAX_DESCRIPTION_LENGTH = 200
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u

const CATEGORY_FOR_KIND: Record<CreateKind, CategoryId> = {
  agent: "agents",
  skill: "skills",
  command: "commands",
  instructions: "instructions",
}

const DEFAULT_DESCRIPTION: Record<CreateKind, string> = {
  agent: "Кратко опишите, когда использовать этого агента.",
  skill: "Кратко опишите, что делает этот skill.",
  command: "Кратко опишите, что делает эта команда.",
  instructions: "",
}

export interface CreateTextFileInput {
  kind: CreateKind
  name: string
  description?: string
}

export interface CreateTextFileResult {
  category: CategoryId
  file: DiscoveryFile
}

function fail(code: string): Error {
  return new Error(code)
}

/**
 * Validates the name typed in the window. Unicode letters and digits are
 * allowed, plus `-` and `_`; spaces, dots, separators and the reserved Windows
 * device names are not.
 */
export function normalizeName(value: string): string {
  const name = value.trim()

  if (name.length < 1 || name.length > MAX_NAME_LENGTH) throw fail("invalid-name")
  if (!NAME_PATTERN.test(name)) throw fail("invalid-name")
  if (WINDOWS_RESERVED.test(name)) throw fail("invalid-name")

  return name
}

/** One line for the frontmatter, with a useful default per kind. */
export function normalizeDescription(value: string | undefined, kind: CreateKind): string {
  const text = (value ?? "").replace(/\s+/gu, " ").trim()

  if (text.length > MAX_DESCRIPTION_LENGTH) throw fail("invalid-description")

  return text || DEFAULT_DESCRIPTION[kind]
}

function agentTemplate(name: string, description: string): string {
  return `---
description: ${JSON.stringify(description)}
mode: subagent
---

# ${name}

Кратко опишите, для каких задач нужен этот агент.

## Инструкции

- Добавьте правила, ограничения и примеры.
`
}

function skillTemplate(name: string, description: string): string {
  return `---
name: ${JSON.stringify(name)}
description: ${JSON.stringify(description)}
---

# ${name}

Кратко опишите, что делает этот skill.

## Когда использовать

- Перечислите задачи, при которых его нужно загрузить.

## Инструкции

1. Опишите порядок действий.
2. Укажите важные ограничения.
`
}

function commandTemplate(description: string): string {
  return `---
description: ${JSON.stringify(description)}
---

Задача: $ARGUMENTS

Шаги:
1. Изучи релевантные файлы проекта.
2. Внеси изменения.
3. Проверь результат и опиши, что сделано.
`
}

function instructionsTemplate(): string {
  return `# AGENTS.md

Краткие правила для агентов OpenCode.

## Общие указания

- Соблюдай существующий стиль кода и структуру проекта.
- Не удаляй чужие изменения без подтверждения.

## Проверка

- Запускай тесты, линтер и проверку типов после правок.
`
}

export function templateFor(kind: CreateKind, name: string, description: string): string {
  if (kind === "agent") return agentTemplate(name, description)
  if (kind === "skill") return skillTemplate(name, description)
  if (kind === "command") return commandTemplate(description)

  return instructionsTemplate()
}

/** Relative path of the new file inside the scope root. */
export function relativePathFor(
  scope: "global" | "project",
  kind: CreateKind,
  name: string,
): string {
  if (kind === "instructions") return "AGENTS.md"

  const base = scope === "global" ? "" : ".opencode"

  if (kind === "skill") return path.join(base, "skills", name, "SKILL.md")

  return path.join(base, kind === "agent" ? "agents" : "commands", `${name}.md`)
}

/**
 * Creates the parent directory when it is missing and confirms that its real
 * path stays inside the scope root. An existing file, a symlink or a junction
 * in place of the directory is rejected.
 */
async function ensureDirectory(root: string, directory: string): Promise<void> {
  let info: Awaited<ReturnType<typeof lstat>> | undefined

  try {
    info = await lstat(directory)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw fail("create-failed")
  }

  if (!info) {
    try {
      await mkdir(directory, { recursive: true })
    } catch {
      throw fail("create-failed")
    }
  } else if (!info.isDirectory() || info.isSymbolicLink()) {
    throw fail("file-not-allowed")
  }

  let resolved: string
  try {
    resolved = await realpath(directory)
  } catch {
    throw fail("create-failed")
  }

  if (!isInsideOrEqual(root, resolved)) throw fail("file-not-allowed")
}

export async function createTextFile(
  root: string,
  scope: "global" | "project",
  input: CreateTextFileInput,
  signal: AbortSignal,
): Promise<CreateTextFileResult> {
  if (signal.aborted) throw fail("aborted")

  const name = normalizeName(input.name)
  const description = normalizeDescription(input.description, input.kind)
  const relative = relativePathFor(scope, input.kind, name)
  const target = path.join(root, relative)

  await ensureDirectory(root, path.dirname(target))

  let existing: Awaited<ReturnType<typeof lstat>> | undefined
  try {
    existing = await lstat(target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw fail("create-failed")
  }

  if (existing) throw fail("file-exists")

  if (signal.aborted) throw fail("aborted")

  const content = templateFor(input.kind, name, description)

  try {
    await writeFile(target, Buffer.from(content, "utf8"), { flag: "wx", signal })
  } catch (error) {
    if (signal.aborted) throw error
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw fail("file-exists")
    throw fail("create-failed")
  }

  let resolved: string
  try {
    resolved = await realpath(target)
  } catch {
    throw fail("create-failed")
  }

  if (!isInside(root, resolved)) {
    await unlink(target).catch(() => undefined)
    throw fail("file-not-allowed")
  }

  const info = await stat(resolved)

  return {
    category: CATEGORY_FOR_KIND[input.kind],
    file: {
      path: resolved,
      relative: path.relative(root, resolved),
      size: info.size,
      mtimeMs: info.mtimeMs,
    },
  }
}
