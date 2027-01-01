// The settings page, hotkeys and quick notes in one of the languages. Usage: node settings.mjs <temp root> <en|zh|ja>
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { wordsFor } from "../../src/words.ts";
import { launch, quit, sleep, steps, until } from "./app.mjs";

const [root, language] = process.argv.slice(2);
const t = wordsFor(language);
const n = ["en", "zh", "ja"].indexOf(language);
const step = steps();
let app = await launch(`settings-${language}`, 9381 + n, root, { language });
const termsTitle = readFileSync(`docs/terms.${language}.md`, "utf8").split(/\r?\n/)[0].slice(2);
/** In the page: the row with this name. */
const IN_PAGE = `window.row = (name, nth = 0) => [...window.app.setting.activeTab.containerEl.querySelectorAll(".setting-item")].filter((r) => r.querySelector(".setting-item-name")?.textContent === name)[nth];`;
const open = () => app.run(async (code) => {
  (0, eval)(code);
  window.app.setting.open();
  window.app.setting.openTabById("tray-safe");
  await new Promise((ok) => setTimeout(ok, 400));
  return [...window.app.setting.activeTab.containerEl.querySelectorAll(".setting-item-name")].filter((e) => e.isShown()).map((e) => e.textContent).filter(Boolean);
}, IN_PAGE);
const flip = (name) => app.run(async (name) => { window.row(name).querySelector(".checkbox-container").click(); await new Promise((ok) => setTimeout(ok, 400)); }, name);
const type = (name, text, nth = 0) => app.run(async (name, text, nth) => {
  const input = window.row(name, nth).querySelector("input");
  const { Event } = input.ownerDocument.defaultView;
  input.value = text;
  for (const e of ["input", "change", "blur"]) input.dispatchEvent(new Event(e, { bubbles: true }));
  await new Promise((ok) => setTimeout(ok, 400));
  return window.row(name, nth).querySelector(".setting-item-description").textContent;
}, name, text, nth);
const saved = () => JSON.parse(readFileSync(join(app.home, "vault/.obsidian/plugins/tray-safe/data.json"), "utf8"));
const press = (i) => app.main(({ slot }, i) => { i === 0 ? slot.toggle() : slot.note(); }, i);
const registered = (key) => app.main(({ electron }, key) => electron.globalShortcut.isRegistered(key), key);
const notices = () => app.run(() => [document, window.app.setting.activeTab.containerEl.ownerDocument].flatMap((d) => [...d.querySelectorAll(".notice")]).map((e) => e.textContent)); // the settings are a window of their own

