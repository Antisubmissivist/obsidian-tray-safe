// Runs in Obsidian's main process, loaded with `remote.require`. Windows, tray icon and global hotkeys are kept here
// because the process that draws the window can crash, and everything it had set up would stop answering with it.
import { app, BrowserWindow, globalShortcut, Menu, nativeImage, Tray } from "electron";
import { appendFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
// There is no window in this process whose timers could be used.
import { clearTimeout as cancel, setTimeout as later } from "node:timers";

/** What the plugin wants for its window. Labels come along, since only the plugin knows the language. */
export interface Options {
  icon: boolean;
  background: boolean;
  hideTaskbarIcon: boolean;
  repaint: boolean;
  recover: boolean;
  log: boolean;
  toggleHotkey: string;
  noteHotkey: string;
  tooltip: string;
  labels: { toggle: string; note: string; quit: string };
}
/** What could not be had. */
export interface Missing { icon: boolean; hotkeys: string[] }
/** What the host tells the plugin, on this channel. */
export const CHANNEL = "tray-safe";
export type Told = "hidden" | "note" | "quit";

export const version = VERSION;
/** The next `remote.require` reads the file again. Called after an update. */
export function forget(): void {
  delete require.cache[__filename];
}

const LARGEST_LOG = 512 * 1024;
const MOST_RELOADS = 3;
const RELOADS_WITHIN = 10 * 60_000;
/** How long a busy plugin may take to answer "quit" before Obsidian is closed without it. */
const PATIENCE = 10_000;

/** Kept on `app`, so that an updated version of this file finds the windows of the one before. */
interface Shared { slots: Map<number, Slot>; reloads: number[] }
const keeper = app as typeof app & { traySafe?: Shared };
const shared: Shared = (keeper.traySafe ??= { slots: new Map(), reloads: [] });

/** Each event brings things of its own. Written as a method, so that the listeners can name them. */
type Listener = { run(...args: unknown[]): void }["run"];

class Slot {
  readonly version = version;
  private options: Options | null = null;
  private tray: Tray | null = null;
  private hotkeys: string[] = [];
  private readonly win: BrowserWindow;
  /** Popouts and the settings window. */
  private readonly others = new Set<BrowserWindow>();
  private readonly maximized = new WeakSet<BrowserWindow>();
  private readonly undo: (() => void)[] = [];
  private leftAt = 0;
  private quitAsked = 0;
  private waiting: NodeJS.Timeout | undefined;
  /** The window is really going away, not into the tray. */
  closing = false;

  constructor(win: BrowserWindow) {
    this.win = win;
    const { webContents } = win;
    const on = (target: NodeJS.EventEmitter, event: string, work: Listener) => {
      target.on(event, work);
      this.undo.push(() => target.removeListener(event, work));
    };
    const watch = (w: BrowserWindow) => {
      on(w, "blur", () => (this.leftAt = Date.now()));
      // Obsidian itself brings the window back when it is started a second time.
      on(w, "restore", () => this.showInTaskbar(w));
      on(w, "show", () => this.showInTaskbar(w));
    };
    watch(win);
    on(win, "close", (event: Electron.Event) => this.onClose(event));
    on(win, "closed", () => dispose(win.id, this));
    const adopt = (other: BrowserWindow) => {
      this.others.add(other);
      watch(other);
      on(other, "closed", () => this.others.delete(other));
    };
    on(webContents, "did-create-window", adopt);
    // Those that were open before, such as the settings in which the plugin was just switched on.
    for (const w of BrowserWindow.getAllWindows()) {
      if (w !== win && w.webContents.opener?.top?.frameTreeNodeId === webContents.mainFrame.frameTreeNodeId) adopt(w);
    }
    on(webContents, "render-process-gone", (_: unknown, details: Electron.RenderProcessGoneDetails) => this.onCrash(details));
    on(webContents, "unresponsive", () => this.log("window does not answer"));
    on(webContents, "responsive", () => this.log("window answers again"));
    on(app, "child-process-gone", (_: unknown, { type, reason, exitCode }: Electron.Details) => this.log(`helper process gone: ${type} ${reason} ${exitCode}`));
    // Quit in a menu, a restart after an update, or the system shutting down.
    on(app, "before-quit", () => {
      this.quitAsked = Date.now();
      this.log("quit requested");
    });
  }

  apply(options: Options): Missing {
    this.options = options;
    let icon = true;
    if (!options.icon) this.removeTray();
    else {
      try {
        this.showTray(options);
      } catch (e) {
        icon = false;
        this.log(`no tray icon: ${String(e)}`);
      }
    }
    for (const w of this.windows()) if (!w.isMinimized()) this.showInTaskbar(w);

    this.releaseHotkeys();
    const wanted: [string, () => void][] = [[options.toggleHotkey, () => this.toggle()], [options.noteHotkey, () => this.note()]];
    const hotkeys = wanted.filter(([hotkey, work]) => hotkey !== "" && !this.bind(hotkey, work)).map(([hotkey]) => hotkey);
    return { icon: !icon, hotkeys };
  }

  hide(): void {
    for (const w of this.windows()) {
      if (w.isMaximized()) this.maximized.add(w);
      // Without an icon the taskbar is the only way back.
      if (this.tray) w.setSkipTaskbar(true);
      // Never hide(): on some computers the window comes back black, because its drawing surface was thrown away.
      w.minimize();
    }
    this.tell("hidden");
  }

  show(): void {
    if (this.win.webContents.isCrashed()) this.win.webContents.reload();
    for (const w of this.windows()) {
      this.showInTaskbar(w);
      if (!w.isVisible()) w.show();
      if (w.isMinimized()) w.restore();
      if (this.maximized.delete(w) && !w.isMaximized()) w.maximize();
      // Windows ignores focus() from a program in the background, so the window is raised first.
      w.moveTop();
      const pinned = w.isAlwaysOnTop();
      w.setAlwaysOnTop(true);
      w.setAlwaysOnTop(pinned);
      w.focus();
      if (this.options?.repaint) w.webContents.invalidate();
    }
  }

  /** The plugin is there and saves what it has to, however long it takes. */
  answered(): void {
    cancel(this.waiting);
  }

  dispose(): void {
    cancel(this.waiting);
    for (const undo of this.undo) undo();
    this.releaseHotkeys();
    this.removeTray();
    for (const w of this.windows()) w.setSkipTaskbar(false);
  }

  log(what: string): void {
    if (!this.options?.log) return;
    const file = logFile();
    try {
      if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > LARGEST_LOG) renameSync(file, `${file}.old`);
      appendFileSync(file, `${new Date().toISOString()}  ${what}\n`);
    } catch (e) {
      console.error("Tray Safe: could not write the log", e);
    }
  }

  private windows(): BrowserWindow[] {
    return [this.win, ...this.others].filter((w) => !w.isDestroyed());
  }

  private showInTaskbar(w: BrowserWindow): void {
    w.setSkipTaskbar(this.tray !== null && this.options?.hideTaskbarIcon === true);
  }

  private get quitting(): boolean {
    // Something else may have stopped the quit. Then closing means the tray again.
    return Date.now() - this.quitAsked < 30_000;
  }

  private onClose(event: Electron.Event): void {
    if (this.quitting || !this.options?.background) {
      this.closing = true;
      return;
    }
    event.preventDefault();
    // Obsidian's own handler ran before and noted that the window is closing. It is not.
    (this.win as BrowserWindow & { closing?: boolean }).closing = false;
    this.log("closed into the background");
    this.hide();
  }

  private onCrash({ reason, exitCode }: Electron.RenderProcessGoneDetails): void {
    this.log(`window crashed: ${reason} ${exitCode}`);
    if (!this.options?.recover || this.quitting || reason === "clean-exit") return;
    const now = Date.now();
    shared.reloads = shared.reloads.filter((at) => now - at < RELOADS_WITHIN);
    if (shared.reloads.length >= MOST_RELOADS) {
      this.log("not reloaded: too many crashes in a row");
      return;
    }
    shared.reloads.push(now);
    // They were drawn by the same process. Obsidian opens them again.
    for (const other of this.others) other.destroy();
    this.log("reloading the window");
    this.win.webContents.reload();
  }

  private toggle(): void {
    // A click on the tray icon takes the focus away before it arrives here.
    const inUse = this.windows().some((w) => w.isVisible() && !w.isMinimized() && w.isFocused())
      || (Date.now() - this.leftAt < 300 && !this.win.isMinimized());
    if (inUse) this.hide();
    else this.show();
  }

  private note(): void {
    this.show();
    this.tell("note");
  }

  private quit(): void {
    if (this.win.webContents.isCrashed()) {
      forceQuit();
      return;
    }
    cancel(this.waiting);
    this.waiting = later(() => {
      this.log("no answer to quit, closing without it");
      forceQuit();
    }, PATIENCE);
    this.tell("quit");
  }

  private tell(what: Told): void {
    if (!this.win.webContents.isCrashed()) this.win.webContents.send(CHANNEL, what);
  }

  private showTray({ tooltip, labels }: Options): void {
    this.tray ??= new Tray(trayImage());
    this.tray.removeAllListeners("click");
    this.tray.on("click", () => this.toggle());
    this.tray.setToolTip(tooltip);
    this.tray.setContextMenu(Menu.buildFromTemplate([
      { label: labels.toggle, click: () => this.toggle() },
      { label: labels.note, click: () => this.note() },
      { type: "separator" },
      { label: labels.quit, click: () => this.quit() },
    ]));
  }

  private removeTray(): void {
    this.tray?.destroy();
    this.tray = null;
  }

  private bind(hotkey: string, work: () => void): boolean {
    try {
      // Only what Obsidian itself holds shows up here, such as another vault's.
      if (globalShortcut.isRegistered(hotkey)) globalShortcut.unregister(hotkey);
      if (!globalShortcut.register(hotkey, work)) return false;
    } catch {
      return false; // not the name of a key
    }
    this.hotkeys.push(hotkey);
    return true;
  }

  private releaseHotkeys(): void {
    for (const hotkey of this.hotkeys) globalShortcut.unregister(hotkey);
    this.hotkeys = [];
  }
}

