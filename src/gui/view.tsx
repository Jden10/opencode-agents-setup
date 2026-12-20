import {
  For,
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js"
import type { Resource } from "solid-js"
import { Portal } from "solid-js/web"
import { usePlugin, type MountedSession } from "@opencode/plugin/gui"
import type { definition } from "./definition"
import {
  Bridge,
  type CategoryId,
  type CreateFileResult,
  type CreateKind,
  type DiscoveryFile,
  type DiscoveryScope,
  type Eol,
} from "./contract"
import { CodeEditor, editorLanguage, type EditorLanguage } from "./editor"

type ScopeKind = "global" | "project"

interface Selection {
  scope: ScopeKind
  category: CategoryId
  file: DiscoveryFile
}

/** A right-clicked row: only paths returned by discovery reach this object. */
interface ContextTarget {
  x: number
  y: number
  path: string
  label: string
}

interface LoadedFile {
  path: string
  content: string
  saved: string
  hash: string
  mtimeMs: number
  size: number
  eol: Eol
  bom: boolean
  language: EditorLanguage
}

const CATEGORIES: readonly CategoryId[] = [
  "config",
  "instructions",
  "agents",
  "skills",
  "commands",
]

const CATEGORY_KEYS: Record<CategoryId, string> = {
  config: "category.config",
  instructions: "category.instructions",
  agents: "category.agents",
  skills: "category.skills",
  commands: "category.commands",
}

const SCOPE_KEYS: Record<ScopeKind, string> = {
  global: "scope.global",
  project: "scope.project",
}

const CREATE_KINDS: readonly CreateKind[] = ["agent", "skill", "command", "instructions"]

const KIND_KEYS: Record<CreateKind, string> = {
  agent: "kind.agent",
  skill: "kind.skill",
  command: "kind.command",
  instructions: "kind.instructions",
}

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
})

