import { Plugin } from "@opencode/plugin"

/**
 * Minimal server part.
 *
 * The Desktop app loads a package's GUI through its background server, so the
 * package needs an active server plugin for `./gui-experimental` to be served.
 * This part adds no tools, hooks or agents: the plugin's work happens in the
 * GUI and in the Electron main process.
 */
export default Plugin.define({
  id: "agents-setup",
  setup() {},
})
