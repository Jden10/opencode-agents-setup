import {
  Command,
  MenuItem,
  Panel,
  SettingsPage,
  Style,
  type PanelTab,
  type Plugin,
} from "@opencode/plugin/gui"
import css from "./panel.css?inline"
import type { definition } from "./definition"
import { PanelView, SettingsView } from "./view"

const PANEL_ID = "main"
const SETTINGS_PAGE_ID = "agents-setup"

/**
 * Runs in every desktop app window: registers the command, the session side
 * panel, the Settings page and the panel styles.
 */
export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  ctx.add(Style, css)

  const mainTab: PanelTab = {
    id: PANEL_ID,
    get title() {
      return ctx.t("panel.title")
    },
    closable: "compact",
    fallback: true,
  }

  ctx.add(Panel, {
    id: PANEL_ID,
    region: "side",
    wide: true,
    width: 560,
    mobile: {
      get title() {
        return ctx.t("panel.title")
      },
      order: 45,
      kind: "menu",
      icon: "file-tree",
    },
    list: (input) => (input.open.includes(PANEL_ID) ? [mainTab] : []),
    render: (props) => <PanelView session={props.session} />,
  })

  const open = () => {
    const session = ctx.sessions.current()

    if (session) ctx.layout.open(`${ctx.id}:${PANEL_ID}`, session)
    else ctx.layout.settings(SETTINGS_PAGE_ID)
  }

  ctx.add(
    Command,
    (): Command => ({
      id: "open",
      title: ctx.t("command.open"),
      keywords: "агенты agents config конфигурация инструкции skills AGENTS.md opencode.json",
      group: ctx.t("command.group"),
      section: "navigation",
      slash: { name: "agents" },
      featured: true,
      run: open,
    }),
  )

  ctx.add(MenuItem, (): MenuItem => {
    const session = ctx.sessions.current()

    return {
      menu: "session.panel",
      id: "open",
      title: ctx.t("menu.open"),
      icon: "file-tree",
      keybind: `${ctx.id}.open`,
      opened: !!session && ctx.layout.state(`${ctx.id}:${PANEL_ID}`, session) !== "closed",
      run: () => {
        if (session) ctx.layout.open(`${ctx.id}:${PANEL_ID}`, session)
      },
    }
  })

  ctx.add(SettingsPage, {
    id: SETTINGS_PAGE_ID,
    icon: "file-tree",
    get title() {
      return ctx.t("title")
    },
    get entries() {
      return [
        {
          id: "status",
          title: ctx.t("settings.status.title"),
          description: ctx.t("settings.status.description"),
          keywords: "агенты agents плагин plugin статус состояние",
        },
        {
          id: "bridge",
          title: ctx.t("settings.bridge"),
          description: ctx.t("settings.bridge.description"),
          keywords: "ipc main процесс bridge связь",
        },
        {
          id: "discovery",
          title: ctx.t("settings.discovery.title"),
          description: ctx.t("settings.discovery.description"),
          keywords: "файлы обнаружение поиск пути global проект agents skills commands",
        },
        {
          id: "discovery-sources",
          title: ctx.t("settings.discovery.sources"),
          description: ctx.t("settings.discovery.sources.description"),
          keywords: "opencode.json AGENTS.md agents skills commands источники",
        },
        {
          id: "discovery-project",
          title: ctx.t("settings.discovery.project"),
          description: ctx.t("settings.discovery.project.description"),
          keywords: "проект project панель сессии домашний каталог",
        },
        {
          id: "editor-format",
          title: ctx.t("settings.editor.format"),
          description: ctx.t("settings.editor.format.description"),
          keywords: "редактор editor codemirror utf-8 bom lf crlf перевод строк",
        },
        {
          id: "editor-conflict",
          title: ctx.t("settings.editor.conflict"),
          description: ctx.t("settings.editor.conflict.description"),
          keywords: "конфликт conflict sha-256 mtime сохранение",
        },
        {
          id: "editor-limits",
          title: ctx.t("settings.editor.limits"),
          description: ctx.t("settings.editor.limits.description"),
          keywords: "ограничения лимит размер 1 мб utf-8",
        },
        {
          id: "files-create",
          title: ctx.t("settings.files.create"),
          description: ctx.t("settings.files.create.description"),
          keywords: "создание create шаблон template агент skill команда agents.md",
        },
        {
          id: "files-delete",
          title: ctx.t("settings.files.delete"),
          description: ctx.t("settings.files.delete.description"),
          keywords: "удаление delete безвозвратно корзина конфликт",
        },
      ]
    },
    render: () => <SettingsView />,
  })
}
