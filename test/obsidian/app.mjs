// Starts isolated Obsidian windows on throw-away folders and drives them. Never touches the real one.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const EXE = "C:/Program Files/Obsidian/Obsidian.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the main process: `app.main(fn)` calls fn({ win, slot, electron, seen }) there. Starting with the computer is only noted, never done. */
const PROBE = `
const electron = require("electron");
const { app, BrowserWindow } = electron;
const seen = (app.seen ??= { login: [], taskbar: {} });
if (!app.probed) {
  app.probed = true;
  app.setLoginItemSettings = (s) => { seen.login.push(s.openAtLogin); };
  const original = BrowserWindow.prototype.setSkipTaskbar;
  BrowserWindow.prototype.setSkipTaskbar = function (v) { seen.taskbar[this.id] = !v; return original.call(this, v); };
}
exports.run = (id, fn, args) => {
  const r = (0, eval)("(" + fn + ")")({ win: BrowserWindow.fromId(id), slot: app.traySafe?.slots.get(id), electron, seen }, ...JSON.parse(args));
  return r === undefined ? undefined : JSON.stringify(r);
};
`;

/** Connects to a window that is already running, or returns null. */
export async function attach(port) {
  const targets = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch(() => []);
  const page = targets.find((t) => t.type === "page" && t.url.startsWith("app://obsidian.md/index.html"));
  if (!page) return null;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const opened = await new Promise((done) => {
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
    setTimeout(done, 5000, false);
  });
  if (!opened) return null;
  let id = 0;
  const waiting = new Map();
  /** What to do when the window tells something by itself: name of the event, function. */
  const on = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    on.get(m.method)?.(m.params);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  ws.onclose = () => {
    for (const answer of waiting.values()) answer({ error: { message: "Obsidian was closed" } });
    waiting.clear();
  };
  const send = (method, params = {}, limit = 200_000) => new Promise((ok, no) => {
    const n = ++id;
    const timer = setTimeout(() => no(new Error(`${method} took too long`)), limit);
    waiting.set(n, (m) => { clearTimeout(timer); m.error ? no(new Error(m.error.message)) : ok(m.result); });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  /** Runs a function inside Obsidian and returns its result. */
  const run = async (fn, ...args) => {
    const r = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, on, close: () => ws.close(), port };
}

export async function launch(name, port, root, { language = "en", settings } = {}) {
  const home = resolve(root, name);
  const vault = join(home, "vault");
  if (!home.includes("scratchpad") || !home.toLowerCase().includes("temp")) throw new Error("only in the temporary folder");
  const plugin = join(vault, ".obsidian/plugins/tray-safe");
  mkdirSync(plugin, { recursive: true });
  cpSync("dist", plugin, { recursive: true });
  if (settings) writeFileSync(join(plugin, "data.json"), JSON.stringify(settings));
  mkdirSync(join(home, "data"), { recursive: true });
  writeFileSync(join(home, "probe.cjs"), PROBE);
  const config = join(home, "data/obsidian.json");
  if (!existsSync(config)) writeFileSync(config, JSON.stringify({ vaults: { [name.padEnd(16, "0")]: { path: vault, ts: 1, open: true } }, updateDisabled: true }));
  const child = spawn(EXE, [`--user-data-dir=${join(home, "data")}`, `--remote-debugging-port=${port}`], {
    env: { ...process.env, APPDATA: home }, detached: true, stdio: "ignore",
  });
  child.unref();
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    const app = await attach(port);
    if (!app) continue;
    if (await app.run(() => Boolean(window.app?.workspace?.layoutReady)).catch(() => false)) {
      if (await app.run(() => window.localStorage.getItem("language")) !== language) {
        await app.run((language) => {
          window.localStorage.setItem("language", language);
          setTimeout(() => window.location.reload(), 50);
        }, language);
        app.close();
        await sleep(1000);
        continue;
      }
      const path = await app.run(() => window.app.vault.adapter.getBasePath());
      if (resolve(path) !== vault) throw new Error(`wrong vault: ${path}`);
      await app.run(async () => {
        const p = window.app.plugins;
        if (!p.isEnabled()) await p.setEnable(true);
        await p.loadManifests();
        if (!p.plugins["tray-safe"]) await p.enablePluginAndSave("tray-safe");
        document.querySelectorAll(".modal-close-button").forEach((b) => b.click());
      });
      app.child = child;
      app.home = home;
      app.main = (fn, ...args) => app.run((file, fn, args) => window.electron.remote.require(file).run(window.electron.remote.getCurrentWindow().id, fn, JSON.stringify(args)), join(home, "probe.cjs"), String(fn), args).then((r) => (r === undefined ? undefined : JSON.parse(r)));
      await app.main(() => null);
      return app;
    }
    app.close();
  }
  throw new Error("Obsidian did not start");
}

/** A normal exit from the main process, so that no dead icon stays in the task bar. */
export async function quit(app) {
  await app.run(() => { setTimeout(() => window.electron.remote.app.exit(0), 100); }).catch(() => {});
  app.close();
  const { child } = app;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    if (child ? child.exitCode !== null || child.signalCode !== null
      : !(await fetch(`http://127.0.0.1:${app.port}/json`, { signal: AbortSignal.timeout(1000) }).then(() => true).catch(() => false))) return;
  }
  // Ten seconds are over: end this one process, which this script started itself.
  if (!child) throw new Error("Obsidian did not exit");
  console.log("    (a test window did not exit by itself and was ended)");
  child.kill();
  await sleep(1000);
}

/** Waits until `look` gives something true. */
export async function until(what, look, seconds = 10) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(100)) {
    const r = await look();
    if (r) return r;
  }
  throw new Error(`waited in vain: ${what}`);
}
/** The process ends by itself. */
export async function gone(app, seconds = 15) {
  await until("Obsidian exits", () => app.child.exitCode !== null || app.child.signalCode !== null, seconds);
  app.close();
}
/** A real mouse click, which Obsidian cannot tell from a person's. */
export async function click(app, selector) {
  // A window that is covered by others gets no mouse clicks.
  await app.main(({ win }) => { win.setAlwaysOnTop(true); win.focus(); });
  await until("the window is in front", () => app.run(() => document.visibilityState === "visible"));
  const at = await app.run((selector) => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  if (!at) throw new Error(`not there: ${selector}`);
  for (const type of ["mousePressed", "mouseReleased"]) await app.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
  await app.main(({ win }) => { win.setAlwaysOnTop(false); }).catch(() => {}); // it may be gone by now
}
export function steps() {
  const begun = performance.now();
  return async (name, work) => {
    const note = await work();
    console.log(`OK  ${name}${note ? `: ${note}` : ""} (${((performance.now() - begun) / 1000).toFixed(0)}s)`);
  };
}
export { sleep };
