// Closing, hiding, crashing and coming back, in a real, isolated window. Usage: node windows.mjs <temp root>
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { attach, click, launch, quit, sleep, steps, until } from "./app.mjs";

const PORT = 9351;
const step = steps();
let app = await launch("windows", PORT, process.argv[2]);
const state = () => app.main(({ win, slot, seen }) => ({
  hidden: win.isMinimized(), inTaskbar: seen.taskbar[win.id], maximized: win.isMaximized(), pinned: win.isAlwaysOnTop(), tray: Boolean(slot?.tray && !slot.tray.isDestroyed()),
}));
const clickTray = () => app.main(({ slot }) => { slot.tray.emit("click"); });
const showing = async () => !(await state()).hidden;
const log = () => readFileSync(join(app.home, "data/tray-safe-main.log"), "utf8");
/** After a reload or a crash the old connection is of no use. */
const again = async () => {
  const { child, home, main } = app;
  app.close();
  app = await until("the window answers again", async () => {
    const a = await attach(PORT);
    if (a && await a.run(() => Boolean(window.app?.workspace?.layoutReady && window.app.plugins.plugins["tray-safe"])).catch(() => false)) return a;
    a?.close();
  }, 25);
  const run = app.run;
  Object.assign(app, { child, home, main: (fn, ...args) => run((file, fn, args) => window.electron.remote.require(file).run(window.electron.remote.getCurrentWindow().id, fn, JSON.stringify(args)), join(home, "probe.cjs"), String(fn), args).then((r) => (r === undefined ? undefined : JSON.parse(r))) });
};
const crash = () => app.main(({ win }) => { setTimeout(() => win.webContents.forcefullyCrashRenderer(), 50); });

try {
  await step("one tray icon, and nothing written but the log", async () => {
    assert.equal((await state()).tray, true);
    const files = readdirSync(join(app.home, "data")).filter((f) => f.includes("tray"));
    assert.ok(files.every((f) => f === "tray-safe-main.log"), files.join());
  });
  await step("the X of the window hides it", async () => {
    await click(app, ".titlebar-button.mod-close");
    await until("hidden", async () => (await state()).hidden);
    assert.equal((await state()).inTaskbar, false);
    await sleep(3500); // Obsidian destroys a window three seconds after it was closed
    assert.equal((await state()).hidden, true);
  });
  await step("the tray icon brings it back, maximized and pinned as it was", async () => {
    await clickTray();
    await until("shown", showing);
    assert.equal((await state()).inTaskbar, true);
    await app.main(({ win }) => { win.maximize(); });
    await app.main(({ slot }) => { slot.hide(); });
    await until("hidden", async () => (await state()).hidden);
    await clickTray();
    await until("maximized", async () => (await state()).maximized);
    await app.main(({ win }) => { win.unmaximize(); });
    await sleep(500);
    await app.main(({ win }) => { win.setAlwaysOnTop(true); });
    await app.main(({ slot }) => { slot.hide(); slot.show(); });
    assert.equal((await state()).pinned, true);
    await app.main(({ win }) => { win.setAlwaysOnTop(false); });
  });
  await step("clicking the tray icon while using the window hides it, although the click takes the focus", async () => {
    await app.main(({ win, slot }) => { win.emit("blur"); slot.tray.emit("click"); });
    await until("hidden", async () => (await state()).hidden);
    await clickTray();
    await until("shown", showing);
  });
  await step("starting Obsidian a second time brings it back into the taskbar", async () => {
    await app.main(({ slot }) => { slot.hide(); });
    await until("hidden", async () => (await state()).hidden);
// What Obsidian does then. Really starting it again would reach the person's own Obsidian, which listens under the same name.
    await app.main(({ win }) => { if (win.isMinimized()) win.restore(); win.focus(); });
    await until("shown", showing);
    await until("in the taskbar", async () => (await state()).inTaskbar);
  });
  await step("closing the settings or a popout closes only that", async () => {
    await app.run(() => { window.app.setting.open(); window.app.workspace.openPopoutLeaf(); });
    await until("three windows", () => app.main(({ electron }) => electron.BrowserWindow.getAllWindows().length >= 2));
    await sleep(1000);
    const [known, all] = await app.main(({ slot, electron }) => [slot.others.size, electron.BrowserWindow.getAllWindows().length]);
    assert.equal(known, all - 1);
    await app.main(({ slot }) => { for (const w of [...slot.others]) w.close(); });
    await until("closed", () => app.main(({ slot }) => slot.others.size === 0));
    assert.equal(await showing(), true);
    return `${known} of them`;
  });
  await step("reloading the app reloads it instead of hiding it", async () => {
    await app.run(() => { window.old = true; setTimeout(() => window.app.commands.executeCommandById("app:reload"), 50); });
    await sleep(1500);
    await again();
    assert.equal(await app.run(() => window.old === undefined), true);
    assert.equal(await showing(), true);
    assert.equal(await app.main(({ electron }) => electron.app.traySafe.slots.size), 1);
  });
  await step("three crashes: loaded again each time, still one icon that works", async () => {
    for (let i = 0; i < 3; i++) {
      await crash();
      await sleep(1000);
      await again();
      assert.equal(await app.main(({ electron }) => electron.app.traySafe.slots.size), 1);
    }
    await app.main(({ slot }) => { slot.hide(); });
    await until("hidden", async () => (await state()).hidden);
    await clickTray();
    await until("shown", showing);
    assert.equal(log().match(/window crashed/g).length, 3);
  });
  await step("the fourth is left alone, and the tray icon still brings the window back", async () => {
    await app.main(({ win, slot }) => {
      setTimeout(() => win.webContents.forcefullyCrashRenderer(), 50);
      setTimeout(() => slot.tray.emit("click"), 4000);
    });
    await sleep(3000);
    assert.match(log(), /not reloaded: too many crashes/);
    await again();
  });
  await step("switching the plugin off leaves no icon and a normal window", async () => {
    await app.main(({ slot, electron }) => { electron.app.lastTray = slot.tray; slot.hide(); });
    await app.run(() => window.app.plugins.disablePlugin("tray-safe"));
    assert.deepEqual(await app.main(({ win, electron, seen }) => [electron.app.lastTray.isDestroyed(), electron.app.traySafe.slots.size, seen.taskbar[win.id]]), [true, 0, true]);
  });
} finally {
  await quit(app);
}