/** The icon of the installed Obsidian. */
function trayImage(): Electron.NativeImage {
  const full = nativeImage.createFromPath(join(process.resourcesPath, "obsidian.asar", "icon.png"));
  if (full.isEmpty()) throw new Error("Obsidian's icon was not found");
  const image = full.resize({ width: 16, height: 16, quality: "best" });
  // Windows asks for 24 pixels at 150% and for 32 at 200%.
  for (const scaleFactor of [1.5, 2]) {
    const size = 16 * scaleFactor;
    image.addRepresentation({ scaleFactor, width: size, height: size, buffer: full.resize({ width: size, height: size, quality: "best" }).toPNG() });
  }
  return image;
}

function forceQuit(): void {
  app.quit();
  later(() => app.exit(0), 5000);
}

export const logFile = (): string => join(app.getPath("userData"), "tray-safe-main.log");

// -------------------------------------------------------------- what the plugin calls

/** Takes over a window, or changes what was wanted before. */
export function mount(id: number, options: Options): Missing {
  let slot = shared.slots.get(id);
  if (slot && slot.version !== version) {
    dispose(id);
    slot = undefined;
  }
  if (!slot) {
    const win = BrowserWindow.fromId(id);
    if (!win) throw new Error("The window is gone");
    slot = new Slot(win);
    shared.slots.set(id, slot);
  }
  return slot.apply(options);
}

export function dispose(id: number, only?: Slot): void {
  const slot = shared.slots.get(id);
  if (!slot || (only && only !== slot)) return;
  shared.slots.delete(id);
  slot.dispose();
}

export const hide = (id: number): void => shared.slots.get(id)?.hide();
export const show = (id: number): void => shared.slots.get(id)?.show();
export const answered = (id: number): void => shared.slots.get(id)?.answered();
export const isClosing = (id: number): boolean => shared.slots.get(id)?.closing ?? false;
/** Obsidian was started just now, as opposed to the plugin being switched on or the window being reloaded. */
export const justStarted = (): boolean => process.uptime() < 60 && shared.reloads.length === 0;