try {
  await step("every row is there, and a new user gets no hotkeys and no start with the computer", async () => {
    const names = await open();
    for (const name of [t.background[0], t.icon[0], t.startup[0], t.hotkeys, t.recover[0], t.autoCommit[0], termsTitle, t.source]) assert.ok(names.includes(name), `${name} in ${names.join()}`);
    assert.ok(!names.includes(t.commitNow[0]));
    assert.deepEqual(await app.main(({ seen, slot }) => [seen.login, slot.hotkeys]), [[], []]);
    return `${names.length} rows`;
  });
  await step("the switches do what they say", async () => {
    await flip(t.autoCommit[0]);
    assert.ok((await open()).includes(t.commitNow[0]));
    await flip(t.startup[0]);
    assert.deepEqual(await app.main(({ seen }) => seen.login), [true]);
    await flip(t.icon[0]);
    assert.deepEqual(await app.main(({ slot }) => [slot.tray, slot.options.icon]), [null, false]);
    await app.main(({ slot }) => { slot.hide(); });
    await sleep(600);
    assert.deepEqual(await app.main(({ win, seen }) => [win.isMinimized(), seen.taskbar[win.id]]), [true, true]);
    await app.main(({ slot }) => { slot.show(); });
    await flip(t.icon[0]);
    assert.equal(await app.main(({ slot }) => slot.tray !== null), true);
    const s = saved();
    assert.deepEqual([s.autoCommit, s.launchOnStartup, s.createTrayIcon], [true, true, true]);
  });
  await step("hotkeys: a good one works, a single letter is refused, nonsense is reported", async () => {
    const key = `Ctrl+Alt+Shift+F${9 + n}`;
    await type(t.toggleHotkey[0], key);
    assert.equal(await registered(key), true);
    assert.equal(await type(t.toggleHotkey[0], "q"), t.hotkeyAlone);
    assert.equal(saved().toggleWindowHotkey, key);
    await type(t.toggleHotkey[0], "Ctrl+Nonsense");
    assert.equal(await registered(key), false);
    assert.ok((await notices()).includes(t.noHotkey("Ctrl+Nonsense")));
    await type(t.toggleHotkey[0], "");
  });
  await step("the terms open, and can be read to the end", async () => {
    await open();
    const page = await app.run(async (title) => {
      const row = window.row(title);
      row.querySelector("button").click();
      await new Promise((ok) => setTimeout(ok, 800));
      const modal = [...row.ownerDocument.querySelectorAll(".modal")].at(-1);
      const r = { title: modal.querySelector(".modal-title").textContent, items: modal.querySelectorAll("ol > li").length, link: modal.querySelectorAll("a[href*='issues']").length };
      modal.querySelector(".modal-close-button, .modal-header-button")?.click();
      return r;
    }, termsTitle);
    assert.deepEqual(page, { title: termsTitle, items: 9, link: 1 });
  });
  await step("quick note: in folders that do not exist yet, and the same one the second time", async () => {
    await app.run(async () => { const p = window.app.plugins.plugins["tray-safe"]; p.settings.quickNoteFolder = "in/box"; p.settings.quickNoteDateFormat = "YYYY/[a:b] DD"; await p.saveData(p.settings); });
    await app.main(({ slot }) => { slot.hide(); });
    const list = () => app.run(() => window.app.vault.getMarkdownFiles().map((f) => f.path));
    await press(1);
    const [path] = await until("the note", async () => { const l = await list(); return l.length > 0 && l; });
    assert.match(path, /^in\/box\/20\d\d\/a-b \d\d\.md$/);
    await press(1);
    await sleep(700);
    assert.equal((await list()).length, 1);
    assert.equal(await app.run(() => window.app.workspace.getActiveFile()?.path), path);
    return path;
  });
  await step("switching the plugin off ends the start with the computer", async () => {
    await app.run(() => window.app.plugins.disablePluginAndSave("tray-safe"));
    assert.deepEqual(await app.main(({ seen }) => seen.login.at(-1)), false);
    await app.run(() => window.app.plugins.enablePluginAndSave("tray-safe"));
    assert.deepEqual(await app.main(({ seen }) => seen.login.at(-1)), true);
    // The settings were open all along, and have to be hidden with the rest.
    assert.equal(await app.main(({ slot, electron }) => slot.others.size - electron.BrowserWindow.getAllWindows().length), -1);
  });
  if (language === "en") await step("start hidden", async () => {
    await quit(app);
    const file = join(app.home, "vault/.obsidian/plugins/tray-safe/data.json");
    writeFileSync(file, JSON.stringify({ ...saved(), launchOnStartup: false, hideOnLaunch: true }));
    app = await launch(`settings-${language}`, 9381 + n, root, { language });
    await until("hidden", () => app.main(({ win }) => win.isMinimized()));
  });
  // For a look at it by eye.
  await app.main(({ slot }) => { slot.show(); });
  await open();
  const shot = await app.main(({ slot, win }) => [win, ...slot.others].length);
  const images = await app.run(async (dir) => {
    const { remote } = window.electron;
    const out = [];
    for (const w of remote.BrowserWindow.getAllWindows()) {
      const file = `${dir}/${w.id}.png`;
      remote.require("fs").writeFileSync(file, (await w.webContents.capturePage()).toPNG());
      out.push(file);
    }
    return out;
  }, app.home.replaceAll("\\", "/"));
  console.log(`    pictures of ${shot} windows: ${images.join(" ")}`);
} finally {
  await quit(app);
}
