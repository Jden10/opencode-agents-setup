import { Plugin } from "@opencode/plugin/gui"
import { definition } from "./gui/definition"
import { main } from "./gui/main"
import { setup } from "./gui/window"

/**
 * `./gui-experimental` entry of the package. Both processes evaluate this
 * file: windows run `setup`, the Electron main process runs `main`.
 */
export default Plugin.define({ ...definition, setup, main })
