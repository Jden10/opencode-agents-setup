import { createHash } from "node:crypto"
import { lstat, readFile, realpath, stat, unlink, writeFile } from "node:fs/promises"
import { isInside, samePath } from "./discovery"
import type { Eol } from "./contract"

/**
 * Reading, saving and deleting the contents of one discovered file. Runs only
 * in the Electron main process.
 *
 * Guarantees:
 * - Only regular files below the discovered scope root are touched.
 * - A file that resolves through a symlink or a junction is rejected.
 * - Text must be UTF-8; UTF-16, binary files and files above the size limit
 *   are rejected instead of being guessed at.
 * - The editor works with LF newlines. Saving restores the dominant line
 *   ending and the UTF-8 BOM of the file on disk.
 * - Saving and deleting compare SHA-256 and modification time with the values
 *   returned by the last read. Any difference is a conflict unless the caller
 *   explicitly forces the operation after user confirmation.
 * - Deletion removes one file and nothing else: no directory, no temporary
 *   file, no backup.
 */

const MAX_FILE_BYTES = 1024 * 1024

export interface TextFile {
  content: string
  hash: string
  mtimeMs: number
  size: number
  eol: Eol
  bom: boolean
}

export interface SaveTextInput {
  content: string
  expectedHash: string
  expectedMtimeMs: number
  force?: boolean
}

export interface SaveTextResult {
  hash: string
  mtimeMs: number
  size: number
}

export interface DeleteTextInput {
  expectedHash: string
  expectedMtimeMs: number
  force?: boolean
}

export interface DecodedText {
  content: string
  eol: Eol
  bom: boolean
}

function fail(code: string): Error {
  return new Error(code)
}

export function hashBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

/**
 * Decodes UTF-8 text, reporting its BOM and dominant line ending. Content is
 * returned with LF newlines because that is what the editor works with.
 */
export function decodeText(bytes: Uint8Array): DecodedText {
  if (bytes.length >= 2) {
    const first = bytes[0]
    const second = bytes[1]

    if ((first === 0xff && second === 0xfe) || (first === 0xfe && second === 0xff)) {
      throw fail("unsupported-encoding")
    }
  }

  let offset = 0
  let bom = false

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    bom = true
    offset = 3
  }

  const payload = bytes.subarray(offset)
  if (payload.includes(0)) throw fail("unsupported-encoding")

  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(payload)
  } catch {
    throw fail("unsupported-encoding")
  }

  const crlf = (text.match(/\r\n/g) ?? []).length
  const lf = (text.match(/\n/g) ?? []).length - crlf

  return {
    content: text.replace(/\r\n?/g, "\n"),
    eol: crlf > lf ? "crlf" : "lf",
    bom,
  }
}

/** Restores a BOM and the chosen line ending before writing. */
export function encodeText(content: string, eol: Eol, bom: boolean): Buffer {
  const text = eol === "crlf" ? content.replace(/\n/g, "\r\n") : content
  const bytes = Buffer.from(text, "utf8")

  return bom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]) : bytes
}

/**
 * Rejects files that disappeared, stopped being regular files, or resolve
 * outside the scope root. `file` must be the canonical path from discovery.
 */
async function assertRegularFile(file: string, root: string): Promise<void> {
  let info

  try {
    info = await lstat(file)
  } catch {
    throw fail("file-missing")
  }

  if (info.isSymbolicLink() || !info.isFile()) throw fail("file-not-a-file")

  let resolved: string
  try {
    resolved = await realpath(file)
  } catch {
    throw fail("file-missing")
  }

  if (!samePath(resolved, file) || !isInside(root, resolved)) throw fail("file-not-allowed")
}

export async function readTextFile(
  file: string,
  root: string,
  signal: AbortSignal,
): Promise<TextFile> {
  if (signal.aborted) throw fail("aborted")

  await assertRegularFile(file, root)

  const info = await stat(file)
  if (!info.isFile()) throw fail("file-not-a-file")
  if (info.size > MAX_FILE_BYTES) throw fail("file-too-large")

  let bytes: Buffer
  try {
    bytes = await readFile(file, { signal })
  } catch (error) {
    if (signal.aborted) throw error
    throw fail("read-failed")
  }

  if (bytes.byteLength > MAX_FILE_BYTES) throw fail("file-too-large")

  const decoded = decodeText(bytes)

  return {
    content: decoded.content,
    hash: hashBytes(bytes),
    mtimeMs: info.mtimeMs,
    size: bytes.byteLength,
    eol: decoded.eol,
    bom: decoded.bom,
  }
}

export async function writeTextFile(
  file: string,
  root: string,
  input: SaveTextInput,
  signal: AbortSignal,
): Promise<SaveTextResult> {
  if (signal.aborted) throw fail("aborted")

  await assertRegularFile(file, root)

  let bytes: Buffer
  try {
    bytes = await readFile(file, { signal })
  } catch (error) {
    if (signal.aborted) throw error
    throw fail("read-failed")
  }

  if (bytes.byteLength > MAX_FILE_BYTES) throw fail("file-too-large")

  const info = await stat(file)
  const hashChanged = hashBytes(bytes) !== input.expectedHash.toLowerCase()
  const mtimeChanged = Math.abs(info.mtimeMs - input.expectedMtimeMs) > 1

  if (!input.force && (hashChanged || mtimeChanged)) throw fail("conflict")

  const decoded = decodeText(bytes)
  const next = encodeText(input.content, decoded.eol, decoded.bom)

  if (next.byteLength > MAX_FILE_BYTES) throw fail("file-too-large")

  if (next.equals(bytes) && !hashChanged) {
    return { hash: hashBytes(bytes), mtimeMs: info.mtimeMs, size: info.size }
  }

  try {
    await writeFile(file, next, { signal })
  } catch (error) {
    if (signal.aborted) throw error
    throw fail("write-failed")
  }

  const after = await stat(file).catch(() => undefined)

  return {
    hash: hashBytes(next),
    mtimeMs: after?.mtimeMs ?? info.mtimeMs,
    size: next.byteLength,
  }
}

/**
 * Deletes one discovered file after the same conflict check as `writeTextFile`.
 * The file is removed without a trash or a backup; directories are never
 * touched, so an emptied skill folder stays on disk.
 */
export async function deleteTextFile(
  file: string,
  root: string,
  input: DeleteTextInput,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) throw fail("aborted")

  await assertRegularFile(file, root)

  let bytes: Buffer
  try {
    bytes = await readFile(file, { signal })
  } catch (error) {
    if (signal.aborted) throw error
    throw fail("read-failed")
  }

  if (bytes.byteLength > MAX_FILE_BYTES) throw fail("file-too-large")

  const info = await stat(file)
  const hashChanged = hashBytes(bytes) !== input.expectedHash.toLowerCase()
  const mtimeChanged = Math.abs(info.mtimeMs - input.expectedMtimeMs) > 1

  if (!input.force && (hashChanged || mtimeChanged)) throw fail("conflict")
  if (signal.aborted) throw fail("aborted")

  try {
    await unlink(file)
  } catch (error) {
    if (signal.aborted) throw error
    throw fail("delete-failed")
  }
}
