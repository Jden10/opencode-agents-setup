import { Schema } from "effect"
import { Ipc } from "@opencode/plugin/gui"

/**
 * Typed bridge between the windows and the Electron main process.
 *
 * `ping` proves that the main half loads. `discover` returns file metadata
 * only. `readFile`, `saveFile` and `deleteFile` work on one file selected from
 * that metadata; the main process re-runs discovery and rejects any path that
 * is not part of the current global or project scope. `createFile` builds the
 * path from a validated name and a small set of allowed locations; the window
 * never supplies a directory or a file name with separators.
 */

export const CategoryIdSchema = Schema.Literals([
  "config",
  "instructions",
  "agents",
  "skills",
  "commands",
])
export type CategoryId = Schema.Schema.Type<typeof CategoryIdSchema>

export const DiscoveryFileSchema = Schema.Struct({
  /** Absolute canonical path on this machine. */
  path: Schema.String,
  /** Path relative to the scope root, as shown in the tree. */
  relative: Schema.String,
  /** Size in bytes. */
  size: Schema.Number,
  /** Last modification time, milliseconds since the epoch. */
  mtimeMs: Schema.Number,
})
export type DiscoveryFile = Schema.Schema.Type<typeof DiscoveryFileSchema>

export const DiscoveryCategorySchema = Schema.Struct({
  id: CategoryIdSchema,
  files: Schema.Array(DiscoveryFileSchema),
})
export type DiscoveryCategory = Schema.Schema.Type<typeof DiscoveryCategorySchema>

export const DiscoveryScopeSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Canonical root the paths are relative to. */
  root: Schema.String,
  /** All five categories, in display order, even when empty. */
  categories: Schema.Array(DiscoveryCategorySchema),
  /** True when a category hit the per-category file cap. */
  truncated: Schema.Boolean,
})
export type DiscoveryScope = Schema.Schema.Type<typeof DiscoveryScopeSchema>

export const ScopeInputSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Required for `project`: the session's project root. Validated in main. */
  directory: Schema.optional(Schema.String),
})
export type ScopeInput = Schema.Schema.Type<typeof ScopeInputSchema>

export const DiscoverInputSchema = ScopeInputSchema
export type DiscoverInput = Schema.Schema.Type<typeof DiscoverInputSchema>

export const FileRefSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Project root; ignored for the global scope. */
  directory: Schema.optional(Schema.String),
  /** Canonical path returned by `discover`. */
  path: Schema.String,
})
export type FileRef = Schema.Schema.Type<typeof FileRefSchema>

export const EolSchema = Schema.Literals(["lf", "crlf"])
export type Eol = Schema.Schema.Type<typeof EolSchema>

export const FileContentSchema = Schema.Struct({
  /** Canonical path that was read. */
  path: Schema.String,
  /** Text with LF newlines and without a BOM. */
  content: Schema.String,
  /** SHA-256 of the raw bytes on disk, lowercase hex. */
  hash: Schema.String,
  mtimeMs: Schema.Number,
  /** Raw size in bytes, including a BOM. */
  size: Schema.Number,
  /** Dominant line ending on disk, restored on save. */
  eol: EolSchema,
  /** True when the file starts with a UTF-8 BOM. */
  bom: Schema.Boolean,
})
export type FileContent = Schema.Schema.Type<typeof FileContentSchema>

export const SaveFileInputSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Project root; ignored for the global scope. */
  directory: Schema.optional(Schema.String),
  path: Schema.String,
  /** Text with LF newlines and without a BOM. */
  content: Schema.String,
  /** Hash returned by the last read or save. */
  expectedHash: Schema.String,
  expectedMtimeMs: Schema.Number,
  /** Write even when the file changed on disk. Only after explicit user confirmation. */
  force: Schema.optional(Schema.Boolean),
})
export type SaveFileInput = Schema.Schema.Type<typeof SaveFileInputSchema>

export const SaveFileResultSchema = Schema.Struct({
  hash: Schema.String,
  mtimeMs: Schema.Number,
  size: Schema.Number,
})
export type SaveFileResult = Schema.Schema.Type<typeof SaveFileResultSchema>

export const CreateKindSchema = Schema.Literals(["agent", "skill", "command", "instructions"])
export type CreateKind = Schema.Schema.Type<typeof CreateKindSchema>

export const CreateFileInputSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Project root; ignored for the global scope. */
  directory: Schema.optional(Schema.String),
  kind: CreateKindSchema,
  /** File or skill name without a directory or an extension. Validated in main. */
  name: Schema.String,
  /** One line for the frontmatter `description`; ignored for instructions. */
  description: Schema.optional(Schema.String),
})
export type CreateFileInput = Schema.Schema.Type<typeof CreateFileInputSchema>

export const CreateFileResultSchema = Schema.Struct({
  /** Category the new file belongs to: agents, skills, commands or instructions. */
  category: CategoryIdSchema,
  /** Metadata of the file that was actually written. */
  file: DiscoveryFileSchema,
})
export type CreateFileResult = Schema.Schema.Type<typeof CreateFileResultSchema>

export const DeleteFileInputSchema = Schema.Struct({
  scope: Schema.Literals(["global", "project"]),
  /** Project root; ignored for the global scope. */
  directory: Schema.optional(Schema.String),
  path: Schema.String,
  /** Hash returned by the last read or save of this file. */
  expectedHash: Schema.String,
  expectedMtimeMs: Schema.Number,
  /** Delete even when the file changed on disk. Only after explicit user confirmation. */
  force: Schema.optional(Schema.Boolean),
})
export type DeleteFileInput = Schema.Schema.Type<typeof DeleteFileInputSchema>

export const DeleteFileResultSchema = Schema.Struct({
  deleted: Schema.Boolean,
})
export type DeleteFileResult = Schema.Schema.Type<typeof DeleteFileResultSchema>

export const Bridge = Ipc.define({
  id: "agents-setup.bridge",
  methods: {
    ping: {
      output: Schema.Struct({
        version: Schema.String,
        platform: Schema.String,
        electron: Schema.String,
      }),
    },
    discover: {
      input: DiscoverInputSchema,
      output: DiscoveryScopeSchema,
    },
    readFile: {
      input: FileRefSchema,
      output: FileContentSchema,
    },
    saveFile: {
      input: SaveFileInputSchema,
      output: SaveFileResultSchema,
    },
    createFile: {
      input: CreateFileInputSchema,
      output: CreateFileResultSchema,
    },
    deleteFile: {
      input: DeleteFileInputSchema,
      output: DeleteFileResultSchema,
    },
  },
})
