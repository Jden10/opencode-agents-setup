import path from "node:path"
import type { Plugin } from "@opencode/plugin/gui"
import { Bridge, type DiscoveryScope, type FileRef, type ScopeInput } from "./contract"
import {
  canonicalDirectory,
  globalConfigDirectory,
  globalScope,
  projectRootRejection,
  projectScope,
  samePath,
} from "./discovery"
import { deleteTextFile, readTextFile, writeTextFile } from "./files"
import { createTextFile } from "./create"

const SIDECAR = "sidecar"
const PROJECTS_PATH = "/api/project"

/**
 * Reads the project allowlist from the sidecar. Only these directories may be
 * scanned as a project scope; the window never supplies a trusted path.
 */
async function allowedProjectRoots(
  url: string,
  headers: Readonly<Record<string, string>>,
  signal: AbortSignal,
): Promise<string[]> {
  let response: Response

  try {
    response = await fetch(new URL(PROJECTS_PATH, url), { headers, signal })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error("sidecar-unavailable")
  }

  if (!response.ok) throw new Error("project-list-failed")

  let value: unknown
  try {
    value = await response.json()
  } catch {
    throw new Error("project-list-failed")
  }

  if (!Array.isArray(value)) throw new Error("project-list-failed")

  const candidates: string[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const record = item as Record<string, unknown>

    if (typeof record.canonical === "string") candidates.push(record.canonical)
    if (Array.isArray(record.sandboxes)) {
      for (const sandbox of record.sandboxes) {
        if (typeof sandbox === "string") candidates.push(sandbox)
      }
    }
  }

  const roots: string[] = []
  for (const candidate of candidates) {
    const resolved = await canonicalDirectory(candidate)
    if (resolved) roots.push(resolved)
  }

  return roots
}

/**
 * Runs once in the Electron main process.
 *
 * `ping` proves the bridge works. `discover` returns file metadata for the
 * chosen scope. `readFile`, `saveFile` and `deleteFile` operate on a path from
 * that metadata only: the scope is resolved again here, and the path must
 * match a discovered file. `createFile` builds its path in main from a
 * validated name. No other file is read, written or removed.
 */
export const main: Plugin.MainSetup = (ctx) => {
  ctx.log.write("info", "[agents-setup] main process loaded")

  const logFailure = (method: string, error: unknown, signal: AbortSignal) => {
    if (signal.aborted) return
    const code = error instanceof Error ? error.message : "unknown"
    ctx.log.write("warn", "[agents-setup] request failed", { method, code })
  }

  const resolveScope = async (input: ScopeInput, signal: AbortSignal): Promise<DiscoveryScope> => {
    if (input.scope === "global") return globalScope(signal)
    if (!input.directory) throw new Error("project-root-missing")
    if (!path.isAbsolute(input.directory)) throw new Error("invalid-directory")

    const requested = await canonicalDirectory(input.directory)
    if (!requested) throw new Error("project-root-missing")

    const endpoint = ctx.serverEndpoints.get(SIDECAR)
    if (!endpoint || !endpoint.sameMachine) throw new Error("sidecar-unavailable")

    const allowed = await allowedProjectRoots(endpoint.url, endpoint.headers, signal)
    if (!allowed.some((root) => samePath(root, requested))) throw new Error("project-not-allowed")

    const globalDirectory =
      (await canonicalDirectory(globalConfigDirectory())) ?? path.resolve(globalConfigDirectory())
    const rejection = projectRootRejection(requested, globalDirectory)
    if (rejection) throw new Error(rejection)

    return projectScope(requested, signal)
  }

  const allowedFile = (scope: DiscoveryScope, requested: string): string | undefined =>
    scope.categories
      .flatMap((category) => category.files)
      .find((file) => samePath(file.path, requested))?.path

  const resolveFile = async (input: FileRef, signal: AbortSignal) => {
    const scope = await resolveScope(input, signal)
    const file = allowedFile(scope, input.path)

    if (!file) throw new Error("file-not-allowed")

    return { scope, file }
  }

  const categoryOf = (scope: DiscoveryScope, file: string) =>
    scope.categories.find((category) =>
      category.files.some((candidate) => samePath(candidate.path, file)),
    )?.id

  ctx.provide(Bridge, {
    ping: () => ({
      version: ctx.app.version,
      platform: process.platform,
      electron: process.versions.electron ?? "",
    }),

    discover: async (input, caller) => {
      try {
        return await resolveScope(input, caller.signal)
      } catch (error) {
        logFailure("discover", error, caller.signal)
        throw error
      }
    },

    readFile: async (input, caller) => {
      try {
        const { scope, file } = await resolveFile(input, caller.signal)
        const content = await readTextFile(file, scope.root, caller.signal)

        return { path: file, ...content }
      } catch (error) {
        logFailure("readFile", error, caller.signal)
        throw error
      }
    },

    saveFile: async (input, caller) => {
      try {
        const { scope, file } = await resolveFile(input, caller.signal)

        return await writeTextFile(
          file,
          scope.root,
          {
            content: input.content,
            expectedHash: input.expectedHash,
            expectedMtimeMs: input.expectedMtimeMs,
            force: input.force === true,
          },
          caller.signal,
        )
      } catch (error) {
        logFailure("saveFile", error, caller.signal)
        throw error
      }
    },

    createFile: async (input, caller) => {
      try {
        const scope = await resolveScope(input, caller.signal)

        return await createTextFile(
          scope.root,
          input.scope,
          {
            kind: input.kind,
            name: input.name,
            description: input.description,
          },
          caller.signal,
        )
      } catch (error) {
        logFailure("createFile", error, caller.signal)
        throw error
      }
    },

    deleteFile: async (input, caller) => {
      try {
        const { scope, file } = await resolveFile(input, caller.signal)

        if (categoryOf(scope, file) === "config") throw new Error("config-not-deletable")

        await deleteTextFile(
          file,
          scope.root,
          {
            expectedHash: input.expectedHash,
            expectedMtimeMs: input.expectedMtimeMs,
            force: input.force === true,
          },
          caller.signal,
        )

        return { deleted: true }
      } catch (error) {
        logFailure("deleteFile", error, caller.signal)
        throw error
      }
    },
  })

  return () => {
    ctx.log.write("info", "[agents-setup] main process stopped")
  }
}
