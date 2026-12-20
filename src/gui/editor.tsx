import { createEffect, onCleanup, onMount } from "solid-js"
import { Compartment, EditorState, Prec, type Extension } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { markdown } from "@codemirror/lang-markdown"
import { json } from "@codemirror/lang-json"
import { basicSetup } from "codemirror"
import { tags } from "@lezer/highlight"
import { usePlugin } from "@opencode/plugin/gui"
import type { definition } from "./definition"

export type EditorLanguage = "markdown" | "json"

interface Palette {
  keyword: string
  string: string
  number: string
  comment: string
  function: string
  variable: string
  type: string
  operator: string
  link: string
}

const lightPalette: Palette = {
  keyword: "#cf222e",
  string: "#0a3069",
  number: "#0550ae",
  comment: "#6e7781",
  function: "#8250df",
  variable: "#953800",
  type: "#0550ae",
  operator: "#24292f",
  link: "#0969da",
}

const darkPalette: Palette = {
  keyword: "#ff7b72",
  string: "#a5d6ff",
  number: "#79c0ff",
  comment: "#8b949e",
  function: "#d2a8ff",
  variable: "#ffa657",
  type: "#79c0ff",
  operator: "#c9d1d9",
  link: "#58a6ff",
}

function highlightStyle(dark: boolean) {
  const palette = dark ? darkPalette : lightPalette

  return HighlightStyle.define([
    { tag: tags.keyword, color: palette.keyword },
    {
      tag: [tags.name, tags.deleted, tags.character, tags.propertyName, tags.macroName],
      color: palette.variable,
    },
    { tag: [tags.function(tags.variableName), tags.labelName], color: palette.function },
    {
      tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)],
      color: palette.number,
    },
    { tag: [tags.definition(tags.name), tags.separator], color: "inherit" },
    {
      tag: [
        tags.typeName,
        tags.className,
        tags.number,
        tags.changed,
        tags.annotation,
        tags.modifier,
        tags.self,
        tags.namespace,
      ],
      color: palette.type,
    },
    {
      tag: [tags.operator, tags.operatorKeyword, tags.url, tags.escape, tags.regexp],
      color: palette.operator,
    },
    { tag: [tags.meta, tags.comment], color: palette.comment },
    { tag: tags.strong, fontWeight: "600" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: tags.link, color: palette.link, textDecoration: "underline" },
    { tag: tags.heading, fontWeight: "600", color: palette.keyword },
    { tag: [tags.atom, tags.bool, tags.special(tags.variableName)], color: palette.number },
    { tag: [tags.processingInstruction, tags.string, tags.inserted], color: palette.string },
    { tag: tags.invalid, color: "#f85149" },
  ])
}

function editorTheme(dark: boolean, font: string): Extension {
  const cursor = dark ? "#e6edf3" : "#1f2328"

  return [
    EditorView.theme(
      {
        "&": {
          height: "100%",
          width: "100%",
          fontSize: "12.5px",
          color: "inherit",
          backgroundColor: "transparent",
        },
        "&.cm-focused": { outline: "none" },
        ".cm-scroller": { fontFamily: font, lineHeight: "1.55", overflow: "auto" },
        ".cm-content": { padding: "10px 0", caretColor: cursor },
        ".cm-line": { padding: "0 12px 0 6px" },
        ".cm-gutters": {
          backgroundColor: "transparent",
          color: dark ? "#8b949e" : "#6e7781",
          border: "none",
          paddingLeft: "4px",
        },
        ".cm-activeLine": {
          backgroundColor: dark ? "rgba(255, 255, 255, 0.045)" : "rgba(0, 0, 0, 0.035)",
        },
        ".cm-activeLineGutter": {
          backgroundColor: "transparent",
          color: dark ? "#e6edf3" : "#1f2328",
        },
        ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
          backgroundColor: dark ? "rgba(51, 146, 255, 0.28)" : "rgba(9, 105, 218, 0.2)",
        },
        ".cm-cursor, .cm-dropCursor": { borderLeftColor: cursor },
        ".cm-matchingBracket": {
          backgroundColor: dark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.08)",
          outline: "none",
        },
        ".cm-searchMatch": {
          backgroundColor: dark ? "rgba(187, 128, 9, 0.35)" : "rgba(255, 213, 0, 0.45)",
        },
        ".cm-searchMatch.cm-searchMatch-selected": {
          backgroundColor: dark ? "rgba(187, 128, 9, 0.6)" : "rgba(255, 213, 0, 0.75)",
        },
        ".cm-panels": {
          backgroundColor: dark ? "#161b22" : "#f6f8fa",
          color: dark ? "#e6edf3" : "#1f2328",
        },
        ".cm-foldPlaceholder": {
          backgroundColor: "transparent",
          border: "none",
          color: "inherit",
        },
        ".cm-tooltip": {
          backgroundColor: dark ? "#161b22" : "#ffffff",
          color: "inherit",
          border: dark ? "1px solid #30363d" : "1px solid #d0d7de",
        },
      },
      { dark },
    ),
    syntaxHighlighting(highlightStyle(dark)),
  ]
}

function languageExtension(language: EditorLanguage): Extension {
  return language === "json" ? json() : markdown()
}

export function editorLanguage(file: string): EditorLanguage {
  return /\.jsonc?$/i.test(file) ? "json" : "markdown"
}

export interface CodeEditorProps {
  value: string
  language: EditorLanguage
  onChange: (value: string) => void
  onSave: () => void
}

/**
 * CodeMirror 6 editor of one file. The parent keeps the text and passes it
 * back through `value`; the editor only reports edits and Ctrl/Cmd+S.
 */
export function CodeEditor(props: CodeEditorProps) {
  const ctx = usePlugin<typeof definition>()
  const theme = new Compartment()
  const language = new Compartment()

  let host: HTMLDivElement | undefined
  let view: EditorView | undefined

  const currentTheme = () => editorTheme(ctx.appearance.mode() === "dark", ctx.appearance.font("mono"))

  onMount(() => {
    if (!host) return

    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: props.value,
        extensions: [
          basicSetup,
          EditorView.lineWrapping,
          theme.of(currentTheme()),
          language.of(languageExtension(props.language)),
          Prec.highest(
            keymap.of([
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  props.onSave()
                  return true
                },
              },
            ]),
          ),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) props.onChange(update.state.doc.toString())
          }),
        ],
      }),
    })
  })

  createEffect(() => {
    const value = props.value
    if (!view) return

    const current = view.state.doc.toString()
    if (current === value) return

    view.dispatch({ changes: { from: 0, to: current.length, insert: value } })
  })

  createEffect(() => {
    const extension = languageExtension(props.language)
    view?.dispatch({ effects: language.reconfigure(extension) })
  })

  createEffect(() => {
    const extension = currentTheme()
    view?.dispatch({ effects: theme.reconfigure(extension) })
  })

  onCleanup(() => view?.destroy())

  return <div class="as-editor-host" ref={host} />
}
