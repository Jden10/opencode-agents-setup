import type { Dirent } from "node:fs"
import { lstat, readdir, realpath, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import type {
  CategoryId,
  DiscoveryCategory,
  DiscoveryFile,
  DiscoveryScope,
} from "./contract"

/**
 * File discovery for the global and project scopes. Runs only in the Electron
 * main process.
 *
 * Rules, from the OpenCode documentation:
 * - Global config: `$XDG_CONFIG_HOME/opencode` or `~/.config/opencode`.
 * - Global sources: `opencode.json(c)`, `AGENTS.md`, `agents/`, `skills/`,
 *   `commands/`.
 * - Project sources: `opencode.json(c)`, `.opencode/opencode.json(c)`,
 *   `AGENTS.md`, `.opencode/agents/`, `.opencode/skills/`,
 *   `.opencode/commands/`.
 * - Skills are root-level `*.md` files and nested `SKILL.md` files. A
 *   directory containing `SKILL.md` is one skill and is not searched further.
 * - Hidden entries and `node_modules` are skipped. Search stops six levels
 *   below each source directory.
 * - Symlinks and junctions are skipped during traversal. Explicit config and
 *   instruction paths may be symlinks only when their target stays inside the
 *   scope root.
 *
 * Only metadata is returned. Contents are never read.
 */

const MAX_DEPTH = 6
const MAX_FILES_PER_CATEGORY = 500

interface CategoryResult {
  category: DiscoveryCategory
  truncated: boolean
}

function aborted(): Error {
  return new Error("aborted")
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw aborted()
}

function comparablePath(value: string): string {
  const resolved = path.resolve(value)

  return process.platform === "win32" ? resolved.toLowerCase() : resolved
}

/** True when `target` is a child of `root`, never `root` itself. */
export function isInside(root: string, target: string): boolean {
  const relative = path.relative(comparablePath(root), comparablePath(target))

  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  )
}

export function samePath(a: string, b: string): boolean {
  return comparablePath(a) === comparablePath(b)
}

export function isInsideOrEqual(root: string, target: string): boolean {
  return samePath(root, target) || isInside(root, target)
}

/** The user's home directory and every ancestor of it. */
export function isHomeOrAncestor(directory: string): boolean {
  const home = os.homedir()

  return samePath(directory, home) || isInside(directory, home)
}

/**
 * Why a directory must not be used as a project root, or undefined when it is
 * allowed. Home directories and their ancestors are too broad to scan, and the
 * global config tree belongs to OpenCode itself.
 */
export function projectRootRejection(
  directory: string,
  globalDirectory: string,
): string | undefined {
  if (!path.isAbsolute(directory)) return "invalid-directory"
  if (isHomeOrAncestor(directory)) return "project-root-rejected"
  if (isInsideOrEqual(globalDirectory, directory)) return "project-root-rejected"

  return undefined
}

/** The global OpenCode config directory, without checking that it exists. */
export function globalConfigDirectory(): string {
  const xdg = process.env.XDG_CONFIG_HOME?.trim()
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), ".config")

  return path.join(base, "opencode")
}

/** Resolve a directory to its canonical path, or undefined when it is absent. */
export async function canonicalDirectory(directory: string): Promise<string | undefined> {
  if (!path.isAbsolute(directory)) return undefined

  try {
    const resolved = await realpath(directory)
    const info = await stat(resolved)

    return info.isDirectory() ? resolved : undefined
  } catch {
    return undefined
  }
}

function fileEntry(
  root: string,
  resolved: string,
  info: { size: number; mtimeMs: number },
): DiscoveryFile {
  return {
    path: resolved,
    relative: path.relative(root, resolved),
    size: info.size,
    mtimeMs: info.mtimeMs,
  }
}

/**
 * Metadata for one file, or undefined when it is missing, not a file, or
 * resolves outside the scope root.
 */
async function readFileEntry(root: string, absolute: string): Promise<DiscoveryFile | undefined> {
  try {
    const link = await lstat(absolute)

    if (link.isSymbolicLink()) {
      const resolved = await realpath(absolute)
      if (!isInside(root, resolved)) return undefined
      const target = await stat(resolved)

      return target.isFile() ? fileEntry(root, resolved, target) : undefined
    }

    if (!link.isFile()) return undefined
    const resolved = await realpath(absolute)
    if (!isInside(root, resolved)) return undefined

    return fileEntry(root, resolved, link)
  } catch {
    return undefined
  }
}

function sortFiles(files: DiscoveryFile[]): DiscoveryFile[] {
  return files.sort((a, b) =>
    a.relative.localeCompare(b.relative, undefined, { numeric: true, sensitivity: "base" }),
  )
}

async function readDirectory(directory: string): Promise<Dirent[] | undefined> {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch {
    return undefined
  }
}

function shouldSkipEntry(name: string): boolean {
  return name.startsWith(".") || name.toLowerCase() === "node_modules"
}

interface WalkResult {
  files: DiscoveryFile[]
  truncated: boolean
}