function baseName(directory: string): string {
  const trimmed = directory.replace(/[\\/]+$/, "")
  const index = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"))

  return (index >= 0 ? trimmed.slice(index + 1) : trimmed) || trimmed
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`

  const units = ["КБ", "МБ", "ГБ"]
  let value = bytes / 1024
  let unit = 0

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }

  return `${value.toFixed(1).replace(".", ",")} ${units[unit]}`
}

function formatTime(mtimeMs: number): string {
  try {
    return dateFormat.format(new Date(mtimeMs))
  } catch {
    return "—"
  }
}

function resourceData<T>(resource: Resource<T>): T | undefined {
  if (resource.error !== undefined) return undefined

  try {
    return resource()
  } catch {
    return undefined
  }
}

function errorCode(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Keeps a bounded, path-free diagnostic in the window log when a call fails. */
function logFailure(where: string, error: unknown): void {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)

  console.error(`[agents-setup] ${where} failed: ${detail.slice(0, 400)}`)
}

/** Short error text for the dialog, with absolute paths masked. */
function technicalDetail(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error)

  return raw.replace(/[A-Za-z]:\\[^\s"']+/g, "<путь>").slice(0, 240)
}

function projectErrorText(error: unknown, t: (key: string) => string): string | undefined {
  const raw = errorCode(error)

  if (raw.includes("project-root-rejected")) return t("error.projectRejected")
  if (raw.includes("project-not-allowed")) return t("error.projectNotAllowed")
  if (raw.includes("project-root-missing")) return t("error.projectMissing")
  if (raw.includes("invalid-directory")) return t("error.invalidDirectory")
  if (raw.includes("sidecar-unavailable")) return t("error.sidecarUnavailable")
  if (raw.includes("project-list-failed")) return t("error.projectListFailed")

  return undefined
}

function errorText(error: unknown, t: (key: string) => string): string {
  return projectErrorText(error, t) ?? t("error.generic")
}

function fileErrorText(error: unknown, t: (key: string) => string): string {
  const raw = errorCode(error)

  if (raw.includes("file-not-allowed")) return t("error.fileNotAllowed")
  if (raw.includes("file-not-a-file")) return t("error.fileNotFile")
  if (raw.includes("file-too-large")) return t("error.fileTooLarge")
  if (raw.includes("unsupported-encoding")) return t("error.unsupportedEncoding")
  if (raw.includes("file-missing")) return t("error.fileMissing")
  if (raw.includes("read-failed")) return t("error.readFailed")
  if (raw.includes("write-failed")) return t("error.writeFailed")
  if (raw.includes("delete-failed")) return t("error.deleteFailed")
  if (raw.includes("create-failed")) return t("error.createFailed")
  if (raw.includes("file-exists")) return t("error.fileExists")
  if (raw.includes("invalid-name")) return t("error.invalidName")
  if (raw.includes("invalid-description")) return t("error.invalidDescription")
  if (raw.includes("config-not-deletable")) return t("error.configNotDeletable")
  if (raw.includes("conflict")) return t("error.conflict")
  if (/no method|is not a function|unknown method|not provided|inactive/i.test(raw)) {
    return t("error.bridgeStale")
  }

  return projectErrorText(error, t) ?? t("editor.errorTitle")
}

function CategorySection(props: {
  kind: ScopeKind
  id: CategoryId
  title: string
  files: readonly DiscoveryFile[]
  selectedPath: string | undefined
  onSelect: (kind: ScopeKind, category: CategoryId, file: DiscoveryFile) => void
  onContext: (target: ContextTarget) => void
}) {
  const ctx = usePlugin<typeof definition>()
  const [override, setOverride] = createSignal<boolean | undefined>(undefined)
  const open = () => override() ?? props.files.length > 0

  return (
    <div class="as-category">
      <button
        type="button"
        class="as-category-head"
        onClick={() => setOverride(!open())}
        aria-expanded={open()}
      >
        <ctx.ui.Icon name={open() ? "chevron-down" : "chevron-right"} size="small" />
        <span class="as-category-title">{props.title}</span>
        <span class="as-count">{props.files.length}</span>
      </button>
      <Show when={open()}>
        <div class="as-category-body">
          <Show
            when={props.files.length > 0}
            fallback={<div class="as-empty as-empty-inline">{ctx.t("tree.empty")}</div>}
          >
            <For each={props.files}>
              {(file) => (
                <button
                  type="button"
                  class={`as-file${props.selectedPath === file.path ? " as-file-active" : ""}`}
                  title={file.path}
                  onClick={() => props.onSelect(props.kind, props.id, file)}
                  onContextMenu={(event) => {
                    event.preventDefault()

                    props.onContext({
                      x: event.clientX,
                      y: event.clientY,
                      path: file.path,
                      label: file.relative,
                    })
                  }}
                >
                  <ctx.ui.Icon name="file-document" size="small" />
                  <span class="as-file-name">{file.relative}</span>
                </button>
              )}
            </For>
          </Show>
        </div>
      </Show>
    </div>
  )
}

function ScopeCard(props: {
  kind: ScopeKind
  title: string
  subtitle?: string
  resource: Resource<DiscoveryScope>
  selectedPath: string | undefined
  onSelect: (kind: ScopeKind, category: CategoryId, file: DiscoveryFile) => void
  onCreate: (kind: ScopeKind) => void
  onRetry: () => void
  onContext: (target: ContextTarget) => void
}) {
  const ctx = usePlugin<typeof definition>()
  const data = () => resourceData(props.resource)
  const hasFiles = () => data()?.categories.some((category) => category.files.length > 0) ?? false

  return (
    <div class="as-scope">
      <div
        class="as-scope-head"
        onContextMenu={(event) => {
          const root = data()?.root
          if (!root) return

          event.preventDefault()
          props.onContext({
            x: event.clientX,
            y: event.clientY,
            path: root,
            label: props.title,
          })
        }}
      >
        <div class="as-scope-head-row">
          <span class="as-scope-title">{props.title}</span>
          <ctx.ui.IconButton
            icon="plus"
            size="small"
            variant="ghost-muted"
            label={ctx.t("create.button")}
            disabled={props.resource.error !== undefined}
            onClick={() => props.onCreate(props.kind)}
          />
        </div>
        <Show when={data()?.root}>
          {(root) => (
            <span class="as-scope-root" title={root()}>
              {root()}
            </span>
          )}
        </Show>
      </div>

      <Show when={props.subtitle}>
        {(text) => <div class="as-scope-subtitle">{text()}</div>}
      </Show>

      <Show
        when={props.resource.error === undefined}
        fallback={
          <div class="as-error">
            <ctx.ui.Icon name="circle-exclamation" size="small" />
            <span class="as-error-text">{errorText(props.resource.error, (key) => ctx.t(key))}</span>
            <ctx.ui.Button
              size="small"
              variant="ghost"
              icon="refresh"
              onClick={() => props.onRetry()}
            >
              {ctx.t("common.retry")}
            </ctx.ui.Button>
          </div>
        }
      >
        <Show
          when={data()}
          fallback={
            <div class="as-empty">
              {props.resource.loading ? ctx.t("tree.loading") : ctx.t("tree.empty")}
            </div>
          }
        >
          {(scope) => (
            <>
              <Show when={!hasFiles()}>
                <div class="as-scope-hint">{ctx.t("tree.scopeEmpty")}</div>
              </Show>
              <For each={CATEGORIES}>
                {(id) => (
                  <CategorySection
                    kind={props.kind}
                    id={id}
                    title={ctx.t(CATEGORY_KEYS[id])}
                    files={
                      scope().categories.find((category) => category.id === id)?.files ?? []
                    }
                    selectedPath={props.selectedPath}
                    onSelect={props.onSelect}
                    onContext={props.onContext}
                  />
                )}
              </For>
              <Show when={scope().truncated}>
                <div class="as-scope-hint">{ctx.t("tree.truncated")}</div>
              </Show>
            </>
          )}
        </Show>
      </Show>
    </div>
  )
}

/**
 * Dialog that creates one starter file. The window sends a kind, a name and an
 * optional description; the main process validates the name and builds the
 * path, so nothing typed here can point outside the scope.
 */
function CreateDialog(props: {
  scope: ScopeKind
  directory: string | undefined
  onClose: () => void
  onCreated: (result: CreateFileResult) => void
}) {
  const ctx = usePlugin<typeof definition>()
  const bridge = ctx.main(Bridge)

  const [kind, setKind] = createSignal<CreateKind>("agent")
  const [name, setName] = createSignal("")
  const [description, setDescription] = createSignal("")
  const [error, setError] = createSignal("")
  const [detail, setDetail] = createSignal("")
  const [busy, setBusy] = createSignal(false)

  const trimmedName = () => name().trim()
  const nameValid = () => /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,47}$/u.test(trimmedName())

  const preview = () => {
    const value = trimmedName() || "<имя>"
    const base = props.scope === "global" ? "" : ".opencode/"

    if (kind() === "instructions") return "AGENTS.md"
    if (kind() === "skill") return `${base}skills/${value}/SKILL.md`
    if (kind() === "command") return `${base}commands/${value}.md`

    return `${base}agents/${value}.md`
  }

  const submit = async () => {
    if (busy()) return
    if (!nameValid()) {
      setError(ctx.t("create.invalidName"))

      return
    }

    setBusy(true)
    setError("")
    setDetail("")

    try {
      const result = await bridge.createFile({
        scope: props.scope,
        directory: props.scope === "project" ? props.directory : undefined,
        kind: kind(),
        name: trimmedName(),
        description: description().trim() || undefined,
      })

      ctx.toast.show({
        variant: "success",
        title: ctx.t("create.done"),
        description: result.file.relative,
      })
      props.onCreated(result)
      props.onClose()
    } catch (cause) {
      logFailure("createFile", cause)
      setError(fileErrorText(cause, (key) => ctx.t(key)))
      setDetail(technicalDetail(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ctx.ui.Dialog
      title={ctx.t("create.title")}
      description={
        props.scope === "global"
          ? ctx.t("create.description.global")
          : ctx.t("create.description.project")
      }
      size="normal"
      footer={
        <>
          <ctx.ui.Button size="small" variant="ghost" disabled={busy()} onClick={props.onClose}>
            {ctx.t("common.cancel")}
          </ctx.ui.Button>
          <ctx.ui.Button
            size="small"
            variant="contrast"
            busy={busy()}
            disabled={!nameValid() || busy()}
            onClick={() => void submit()}
          >
            {ctx.t("create.submit")}
          </ctx.ui.Button>
        </>
      }
    >
      <div class="as-form">
        <div class="as-field">
          <span class="as-field-label">{ctx.t("create.kind")}</span>
          <ctx.ui.Select
            label={ctx.t("create.kind")}
            value={kind()}
            options={CREATE_KINDS.map((value) => ({ value, label: ctx.t(KIND_KEYS[value]) }))}
            onChange={(value) => {
              setKind(value)
              setError("")
            }}
          />
        </div>

        <div class="as-field">
          <span class="as-field-label">{ctx.t("create.name")}</span>
          <ctx.ui.TextInput
            label={ctx.t("create.name")}
            value={name()}
            placeholder={ctx.t("create.namePlaceholder")}
            size="large"
            autofocus
            invalid={trimmedName().length > 0 && !nameValid()}
            onInput={(value) => {
              setName(value)
              setError("")
            }}
            onSubmit={() => void submit()}
          />
          <span class="as-field-hint">{ctx.t("create.nameHint")}</span>
        </div>

        <Show when={kind() !== "instructions"}>
          <div class="as-field">
            <span class="as-field-label">{ctx.t("create.descriptionField")}</span>
            <ctx.ui.TextInput
              label={ctx.t("create.descriptionField")}
              value={description()}
              placeholder={ctx.t("create.descriptionPlaceholder")}
              size="large"
              onInput={setDescription}
              onSubmit={() => void submit()}
            />
            <span class="as-field-hint">{ctx.t("create.descriptionHint")}</span>
          </div>
        </Show>

        <div class="as-field">
          <span class="as-field-label">{ctx.t("create.path")}</span>
          <code class="as-path-preview">{preview()}</code>
        </div>

        <Show when={error()}>
          {(text) => <div class="as-dialog-error">{text()}</div>}
        </Show>

        <Show when={detail()}>
          {(text) => (
            <div class="as-dialog-detail">
              <span class="as-field-label">{ctx.t("create.detail")}</span>
              <code>{text()}</code>
            </div>
          )}
        </Show>
      </div>
    </ctx.ui.Dialog>
  )
}

/**
 * One file: metadata, CodeMirror editor and the save/reload toolbar. Content
 * is loaded through the bridge; the window never touches the disk itself.
 */
function FilePane(props: {
  selection: Selection | undefined
  missing: boolean
  directory: string | undefined
  onDirtyChange: (dirty: boolean) => void
  onSaved: () => void
  onDeleted: (scope: ScopeKind) => void
}) {
  const ctx = usePlugin<typeof definition>()
  const bridge = ctx.main(Bridge)

  const [file, setFile] = createSignal<LoadedFile>()
  const [phase, setPhase] = createSignal<"empty" | "loading" | "ready" | "error">("empty")
  const [error, setError] = createSignal("")
  const [conflict, setConflict] = createSignal(false)
  const [conflictMode, setConflictMode] = createSignal<"save" | "delete">("save")
  const [saving, setSaving] = createSignal(false)
  const [deleting, setDeleting] = createSignal(false)
  let loadId = 0

  const reference = (selection: Selection) => ({
    scope: selection.scope,
    directory: selection.scope === "project" ? props.directory : undefined,
    path: selection.file.path,
  })

  const dirty = () => {
    const current = file()

    return current ? current.content !== current.saved : false
  }

  const load = async (selection: Selection) => {
    const id = ++loadId
    setFile(undefined)
    setPhase("loading")
    setError("")
    setConflict(false)
    setConflictMode("save")
    props.onDirtyChange(false)

    try {
      const result = await bridge.readFile(reference(selection))
      if (id !== loadId) return

      setFile({
        path: result.path,
        content: result.content,
        saved: result.content,
        hash: result.hash,
        mtimeMs: result.mtimeMs,
        size: result.size,
        eol: result.eol,
        bom: result.bom,
        language: editorLanguage(result.path),
      })
      setPhase("ready")
    } catch (cause) {
      if (id !== loadId) return
      logFailure("readFile", cause)
      setError(fileErrorText(cause, (key) => ctx.t(key)))
      setPhase("error")
    }
  }

  createEffect(
    on(
      () => {
        const selection = props.selection

        return selection ? `${selection.scope}\u0000${selection.file.path}` : undefined
      },
      () => {
        const selection = props.selection

        if (!selection) {
          loadId += 1
          setFile(undefined)
          setPhase("empty")
          setError("")
          setConflict(false)
          setConflictMode("save")
          props.onDirtyChange(false)

          return
        }

        void load(selection)
      },
    ),
  )

  const updateContent = (value: string) => {
    const current = file()
    if (!current || current.content === value) return

    setFile({ ...current, content: value })
    if (error()) setError("")
    props.onDirtyChange(value !== current.saved)
  }

  const revert = () => {
    const current = file()
    if (!current) return

    setFile({ ...current, content: current.saved })
    props.onDirtyChange(false)
  }

  const reload = () => {
    const selection = props.selection
    if (selection) void load(selection)
  }

  const save = async (force: boolean) => {
    const current = file()
    const selection = props.selection

    if (!current || !selection || current.path !== selection.file.path || saving() || deleting()) return
    if (!force && current.content === current.saved) return

    setSaving(true)
    setError("")

    try {
      const result = await bridge.saveFile({
        ...reference(selection),
        content: current.content,
        expectedHash: current.hash,
        expectedMtimeMs: current.mtimeMs,
        force,
      })

      if (file()?.path !== current.path) return

      setFile((value) =>
        value
          ? {
              ...value,
              saved: current.content,
              hash: result.hash,
              mtimeMs: result.mtimeMs,
              size: result.size,
            }
          : value,
      )
      setConflict(false)
      props.onSaved()
      const latest = file()
      props.onDirtyChange(latest ? latest.content !== latest.saved : false)
      ctx.toast.show({
        variant: "success",
        title: ctx.t("editor.saved"),
        description: baseName(current.path),
      })
    } catch (cause) {
      if (file()?.path !== current.path) return
      logFailure("saveFile", cause)

      if (errorCode(cause).includes("conflict")) {
        setConflictMode("save")
        setConflict(true)
      } else {
        setError(fileErrorText(cause, (key) => ctx.t(key)))
      }
    } finally {
      setSaving(false)
    }
  }

  const remove = async (force: boolean) => {
    const current = file()
    const selection = props.selection

    if (!current || !selection || current.path !== selection.file.path) return
    if (saving() || deleting() || dirty()) return
    if (selection.category === "config") return

    if (!force) {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("delete.confirm.title"),
        description:
          selection.category === "skills"
            ? ctx.t("delete.confirm.skill")
            : ctx.t("delete.confirm.text"),
        confirm: ctx.t("delete.confirm.action"),
        cancel: ctx.t("common.cancel"),
        danger: true,
      })

      if (!confirmed) return
    }

    setDeleting(true)
    setError("")
    setConflict(false)

    try {
      await bridge.deleteFile({
        ...reference(selection),
        expectedHash: current.hash,
        expectedMtimeMs: current.mtimeMs,
        force,
      })

      setFile(undefined)
      setPhase("empty")
      props.onDirtyChange(false)
      props.onDeleted(selection.scope)
      ctx.toast.show({
        variant: "success",
        title: ctx.t("delete.done"),
        description: baseName(current.path),
      })
    } catch (cause) {
      logFailure("deleteFile", cause)

      if (errorCode(cause).includes("conflict")) {
        setConflictMode("delete")
        setConflict(true)
      } else {
        setError(fileErrorText(cause, (key) => ctx.t(key)))
      }
    } finally {
      setDeleting(false)
    }
  }

  /** A conflict means someone changed the file after it was opened: ask again. */
  const forceDelete = async () => {
    const selection = props.selection
    if (!selection) return

    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("delete.conflict.confirmTitle"),
      description:
        selection.category === "skills"
          ? ctx.t("delete.conflict.confirmSkill")
          : ctx.t("delete.conflict.confirmText"),
      confirm: ctx.t("delete.conflict.action"),
      cancel: ctx.t("common.cancel"),
      danger: true,
    })

    if (confirmed) await remove(true)
  }

  return (
    <section class="as-details">
      <Show
        when={props.selection}
        fallback={
          <div class="as-details-empty">
            <div class="as-editor-icon">
              <ctx.ui.Icon name="file-document" size="large" />
            </div>
            <div class="as-editor-title">{ctx.t("details.empty.title")}</div>
            <p class="as-muted as-small">{ctx.t("details.empty.text")}</p>
          </div>
        }
      >
        {(selection) => (
          <>
            <header class="as-details-head">
              <div class="as-details-icon">
                <ctx.ui.Icon name="file-document" size="large" />
              </div>
              <div class="as-details-heading">
                <div class="as-details-title" title={selection().file.path}>
                  <span>{baseName(selection().file.path)}</span>
                  <Show when={dirty()}>
                    <span class="as-dirty" title={ctx.t("editor.unsaved")}>
                      ●
                    </span>
                  </Show>
                </div>
                <div class="as-details-badges">
                  <span class="as-badge">{ctx.t(CATEGORY_KEYS[selection().category])}</span>
                  <span class="as-badge">{ctx.t(SCOPE_KEYS[selection().scope])}</span>
                  <Show when={file()}>
                    {(current) => (
                      <>
                        <span class="as-badge">{current().eol === "crlf" ? "CRLF" : "LF"}</span>
                        <span class="as-badge">UTF-8{current().bom ? " BOM" : ""}</span>
                      </>
                    )}
                  </Show>
                </div>
              </div>
              <div class="as-details-head-actions">
                <ctx.ui.Tooltip
                  value={
                    selection().category === "config"
                      ? ctx.t("delete.hint.config")
                      : dirty()
                        ? ctx.t("delete.hint.dirty")
                        : ctx.t("delete.button")
                  }
                >
                  <ctx.ui.IconButton
                    icon="trash"
                    size="small"
                    variant="ghost-muted"
                    label={ctx.t("delete.button")}
                    disabled={
                      !file() ||
                      dirty() ||
                      saving() ||
                      deleting() ||
                      selection().category === "config"
                    }
                    busy={deleting()}
                    onClick={() => void remove(false)}
                  />
                </ctx.ui.Tooltip>
              </div>
            </header>

            <div class="as-file-meta">
              <span class="as-path" title={selection().file.path}>
                {selection().file.relative}
              </span>
              <span class="as-meta-sep">·</span>
              <span>{formatSize(file()?.size ?? selection().file.size)}</span>
              <span class="as-meta-sep">·</span>
              <span>{formatTime(file()?.mtimeMs ?? selection().file.mtimeMs)}</span>
            </div>

            <Show when={props.missing}>
              <div class="as-warning">
                <ctx.ui.Icon name="circle-exclamation" size="small" />
                <span>{ctx.t("details.missing")}</span>
              </div>
            </Show>

            <Show when={conflict()}>
              <div class="as-conflict">
                <ctx.ui.Icon name="circle-exclamation" size="small" />
                <div class="as-conflict-text">
                  <div class="as-conflict-title">
                    {conflictMode() === "delete"
                      ? ctx.t("delete.conflict.title")
                      : ctx.t("editor.conflict.title")}
                  </div>
                  <p>
                    {conflictMode() === "delete"
                      ? ctx.t("delete.conflict.text")
                      : ctx.t("editor.conflict.text")}
                  </p>
                </div>
                <div class="as-conflict-actions">
                  <ctx.ui.Button size="small" onClick={reload}>
                    {ctx.t("editor.reload")}
                  </ctx.ui.Button>
                  <ctx.ui.Button
                    size="small"
                    variant="danger"
                    disabled={saving() || deleting()}
                    onClick={() => void (conflictMode() === "delete" ? forceDelete() : save(true))}
                  >
                    {conflictMode() === "delete"
                      ? ctx.t("delete.conflict.force")
                      : ctx.t("editor.conflict.force")}
                  </ctx.ui.Button>
                </div>
              </div>
            </Show>

            <Show when={error()}>
              {(text) => (
                <div class="as-conflict">
                  <ctx.ui.Icon name="circle-exclamation" size="small" />
                  <div class="as-conflict-text">
                    <div class="as-conflict-title">{ctx.t("editor.errorTitle")}</div>
                    <p>{text()}</p>
                  </div>
                  <div class="as-conflict-actions">
                    <ctx.ui.Button size="small" onClick={reload}>
                      {ctx.t("common.retry")}
                    </ctx.ui.Button>
                  </div>
                </div>
              )}
            </Show>

            <Show
              when={phase() === "loading"}
              fallback={
                <Show
                  when={phase() === "ready" && file()}
                  fallback={
                    <div class="as-editor-placeholder">
                      <Show when={phase() === "empty"}>
                        <span>{ctx.t("editor.loading")}</span>
                      </Show>
                    </div>
                  }
                >
                  <Show when={phase() === "ready" ? file() : undefined}>
                    {(loaded) => (
                      <CodeEditor
                        value={loaded().content}
                        language={loaded().language}
                        onChange={updateContent}
                        onSave={() => void save(false)}
                      />
                    )}
                  </Show>
                </Show>
              }
            >
              <div class="as-editor-placeholder">{ctx.t("editor.loading")}</div>
            </Show>

            <div class="as-editor-toolbar">
              <div class="as-editor-actions">
                <ctx.ui.Button
                  size="small"
                  variant="contrast"
                  icon="check"
                  disabled={!dirty() || saving() || deleting()}
                  busy={saving()}
                  onClick={() => void save(false)}
                >
                  {saving() ? ctx.t("editor.saving") : ctx.t("editor.save")}
                </ctx.ui.Button>
                <ctx.ui.Button
                  size="small"
                  variant="ghost"
                  disabled={!dirty() || saving() || deleting()}
                  onClick={revert}
                >
                  {ctx.t("editor.revert")}
                </ctx.ui.Button>
                <ctx.ui.Button
                  size="small"
                  variant="ghost"
                  icon="refresh"
                  disabled={saving() || deleting()}
                  onClick={reload}
                >
                  {ctx.t("editor.reload")}
                </ctx.ui.Button>
              </div>
              <div class="as-editor-hint">{ctx.t("editor.saveHint")}</div>
            </div>
          </>
        )}
      </Show>
    </section>
  )
}

function Explorer(props: {
  variant: "panel" | "settings"
  global: Resource<DiscoveryScope>
  project?: Resource<DiscoveryScope>
  projectName?: string
  projectRoot?: string
  onRetryGlobal: () => unknown
  onRetryProject?: () => unknown
  onSaved: () => void
}) {
  const ctx = usePlugin<typeof definition>()
  const [selection, setSelection] = createSignal<Selection>()
  const [dirty, setDirty] = createSignal(false)
  const [pending, setPending] = createSignal<Selection>()
  const [context, setContext] = createSignal<ContextTarget>()

  const requestSelect = (scope: ScopeKind, category: CategoryId, file: DiscoveryFile) => {
    const next: Selection = { scope, category, file }

    if (dirty() && selection()?.file.path !== file.path) {
      setPending(next)

      return
    }

    setSelection(next)
  }

  const confirmSwitch = () => {
    const next = pending()
    if (!next) return

    setPending(undefined)
    setDirty(false)
    setSelection(next)
  }

  const handleCreated = async (scope: ScopeKind, result: CreateFileResult) => {
    setDirty(false)
    setPending(undefined)

    try {
      if (scope === "global") await props.onRetryGlobal()
      else await props.onRetryProject?.()
    } catch (cause) {
      // The file exists; only the tree could not refresh. Keep it open anyway.
      logFailure("discover", cause)
      ctx.toast.show({
        variant: "error",
        title: ctx.t("error.generic"),
        description: result.file.relative,
      })
    }

    setSelection({ scope, category: result.category, file: result.file })
  }

  const openCreate = async (scope: ScopeKind) => {
    if (scope === "project" && !props.projectRoot) return

    // Creating a file selects it, which replaces the editor content: ask
    // before throwing away unsaved edits.
    if (dirty()) {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("editor.discard.title"),
        description: ctx.t("create.discard.text"),
        confirm: ctx.t("create.discard.confirm"),
        cancel: ctx.t("common.cancel"),
        danger: true,
      })

      if (!confirmed) return

      setDirty(false)
      setPending(undefined)
      setSelection(undefined)
    }

    ctx.dialogs.open((dialog) => (
      <CreateDialog
        scope={scope}
        directory={props.projectRoot}
        onClose={dialog.close}
        onCreated={(result) => void handleCreated(scope, result)}
      />
    ))
  }

  const handleDeleted = (scope: ScopeKind) => {
    setDirty(false)
    setPending(undefined)
    setSelection(undefined)

    if (scope === "global") void props.onRetryGlobal()
    else void props.onRetryProject?.()
  }

  /** Keeps the popup inside the window even when the click is near an edge. */
  const contextStyle = createMemo(() => {
    const target = context()
    if (!target) return undefined

    const x = Math.max(8, Math.min(target.x, window.innerWidth - 232))
    const y = Math.max(8, Math.min(target.y, window.innerHeight - 88))

    return `left: ${x}px; top: ${y}px`
  })

  const revealContext = async () => {
    const target = context()
    setContext(undefined)
    if (!target) return

    if (!ctx.desktop) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("context.desktopOnly"),
        description: target.label,
      })

      return
    }

    try {
      const opened = await ctx.desktop.reveal(target.path)

      if (!opened) {
        ctx.toast.show({
          variant: "error",
          title: ctx.t("context.failed"),
          description: target.label,
        })
      }
    } catch (cause) {
      logFailure("reveal", cause)
      ctx.toast.show({
        variant: "error",
        title: ctx.t("context.failed"),
        description: target.label,
      })
    }
  }

  onMount(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && context()) {
        event.stopPropagation()
        setContext(undefined)
      }
    }

    window.addEventListener("keydown", handleKey, true)
    onCleanup(() => window.removeEventListener("keydown", handleKey, true))
  })

  const selectionView = createMemo(() => {
    const current = selection()
    if (!current) return undefined

    const resource = current.scope === "global" ? props.global : props.project
    const scope = resource ? resourceData(resource) : undefined
    if (!scope) return { selection: current, missing: false }

    const found = scope.categories
      .flatMap((category) => category.files)
      .find((item) => item.path === current.file.path)

    return found
      ? { selection: { ...current, file: found }, missing: false }
      : { selection: current, missing: true }
  })

  const settings = () => props.variant === "settings"

  return (
    <>
      <Show when={pending()}>
        <div class={settings() ? "as-confirm as-confirm-inset" : "as-confirm"}>
          <ctx.ui.Icon name="circle-exclamation" size="small" />
          <div class="as-confirm-text">
            <div class="as-confirm-title">{ctx.t("editor.discard.title")}</div>
            <div class="as-muted as-small">{ctx.t("editor.discard.text")}</div>
          </div>
          <div class="as-confirm-actions">
            <ctx.ui.Button size="small" variant="danger" onClick={confirmSwitch}>
              {ctx.t("editor.discard.confirm")}
            </ctx.ui.Button>
            <ctx.ui.Button
              size="small"
              variant="ghost"
              onClick={() => setPending(undefined)}
            >
              {ctx.t("editor.discard.cancel")}
            </ctx.ui.Button>
          </div>
        </div>
      </Show>

      <div class={settings() ? "as-body as-settings-explorer" : "as-body"}>
        <aside class={settings() ? "as-settings-tree" : "as-tree"}>
          <ScopeCard
            kind="global"
            title={ctx.t("scope.global")}
            resource={props.global}
            selectedPath={selection()?.file.path}
            onSelect={requestSelect}
            onCreate={openCreate}
            onRetry={props.onRetryGlobal}
            onContext={setContext}
          />

          <Show when={props.project}>
            {(project) => (
              <>
                <div class="as-separator" />

                <ScopeCard
                  kind="project"
                  title={ctx.t("scope.project")}
                  subtitle={props.projectName}
                  resource={project()}
                  selectedPath={selection()?.file.path}
                  onSelect={requestSelect}
                  onCreate={openCreate}
                  onRetry={() => props.onRetryProject?.()}
                  onContext={setContext}
                />
              </>
            )}
          </Show>
        </aside>

        <FilePane
          selection={selectionView()?.selection}
          missing={selectionView()?.missing ?? false}
          directory={props.projectRoot}
          onDirtyChange={setDirty}
          onSaved={props.onSaved}
          onDeleted={handleDeleted}
        />
      </div>

      <Show when={context()}>
        {(target) => (
          <Portal>
            <div
              class="as-context-scrim"
              onMouseDown={() => setContext(undefined)}
              onContextMenu={(event) => {
                event.preventDefault()
                setContext(undefined)
              }}
            >
              <div
                class="as-context-menu"
                style={contextStyle()}
                role="menu"
                onMouseDown={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.preventDefault()}
              >
                <button
                  type="button"
                  class="as-context-item"
                  onClick={() => void revealContext()}
                >
                  <ctx.ui.Icon name="folder" size="small" />
                  <span>{ctx.t("context.open")}</span>
                </button>
                <div class="as-context-label" title={target().label}>
                  {target().label}
                </div>
              </div>
            </div>
          </Portal>
        )}
      </Show>
    </>
  )
}

export function PanelView(props: { session: MountedSession }) {
  const ctx = usePlugin<typeof definition>()
  const bridge = ctx.main(Bridge)

  const projectRoot = () =>
    props.session.listedProject?.worktree ??
    props.session.project?.worktree ??
    props.session.directory

  const projectName = () => props.session.listedProject?.name ?? baseName(projectRoot())

  const [global, { refetch: refetchGlobal }] = createResource(() =>
    bridge.discover({ scope: "global" }),
  )
  const [project, { refetch: refetchProject }] = createResource(projectRoot, (directory) =>
    bridge.discover({ scope: "project", directory }),
  )

  const refresh = () => {
    void refetchGlobal()
    void refetchProject()
  }

  return (
    <div class="as-root">
      <header class="as-header">
        <div class="as-header-text">
          <h2 class="as-title">{ctx.t("title")}</h2>
          <p class="as-subtitle">{ctx.t("description")}</p>
        </div>
        <ctx.ui.Button
          size="small"
          icon="refresh"
          busy={global.loading || project.loading}
          onClick={refresh}
        >
          {ctx.t("common.refresh")}
        </ctx.ui.Button>
      </header>

      <Explorer
        variant="panel"
        global={global}
        project={project}
        projectName={projectName()}
        projectRoot={projectRoot()}
        onRetryGlobal={() => refetchGlobal()}
        onRetryProject={() => refetchProject()}
        onSaved={refresh}
      />
    </div>
  )
}

export function SettingsView() {
  const ctx = usePlugin<typeof definition>()
  const ui = ctx.ui
  const bridge = ctx.main(Bridge)

  const [global, { refetch }] = createResource(() => bridge.discover({ scope: "global" }))

  return (
    <ui.SettingsLayout title={ctx.t("title")} description={ctx.t("description")}>
      <ui.SettingsSection title={ctx.t("settings.status")}>
        <ui.SettingsRow
          id="status"
          title={ctx.t("settings.status.title")}
          description={ctx.t("settings.status.description")}
        >
          <span class="as-status-pill">{ctx.t("settings.pluginVersion")} 0.3.0</span>
        </ui.SettingsRow>
        <ui.SettingsRow id="version" title={ctx.t("settings.version")}>
          <span class="as-muted">
            OpenCode {ctx.app.version} · {ctx.app.platform}
          </span>
        </ui.SettingsRow>
        <ui.SettingsRow
          id="bridge"
          title={ctx.t("settings.bridge")}
          description={ctx.t("settings.bridge.description")}
        >
          <BridgeCheck />
        </ui.SettingsRow>
      </ui.SettingsSection>

      <ui.SettingsSection
        title={ctx.t("settings.discovery")}
        footer={
          <Explorer
            variant="settings"
            global={global}
            onRetryGlobal={() => refetch()}
            onSaved={() => void refetch()}
          />
        }
      >
        <ui.SettingsRow
          id="discovery"
          title={ctx.t("settings.discovery.title")}
          description={ctx.t("settings.discovery.description")}
        >
          <ctx.ui.Button
            size="small"
            icon="refresh"
            busy={global.loading}
            onClick={() => void refetch()}
          >
            {ctx.t("common.refresh")}
          </ctx.ui.Button>
        </ui.SettingsRow>
        <ui.SettingsRow
          id="discovery-sources"
          title={ctx.t("settings.discovery.sources")}
          description={ctx.t("settings.discovery.sources.description")}
        />
        <ui.SettingsRow
          id="discovery-project"
          title={ctx.t("settings.discovery.project")}
          description={ctx.t("settings.discovery.project.description")}
        />
      </ui.SettingsSection>

      <ui.SettingsSection title={ctx.t("settings.editor")}>
        <ui.SettingsRow
          id="editor-format"
          title={ctx.t("settings.editor.format")}
          description={ctx.t("settings.editor.format.description")}
        />
        <ui.SettingsRow
          id="editor-conflict"
          title={ctx.t("settings.editor.conflict")}
          description={ctx.t("settings.editor.conflict.description")}
        />
        <ui.SettingsRow
          id="editor-limits"
          title={ctx.t("settings.editor.limits")}
          description={ctx.t("settings.editor.limits.description")}
        />
      </ui.SettingsSection>

      <ui.SettingsSection title={ctx.t("settings.files")}>
        <ui.SettingsRow
          id="files-create"
          title={ctx.t("settings.files.create")}
          description={ctx.t("settings.files.create.description")}
        />
        <ui.SettingsRow
          id="files-delete"
          title={ctx.t("settings.files.delete")}
          description={ctx.t("settings.files.delete.description")}
        />
      </ui.SettingsSection>

      <ui.SettingsSection title={ctx.t("settings.surface")}>
        <ui.SettingsRow
          id="surface-panel"
          title={ctx.t("settings.surface.panel")}
          description={ctx.t("settings.surface.panel.description")}
        />
        <ui.SettingsRow
          id="surface-settings"
          title={ctx.t("settings.surface.settings")}
          description={ctx.t("settings.surface.settings.description")}
        />
      </ui.SettingsSection>
    </ui.SettingsLayout>
  )
}

function BridgeCheck() {
  const ctx = usePlugin<typeof definition>()
  const bridge = ctx.main(Bridge)
  const [loading, setLoading] = createSignal(false)
  const [detail, setDetail] = createSignal("")

  const check = async () => {
    setLoading(true)

    try {
      const info = await bridge.ping()
      const text = `OpenCode ${info.version} · ${info.platform} · Electron ${info.electron || "—"}`
      setDetail(text)
      ctx.toast.show({ variant: "success", title: ctx.t("bridge.ok"), description: text })
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      setDetail(text)
      ctx.toast.show({ variant: "error", title: ctx.t("bridge.error"), description: text })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div class="as-bridge">
      <ctx.ui.Button
        size="small"
        icon="circle-check"
        busy={loading()}
        onClick={() => void check()}
      >
        {loading() ? ctx.t("bridge.checking") : ctx.t("bridge.check")}
      </ctx.ui.Button>
      <Show when={detail()}>
        {(text) => <span class="as-muted as-small as-bridge-result">{text()}</span>}
      </Show>
    </div>
  )
}
