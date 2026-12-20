import { Plugin } from "@opencode/plugin/gui"
import { i18n } from "./i18n"

/**
 * Declarations read by the host before either setup runs. There is no id:
 * the host derives it from the package name (`agents-setup`).
 */
export const definition = Plugin.define({ i18n })