/** Recursive `*.md` discovery below one source directory. */
async function walkMarkdown(
  root: string,
  start: string,
  signal: AbortSignal,
): Promise<WalkResult> {
  const files: DiscoveryFile[] = []
  let truncated = false
  const queue: Array<{ directory: string; depth: number }> = [{ directory: start, depth: 0 }]

  while (queue.length > 0) {
    checkAborted(signal)
    const current = queue.shift()
    if (!current) break
    const entries = await readDirectory(current.directory)
    if (!entries) continue

    for (const entry of entries) {
      checkAborted(signal)
      if (entry.isSymbolicLink() || shouldSkipEntry(entry.name)) continue

      const absolute = path.join(current.directory, entry.name)

      if (entry.isDirectory()) {
        if (current.depth < MAX_DEPTH) {
          queue.push({ directory: absolute, depth: current.depth + 1 })
        }
        continue
      }

      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".md")) continue
      if (files.length >= MAX_FILES_PER_CATEGORY) {
        truncated = true
        continue
      }

      const item = await readFileEntry(root, absolute)
      if (item) files.push(item)
    }
  }

  return { files: sortFiles(files), truncated }
}

/**
 * Skills under one source directory: root-level `*.md` files plus nested
 * `SKILL.md` files. A skill directory is not searched for more skills.
 */
async function walkSkills(
  root: string,
  start: string,
  signal: AbortSignal,
): Promise<WalkResult> {
  const files: DiscoveryFile[] = []
  let truncated = false
  const queue: Array<{ directory: string; depth: number }> = [{ directory: start, depth: 0 }]

  const addFile = async (absolute: string): Promise<void> => {
    if (files.length >= MAX_FILES_PER_CATEGORY) {
      truncated = true
      return
    }

    const item = await readFileEntry(root, absolute)
    if (item) files.push(item)
  }

  while (queue.length > 0) {
    checkAborted(signal)
    const current = queue.shift()
    if (!current) break
    const entries = await readDirectory(current.directory)
    if (!entries) continue

    if (current.depth === 0) {
      for (const entry of entries) {
        if (!entry.isFile() || shouldSkipEntry(entry.name)) continue
        if (entry.name === "SKILL.md") continue
        if (!entry.name.toLowerCase().endsWith(".md")) continue
        await addFile(path.join(current.directory, entry.name))
      }
    }

    const skill = entries.find((entry) => entry.isFile() && entry.name === "SKILL.md")
    if (skill) {
      await addFile(path.join(current.directory, skill.name))
      continue
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink() || shouldSkipEntry(entry.name)) continue
      if (!entry.isDirectory()) continue
      if (current.depth < MAX_DEPTH) {
        queue.push({ directory: path.join(current.directory, entry.name), depth: current.depth + 1 })
      }
    }
  }

  return { files: sortFiles(files), truncated }
}

async function explicitCategory(
  id: CategoryId,
  root: string,
  candidates: readonly string[],
  signal: AbortSignal,
): Promise<CategoryResult> {
  const files: DiscoveryFile[] = []

  for (const candidate of candidates) {
    checkAborted(signal)
    const item = await readFileEntry(root, path.join(root, candidate))
    if (item) files.push(item)
  }

  return { category: { id, files: sortFiles(files) }, truncated: false }
}

async function walkedCategory(
  id: CategoryId,
  root: string,
  sources: readonly string[],
  signal: AbortSignal,
  walk: (root: string, start: string, signal: AbortSignal) => Promise<WalkResult>,
): Promise<CategoryResult> {
  const files: DiscoveryFile[] = []
  let truncated = false

  for (const source of sources) {
    checkAborted(signal)
    const result = await walk(root, path.join(root, source), signal)
    files.push(...result.files)
    truncated ||= result.truncated
  }

  return { category: { id, files: sortFiles(files) }, truncated }
}

function collect(results: CategoryResult[]): DiscoveryScope["categories"] {
  return results.map((result) => result.category)
}

function wasTruncated(results: CategoryResult[]): boolean {
  return results.some((result) => result.truncated)
}

export async function globalScope(
  signal: AbortSignal,
  configDirectory: string = globalConfigDirectory(),
): Promise<DiscoveryScope> {
  const root = (await canonicalDirectory(configDirectory)) ?? path.resolve(configDirectory)

  const results = await Promise.all([
    explicitCategory("config", root, ["opencode.json", "opencode.jsonc"], signal),
    explicitCategory("instructions", root, ["AGENTS.md"], signal),
    walkedCategory("agents", root, ["agents"], signal, walkMarkdown),
    walkedCategory("skills", root, ["skills"], signal, walkSkills),
    walkedCategory("commands", root, ["commands"], signal, walkMarkdown),
  ])

  return {
    scope: "global",
    root,
    categories: collect(results),
    truncated: wasTruncated(results),
  }
}

export async function projectScope(
  directory: string,
  signal: AbortSignal,
): Promise<DiscoveryScope> {
  const root = (await canonicalDirectory(directory)) ?? path.resolve(directory)

  const results = await Promise.all([
    explicitCategory(
      "config",
      root,
      ["opencode.json", "opencode.jsonc", ".opencode/opencode.json", ".opencode/opencode.jsonc"],
      signal,
    ),
    explicitCategory("instructions", root, ["AGENTS.md"], signal),
    walkedCategory("agents", root, [".opencode/agents"], signal, walkMarkdown),
    walkedCategory("skills", root, [".opencode/skills"], signal, walkSkills),
    walkedCategory("commands", root, [".opencode/commands"], signal, walkMarkdown),
  ])

  return {
    scope: "project",
    root,
    categories: collect(results),
    truncated: wasTruncated(results),
  }
}
