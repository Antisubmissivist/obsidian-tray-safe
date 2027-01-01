// From an older version to this one without restarting Obsidian. Usage: node upgrade.mjs <temp root> <folder with the old main.js and manifest.json>
import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { launch, quit, steps } from "./app.mjs";

const [root, old] = process.argv.slice(2);
const step = steps();
// What the person had chosen has to stay.
const settings = { launchOnStartup: true, toggleWindowHotkey: "Ctrl+Alt+Shift+F8", quickNoteHotkey: "", autoCommit: true, commitOnHide: true, trayIconTooltip: "{{vault}} | Obsidian" };
renameSync("dist", "dist-new");
mkdirSync("dist");
let app;
try {
  for (const f of ["main.js", "manifest.json"]) copyFileSync(join(old, f), `dist/${f}`);
  app = await launch("upgrade", 9391, root, { settings });
} finally {
  cpSync("dist-new", "dist", { recursive: true });
  const { rmSync } = await import("node:fs");
  rmSync("dist-new", { recursive: true });
}
try {
  await step("the new version takes over: one icon, same settings and hotkey", async () => {
    const from = await app.run(() => window.app.plugins.plugins["tray-safe"].manifest.version);
    cpSync("dist", join(app.home, "vault/.obsidian/plugins/tray-safe"), { recursive: true });
    const to = await app.run(async () => {
      const p = window.app.plugins;
      await p.disablePlugin("tray-safe");
      await p.loadManifests();
      await p.enablePlugin("tray-safe");
      return p.plugins["tray-safe"].manifest.version;
    });
    const r = await app.main(({ electron, slot }) => ({ old: electron.app.__traySafeTrays?.size, icon: slot.tray !== null, version: slot.version, hotkey: electron.globalShortcut.isRegistered("Ctrl+Alt+Shift+F8") }));
    assert.deepEqual(r, { old: 0, icon: true, version: to, hotkey: true });
    assert.deepEqual(await app.run(() => { const { autoCommit, commitOnHide, launchOnStartup, quickNoteHotkey } = window.app.plugins.plugins["tray-safe"].settings; return [autoCommit, commitOnHide, launchOnStartup, quickNoteHotkey]; }), [true, true, true, ""]);
    return `${from} to ${to}`;
  });
} finally {
  await quit(app);
}
