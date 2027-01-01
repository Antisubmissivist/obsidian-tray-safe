"use strict";

const { Plugin, PluginSettingTab, Setting, Notice, normalizePath, moment } = require("obsidian");

// Obsidian ships @electron/remote and shims it onto `electron.remote`.
// Probe both, never assume — Electron 43 removed the built-in remote module.
const getRemote = () => {
  try {
    const e = require("electron");
    if (e && e.remote && e.remote.getCurrentWindow) return e.remote;
  } catch (_) {}
  try {
    const r = require("@electron/remote");
    if (r && r.getCurrentWindow) return r;
  } catch (_) {}
  return null;
};

// Official Obsidian mark, extracted from resources/obsidian.asar:/icon.png and
// downscaled to 16px (1x) + 32px (2x) so the Windows tray stays crisp at 125-200% DPI.
const ICON_16 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAADIklEQVR42n1TS2hcVRj+/nPOPfee+5hXxtJWEWKrpZZWbFyoCxPERRA3Fm4FK9hCiUKhIHTj6s6lEFdu1ESMIEqr0BlENwFRbOODVNGF2jrSuqig0ZrnTGcymenMPb8LaYwu/Fbf5nstPuA/YGbihAUAvP9y86WPXu13pk7+cQwALiSs8H9gMN3is9OtqU9mMp6datnXJprtEyM/HwSAOK7KrRramlypgEZ2wvP1+pkwCA41mjcymzGuzAvZavauOYEz8uJ7hbUEiUiRWgAQm1YVUJqSDf32mfK24FCnf6NvIiFbayzb7fagWIqGJXXPJjFrJJVNmbiVTinZ6hureeXisV7Ws9oIpTRh9fcBXCNVJpqDQqH0+FDhz0fSlGw1ZgkAassU3rvH39nt2ADIhHEFNlqMfo/hBQTpgLTLNhOiBAA/Ls7RZoNKZU4ATN9/vrYrCIz0cyJzPIJ0AOUQtCFoj9gLlXA8sYOZaWxs7J8J9foSA8Szb//y7Iev/wbHJXZcgvYIbkBQmqANkXItlMvjRMRLdTAAUAIWKcgeP/D1PcJRlxvLG+rRp3bgyeeHqd20uPJVD6vX+1DaggSsEgbdzsbokbT0ZbXKUmF0TuAzWCuzk54TOtFQd3D54oq664DByuI6ln+9CbIGd+4qw7KFsBA3+3jrzaTxYBxjjQDgufvmb4crfpKaQiILQNDyynU0VltwXAmtFYb3bMfo+L0syeX15qDXaQ/uPjpZXhAAMBAwSgvf+Iq8ULEfKnhGIV/yURzKI1eIsHCtgYvnr9ooDASkPXV0sryQJBeUjOOqPPvp+MpDu49diqIoDgINUszNZpukUDDGheu5CCM/G2xoud5tfXF88o4T9fo+OT39hBW12uEsjqvylfMPfyB19nR5W0mEoS/YAn7gwTNeZnxjA99HlA9w9Yel00TEMWIA+Pt1tdrhbGLiW6dybv+5XEk+02p1F6WQXd/4KOSGZKlQFoViUWqP2tt3h98AQFzDv78wM/NAP46r8kjltne/m7+0L+fnDgqHRknaF5QrPi7mSx3PM7X0nfsbScKCQAwAfwEkMjiOMhwG1wAAAABJRU5ErkJggg==";
const ICON_32 =
  "data:image/png;base64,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";

const DEFAULTS = {
  runInBackground: true,
  launchOnStartup: true,
  hideOnLaunch: false,
  hideTaskbarIcon: false,
  createTrayIcon: true,
  trayIconTooltip: "{{vault}} | Obsidian",
  toggleWindowHotkey: "CmdOrCtrl+Shift+Tab",
  quickNoteHotkey: "CmdOrCtrl+Shift+Q",
  quickNoteFolder: "",
  quickNoteDateFormat: "YYYY-MM-DD",
  forceRepaint: true,
  autoCommit: false,
  commitOnHide: false,
  minCommitIntervalMin: 5,
  diagnosticLog: true,
  autoRecover: true,
};

// Runs in the MAIN process: written to disk by createTray() and loaded with
// remote.require(). It must stay self-contained (no closures over this file).
//
// The tray has to live there. A Tray created from the renderer keeps its icon
// when the renderer crashes, but its click handlers die with the renderer: the
// result is an icon that ignores every click, plus a fresh one per reload.
function mainTrayModule(module, require) {
  const { app, Tray, Menu, BrowserWindow, nativeImage } = require("electron");
  const fs = require("fs");
  const path = require("path");
  const logFile = path.join(app.getPath("userData"), "tray-safe-main.log");
  const write = (m) => {
    try { fs.appendFileSync(logFile, new Date().toISOString() + "  [tray] " + m + "\n"); } catch (_) {}
  };

  // One slot per window, shared between versions of this module.
  const slots = app.__traySafeTrays || (app.__traySafeTrays = new Map());

  // Used only when the renderer is dead or hung and cannot do it itself.
  const forceShow = (win) => {
    if (win.webContents.isCrashed()) {
      write("renderer is dead, reloading it");
      win.webContents.reload();
    }
    win.setSkipTaskbar(false);
    win.show();
    if (win.isMinimized()) win.restore();
    win.moveTop();
    win.focus();
  };
  const forceQuit = () => {
    app.quit();
    setTimeout(() => app.exit(0), 5000);
  };

  // Let the plugin do the work while its renderer answers, otherwise fall back.
  const ask = (win, pluginId, method, timeout, fallback) => {
    if (win.isDestroyed()) return fallback(win);
    let settled = false;
    const giveUp = (why) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      write(method + ": " + why + ", handled by main process");
      fallback(win);
    };
    const timer = setTimeout(() => giveUp("renderer not answering"), timeout);
    if (win.webContents.isCrashed()) return giveUp("renderer crashed");
    const plugin = "window.app?.plugins?.plugins?.[" + JSON.stringify(pluginId) + "]";
    win.webContents.executeJavaScript("!!" + plugin).then((ready) => {
      if (settled) return;
      if (!ready) return giveUp("plugin not loaded");
      settled = true;
      clearTimeout(timer);
      return win.webContents.executeJavaScript("void " + plugin + "." + method + "()");
    }).catch((e) => {
      write(method + " failed: " + (e && e.message));
      giveUp("renderer error");
    });
  };

  const unmount = (winId) => {
    const slot = slots.get(winId);
    if (!slot) return;
    slots.delete(winId);
    if (!slot.win.isDestroyed()) slot.win.removeListener("closed", slot.onClosed);
    if (!slot.tray.isDestroyed()) slot.tray.destroy();
  };

  const mount = (winId, opts) => {
    unmount(winId);
    const win = BrowserWindow.fromId(winId);
    const image = nativeImage.createFromDataURL(opts.icon16);
    // 2x representation: Windows asks for 24px at 150% DPI and 32px at 200%.
    try { image.addRepresentation({ scaleFactor: 2, dataURL: opts.icon32 }); } catch (_) {}
    const tray = new Tray(image);
    const toggle = () => ask(win, opts.pluginId, "toggle", 1500, forceShow);
    tray.setToolTip(opts.tooltip);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Show / hide", click: toggle },
        { label: "Quick note", click: () => ask(win, opts.pluginId, "quickNote", 1500, forceShow) },
        { type: "separator" },
        // Longer grace period: a busy renderer may still have notes to flush.
        { label: "Quit Obsidian", click: () => ask(win, opts.pluginId, "quit", 10000, forceQuit) },
      ])
    );
    tray.on("click", toggle);
    const onClosed = () => unmount(winId);
    win.once("closed", onClosed);
    slots.set(winId, { tray, win, onClosed });
    write("mounted for window " + winId + " (icons: " + slots.size + ")");
  };

  const alive = (winId) => {
    const slot = slots.get(winId);
    return !!slot && !slot.tray.isDestroyed();
  };

  module.exports = { mount, unmount, alive };
}

module.exports = class TraySafePlugin extends Plugin {
  async onload() {
    this.remote = getRemote();
    if (!this.remote) {
      new Notice("Tray Safe: Electron remote unavailable — plugin disabled.", 10000);
      console.error("[tray-safe] no remote module; aborting load");
      return;
    }

    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.windows = new Set();
    this.maximized = new Set();
    this.shortcuts = [];
    this.trayHost = null;
    this.quitting = false;

    this.win = this.remote.getCurrentWindow();
    this.trackWindow(this.win);
    this.onDidCreateWindow = (w) => this.trackWindow(w);
    this.win.webContents.on("did-create-window", this.onDidCreateWindow);

    if (this.settings.createTrayIcon) this.createTray();
    if (this.settings.runInBackground) this.interceptClose();
    // Without run-in-background, closing the window is how Obsidian quits, and
    // that path never goes through quit(). quit() has already committed.
    this.registerDomEvent(window, "beforeunload", () => {
      if (this.quitting || this.settings.runInBackground) return;
      this.gitCommit({ reason: "quit", sync: true });
    });
    this.registerHotkeys();
    this.applyLoginItem();
    this.applyTaskbarPreference();

    if (this.settings.runInBackground && this.settings.hideOnLaunch) {
      // defer: hiding during layout-ready races Obsidian's own window setup
      setTimeout(() => this.hideAll(), 1500);
    }

    this.addCommand({
      id: "hide-to-tray",
      name: "Hide window to tray",
      callback: () => this.hideAll(),
    });
    this.addCommand({
      id: "quick-note",
      name: "Create quick note",
      callback: () => this.quickNote(),
    });

    this.addSettingTab(new TraySafeSettingTab(this.app, this));
    this.startWatchdog();
    this.watchQuit();
    this.installMainSentinel();
    this.startRendererWatcher();
    this.log("loaded (remote OK, tray=" + this.trayAlive() + ")");
  }

  onunload() {
    this.log("unloading");
    this.stopWatchdog();
    this.unwatchQuit();
    this.unregisterHotkeys();
    this.allowClose();
    this.destroyTray();
    // never leave the user with an invisible window
    for (const win of this.liveWindows()) {
      try {
        win.setSkipTaskbar(false);
        if (win.isMinimized()) win.restore();
      } catch (_) {}
    }
    if (this.win && this.onDidCreateWindow) {
      try { this.win.webContents.off("did-create-window", this.onDidCreateWindow); } catch (_) {}
    }
  }

  // ---------- window tracking ----------

  trackWindow(win) {
    if (!win || this.windows.has(win)) return;
    this.windows.add(win);
    try {
      if (win.isMaximized()) this.maximized.add(win);
      win.on("maximize", () => this.maximized.add(win));
      win.on("unmaximize", () => this.maximized.delete(win));
      win.on("closed", () => {
        this.windows.delete(win);
        this.maximized.delete(win);
        this.log("window closed (remaining: " + (this.liveWindows().length) + ")");
      });
    } catch (e) {
      console.error("[tray-safe] trackWindow failed", e);
    }
  }

  liveWindows() {
    return [...(this.windows || [])].filter((w) => {
      try { return !w.isDestroyed(); } catch (_) { return false; }
    });
  }

  // ---------- the whole point: minimise, never hide ----------

  hideAll() {
    for (const win of this.liveWindows()) {
      try {
        if (win.isMaximized()) this.maximized.add(win);
        if (win.isFocused()) win.blur();
        win.setSkipTaskbar(true);
        win.minimize();
      } catch (e) {
        console.error("[tray-safe] hide failed", e);
      }
    }
    if (this.settings.commitOnHide) this.gitCommit({ reason: "hide", sync: false });
  }

  // ---------- auto commit: one work session = one commit ----------

  vaultPath() {
    const a = this.app.vault.adapter;
    try {
      if (typeof a.getBasePath === "function") return a.getBasePath();
      if (a.basePath) return a.basePath;
    } catch (_) {}
    return null;
  }

  // Returns: null = not applicable, 0 = nothing to commit, n = files committed,
  // -1 = failed (and the user was told). Never fails silently.
  gitCommit({ reason, sync }) {
    if (!this.settings.autoCommit) return null;
    const base = this.vaultPath();
    if (!base) return null;

    const now = Date.now();
    const gap = (this.settings.minCommitIntervalMin || 0) * 60000;
    if (!sync && this.lastCommit && now - this.lastCommit < gap) return null;

    const cp = require("child_process");
    const opts = { cwd: base, encoding: "utf8", timeout: 30000, windowsHide: true };
    const gitSync = (args) => cp.execFileSync("git", args, opts);

    try {
      gitSync(["rev-parse", "--is-inside-work-tree"]);
    } catch (_) {
      return null; // not a git repo - stay quiet, not every vault is one
    }

    let status;
    try {
      status = gitSync(["status", "--porcelain"]).trim();
    } catch (e) {
      console.error("[tray-safe] git status failed", e);
      new Notice("Tray Safe: git status 失败,自动提交已跳过(见控制台)", 8000);
      return -1;
    }
    if (!status) return 0;

    const lines = status.split(/\r?\n/).filter(Boolean);
    const names = lines.slice(0, 3).map((l) => l.slice(3).replace(/^"|"$/g, "").split("/").pop());
    const more = lines.length > 3 ? " +" + (lines.length - 3) : "";
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    const msg = `auto(${reason}) ${stamp} · ${lines.length} changes: ${names.join(", ")}${more}`;

    const finish = (err) => {
      if (err) {
        console.error("[tray-safe] auto-commit failed", err);
        new Notice("Tray Safe: 自动 commit 失败,改动未入库(见控制台)", 10000);
        return -1;
      }
      this.lastCommit = Date.now();
      console.log(`[tray-safe] auto-commit: ${lines.length} changes (${reason})`);
      return lines.length;
    };

    if (sync) {
      try {
        gitSync(["add", "-A"]);
        gitSync(["commit", "-m", msg]);
        return finish(null);
      } catch (e) {
        return finish(e);
      }
    }
    // async path: don't block the window from minimising
    cp.execFile("git", ["add", "-A"], opts, (e1) => {
      if (e1) return finish(e1);
      cp.execFile("git", ["commit", "-m", msg], opts, (e2) => finish(e2));
    });
    return lines.length;
  }

  showAll() {
    for (const win of this.liveWindows()) {
      try {
        win.setSkipTaskbar(this.settings.hideTaskbarIcon);
        if (!win.isVisible()) win.show();
        if (win.isMinimized()) win.restore();
        if (this.maximized.has(win) && !win.isMaximized()) win.maximize();
        // focus() alone loses to the Windows foreground lock when the request
        // comes from a background process, so raise the window explicitly.
        try { win.moveTop(); } catch (_) {}
        try {
          win.setAlwaysOnTop(true);
          win.setAlwaysOnTop(false);
        } catch (_) {}
        win.focus();
        if (this.settings.forceRepaint) this.repaint(win);
      } catch (e) {
        console.error("[tray-safe] show failed", e);
      }
    }
  }

  isAnyVisible() {
    return this.liveWindows().some((w) => {
      try { return w.isVisible() && !w.isMinimized(); } catch (_) { return false; }
    });
  }

  isAnyFocused() {
    return this.liveWindows().some((w) => {
      try { return w.isFocused(); } catch (_) { return false; }
    });
  }

  // Hide only when the user is actually looking at the window. A visible but
  // backgrounded window must come to the front instead of disappearing.
  toggle() {
    const hide = this.isAnyVisible() && this.isAnyFocused();
    this.log("toggle by tray or hotkey -> " + (hide ? "hide" : "show"));
    if (hide) this.hideAll();
    else this.showAll();
  }

  // Belt-and-braces repaint nudge. Should be unnecessary with minimise/restore,
  // but costs ~1 frame and covers compositor stalls on hybrid-GPU laptops.
  repaint(win) {
    try {
      win.webContents.invalidate();
      return;
    } catch (_) {}
    try {
      const b = win.getBounds();
      win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height + 1 });
      setTimeout(() => { try { win.setBounds(b); } catch (_) {} }, 16);
    } catch (_) {}
  }

  // ---------- keep alive on window close ----------

  // Three layers, because the obvious one has a race.
  //
  // Obsidian's main process does, per window:
  //   win.on("close", e => { ...; setTimeout(() => {
  //     !e.defaultPrevented && !win.isDestroyed() && win.destroy() }, 3000) })
  // and app.on("window-all-closed", () => app.quit()).
  //
  // So cancelling the DOM beforeunload keeps the window on screen but does NOT
  // set defaultPrevented on the main-process event. Our win.on("close") handler
  // does set it — but it runs over @electron/remote, i.e. main -> renderer IPC,
  // then a sendSync back. If the renderer is busy for 3s (large vault indexing,
  // sync, a slow plugin) that round trip misses the deadline, the window is
  // destroyed, and Obsidian quits. That is the "it silently disappeared" bug.
  //
  // Layer 1 kills the problem at the source: intercept the titlebar close
  // button in the DOM so no close event is ever generated. Fully synchronous,
  // no IPC, cannot lose a race. Layers 2 and 3 still cover Alt+F4 and the
  // native frame.
  interceptClose() {
    if (this.onBeforeUnload) return;

    this.onBeforeUnload = (event) => {
      if (this.quitting) return;
      this.log("beforeunload intercepted -> hiding");
      this.hideAll();
      event.stopImmediatePropagation();
      event.returnValue = false;
    };
    this.onMainClose = (event) => {
      if (this.quitting) return;
      try { event.preventDefault(); } catch (_) {}
      this.log("main close intercepted");
      this.hideAll();
    };

    window.addEventListener("beforeunload", this.onBeforeUnload, true);
    this.interceptTitlebar();
    // Main window only: closing a popout must close it, not hide everything.
    try { this.win.on("close", this.onMainClose); } catch (_) {}
  }

  interceptTitlebar() {
    if (this.onTitlebarClick) return;
    this.onTitlebarClick = (ev) => {
      if (this.quitting || !this.settings.runInBackground) return;
      const btn = ev.target && ev.target.closest && ev.target.closest(".titlebar-button.mod-close");
      if (!btn) return;
      // Obsidian forwards clicks from its other windows (settings, popouts) to
      // this listener. Their X must close them, not hide the whole app.
      if (btn.ownerDocument !== document) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.log("titlebar close intercepted (no close event emitted)");
      this.hideAll();
    };
    // capture phase on window: runs before Obsidian's own handler
    window.addEventListener("click", this.onTitlebarClick, true);
    window.addEventListener("mousedown", this.onTitlebarClick, true);
  }

  allowClose() {
    if (this.onBeforeUnload) {
      window.removeEventListener("beforeunload", this.onBeforeUnload, true);
      this.onBeforeUnload = null;
    }
    if (this.onTitlebarClick) {
      window.removeEventListener("click", this.onTitlebarClick, true);
      window.removeEventListener("mousedown", this.onTitlebarClick, true);
      this.onTitlebarClick = null;
    }
    if (this.onMainClose) {
      try { this.win.removeListener("close", this.onMainClose); } catch (_) {}
      this.onMainClose = null;
    }
  }

  quit() {
    this.quitting = true;
    // synchronous on purpose: app.quit() must not race the commit
    this.gitCommit({ reason: "quit", sync: true });
    this.allowClose();
    this.destroyTray();
    this.unregisterHotkeys();
    try {
      this.remote.app.quit();
    } catch (_) {
      try { this.win.destroy(); } catch (_) {}
    }
  }

  // Records who pulled the trigger. If Obsidian dies unattended, the log says
  // whether a quit was requested at all or the window was force-destroyed.
  watchQuit() {
    try {
      const app = this.remote.app;
      this.onBeforeQuit = () => this.log("app before-quit (quitting=" + this.quitting + ")");
      this.onWillQuit = () => this.log("app will-quit");
      app.on("before-quit", this.onBeforeQuit);
      app.on("will-quit", this.onWillQuit);
    } catch (e) {
      console.error("[tray-safe] watchQuit failed", e);
    }
  }

  unwatchQuit() {
    try {
      const app = this.remote.app;
      if (this.onBeforeQuit) app.removeListener("before-quit", this.onBeforeQuit);
      if (this.onWillQuit) app.removeListener("will-quit", this.onWillQuit);
    } catch (_) {}
    this.onBeforeQuit = null;
    this.onWillQuit = null;
  }

  // ---------- tray ----------

  // require() in the main process caches by path, so the version is part of the
  // file name: an updated plugin gets its new code without restarting Obsidian.
  loadTrayHost() {
    if (this.trayHost) return this.trayHost;
    const file = require("path").join(
      this.remote.app.getPath("userData"),
      "tray-safe-tray-" + this.manifest.version + ".js"
    );
    require("fs").writeFileSync(file, "(" + mainTrayModule.toString() + ")(module, require);\n", "utf8");
    this.trayHost = this.remote.require(file);
    return this.trayHost;
  }

  createTray() {
    try {
      this.loadTrayHost().mount(this.win.id, {
        pluginId: this.manifest.id,
        tooltip: this.settings.trayIconTooltip.replace("{{vault}}", this.app.vault.getName()),
        icon16: ICON_16,
        icon32: ICON_32,
      });
      this.log("tray created");
    } catch (e) {
      console.error("[tray-safe] tray creation failed", e);
      this.log("tray creation FAILED: " + (e && e.message));
      new Notice("Tray Safe: could not create tray icon — see console.", 8000);
    }
  }

  destroyTray() {
    if (!this.trayHost) return;
    try { this.trayHost.unmount(this.win.id); } catch (_) {}
  }

  trayAlive() {
    if (!this.trayHost) return false;
    try { return this.trayHost.alive(this.win.id); } catch (_) { return false; }
  }

  // ---------- watchdog ----------

  // Explorer restarts, GPU driver resets and a collected remote proxy all kill
  // the icon without throwing. Poll instead of trusting that it is still there.
  startWatchdog() {
    this.stopWatchdog();
    this.watchdog = window.setInterval(() => {
      try {
        if (this.settings.createTrayIcon && !this.trayAlive()) {
          this.log("watchdog: tray gone, recreating");
          this.createTray();
        }
        // Global shortcuts survive less than you would hope; re-arm if dropped.
        const { globalShortcut } = this.remote;
        for (const accel of this.shortcuts || []) {
          if (!globalShortcut.isRegistered(accel)) {
            this.log("watchdog: hotkey lost, re-registering " + accel);
            this.unregisterHotkeys();
            this.registerHotkeys();
            break;
          }
        }
      } catch (e) {
        console.error("[tray-safe] watchdog failed", e);
      }
    }, 20000);
    this.registerInterval(this.watchdog);
  }

  stopWatchdog() {
    if (this.watchdog) {
      window.clearInterval(this.watchdog);
      this.watchdog = null;
    }
  }

  // ---------- crash sentinel ----------
  //
  // The UI lives in a separate renderer process. When that renderer dies the
  // browser process survives with a dead window: Windows sees no crash, the
  // plugin (which runs inside the renderer) dies with it and cannot log
  // anything, and the user is left staring at a frozen Obsidian.
  //
  // So the tripwire has to live in the MAIN process and write to disk from
  // there. Everything below runs main-process-side.

  mainLogPath() {
    const base = (process.env.APPDATA || "").replace(/\\/g, "/");
    return base + "/obsidian/tray-safe-main.log";
  }

  mainFs() {
    try {
      return this.remote.require("fs");
    } catch (_) {
      return null;
    }
  }

  mainWrite(msg) {
    try {
      const fs = this.mainFs();
      if (!fs) return false;
      fs.appendFileSync(this.mainLogPath(), new Date().toISOString() + "  [main] " + msg + "\n");
      return true;
    } catch (e) {
      return false;
    }
  }

  // A function assigned onto a remote object still executes in the renderer,
  // so it cannot outlive the crash it is meant to record. remote.require() is
  // different: it loads the module in the MAIN process, where its top-level
  // code runs and stays alive after the renderer is gone.
  installMainSentinel() {
    const dir = (process.env.APPDATA || "").replace(/\\/g, "/") + "/obsidian";
    const modulePath = dir + "/tray-safe-sentinel.js";
    const optsPath = dir + "/tray-safe-sentinel.json";
    const source = [
      "const fs = require('fs');",
      "const path = require('path');",
      "const electron = require('electron');",
      "const app = electron.app;",
      "const dir = path.dirname(process.argv[0] || '');",
      "const base = process.env.APPDATA || '';",
      "const logFile = path.join(base, 'obsidian', 'tray-safe-main.log');",
      "const opts = { autoRecover: true };",
      "try { Object.assign(opts, JSON.parse(fs.readFileSync(path.join(base, 'obsidian', 'tray-safe-sentinel.json'), 'utf8'))); } catch (e) {}",
      "const write = (m) => { try { fs.appendFileSync(logFile, new Date().toISOString() + '  [main] ' + m + '\\n'); } catch (e) {} };",
      "if (app.__traySafeSentinelLoaded) { write('sentinel module already loaded'); }",
      "else {",
      "  app.__traySafeSentinelLoaded = true;",
      "  let reloads = 0;",
      "  let windowStart = Date.now();",
      "  app.on('render-process-gone', (event, contents, details) => {",
      "    write('RENDER-PROCESS-GONE reason=' + details.reason + ' exitCode=' + details.exitCode);",
      "    if (!opts.autoRecover) return;",
      "    if (details.reason === 'clean-exit') return;",
      "    if (Date.now() - windowStart < 30000) return;",
      "    if (Date.now() - windowStart > 600000) reloads = 0;",
      "    if (reloads >= 3) { write('auto-reload skipped: too many'); return; }",
      "    reloads++;",
      "    windowStart = Date.now();",
      "    write('auto-reloading renderer, reason=' + details.reason + ' attempt=' + reloads);",
      "    try { contents.reload(); } catch (e) { write('auto-reload failed: ' + e.message); }",
      "  });",
      "  app.on('child-process-gone', (event, details) => {",
      "    write('CHILD-PROCESS-GONE type=' + details.type + ' reason=' + details.reason + ' exitCode=' + details.exitCode);",
      "  });",
      "  app.on('web-contents-created', (event, contents) => {",
      "    contents.on('unresponsive', () => write('RENDERER UNRESPONSIVE'));",
      "    contents.on('responsive', () => write('RENDERER RESPONSIVE AGAIN'));",
      "  });",
      "  app.on('before-quit', () => write('app before-quit'));",
      "  app.on('will-quit', () => write('app will-quit'));",
      "  app.on('quit', (event, exitCode) => write('app quit exitCode=' + exitCode));",
      "  write('sentinel module loaded in main process, pid=' + process.pid);",
      "}",
      "module.exports = { installed: true };",
    ].join("\n");

    try {
      const fs = require("fs");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(modulePath, source, "utf8");
      fs.writeFileSync(optsPath, JSON.stringify({ autoRecover: !!this.settings.autoRecover }), "utf8");
      this.remote.require(modulePath);
      this.log("main sentinel module loaded");
    } catch (e) {
      this.log("main sentinel FAILED: " + (e && e.message));
      console.error("[tray-safe] main sentinel failed", e);
    }
    const reachable = this.mainFs() !== null;
    this.mainWrite(
      "renderer pid=" + process.pid + " browser pid=" + process.ppid + " mainFs=" + (reachable ? "ok" : "unavailable")
    );
  }

  // A detached watcher outlives the renderer, so it can still tell us exactly
  // when the UI process died and what its memory looked like on the way out.
  startRendererWatcher() {
    try {
      const fs = require("fs");
      const cp = require("child_process");
      const dir = (process.env.APPDATA || "").replace(/\\/g, "/") + "/obsidian";
      const scriptPath = dir + "/tray-safe-watch.ps1";
      const logFile = this.mainLogPath();
      const rendererPid = process.pid;
      const browserPid = process.ppid;
      const ps = [
        "param([int]$Renderer,[int]$Browser,[string]$Log)",
        "$ErrorActionPreference='SilentlyContinue'",
        "function W($m){try{Add-Content -LiteralPath $Log -Value ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss.fff') + '  [watch] ' + $m)}catch{}}",
        "W ('watching renderer=' + $Renderer + ' browser=' + $Browser)",
        "$last=Get-Date",
        "while($true){",
        "  Start-Sleep -Seconds 2",
        "  $r=Get-Process -Id $Renderer -ErrorAction SilentlyContinue",
        "  if(-not $r){",
        "    $b=Get-Process -Id $Browser -ErrorAction SilentlyContinue",
        "    W ('RENDERER VANISHED at ' + (Get-Date).ToString('HH:mm:ss.fff') + ' browser_alive=' + [bool]$b)",
        "    break",
        "  }",
        "  if(((Get-Date)-$last).TotalSeconds -ge 30){",
        "    $last=Get-Date",
        "    W ('alive ws=' + [math]::Round($r.WorkingSet64/1MB) + 'MB cpu=' + [math]::Round($r.CPU,1) + 's threads=' + $r.Threads.Count)",
        "  }",
        "}",
      ].join("\r\n");
      fs.writeFileSync(scriptPath, ps, "utf8");
      const child = cp.spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath, "-Renderer", String(rendererPid), "-Browser", String(browserPid), "-Log", logFile],
        { windowsHide: true, detached: true, stdio: "ignore" }
      );
      child.unref();
      this.log("renderer watcher started (pid=" + rendererPid + ")");
    } catch (e) {
      this.log("renderer watcher FAILED: " + (e && e.message));
      console.error("[tray-safe] renderer watcher failed", e);
    }
  }

  // ---------- diagnostics ----------

  // Obsidian's console is gone the moment the process dies, which is exactly
  // when we need the evidence. Append lifecycle events to a file instead.
  logPath() {
    const dir = this.app.vault.configDir + "/plugins/" + this.manifest.id;
    return normalizePath(dir + "/tray-safe.log");
  }

  log(msg) {
    const line = new Date().toISOString() + "  " + msg + "\n";
    console.log("[tray-safe] " + msg);
    if (!this.settings || !this.settings.diagnosticLog) return;
    const a = this.app.vault.adapter;
    const p = this.logPath();
    a.append(p, line).catch(() => a.write(p, line).catch(() => {}));
  }

  applyTaskbarPreference() {
    for (const win of this.liveWindows()) {
      try { win.setSkipTaskbar(this.settings.hideTaskbarIcon); } catch (_) {}
    }
  }

  applyLoginItem() {
    try {
      this.remote.app.setLoginItemSettings({
        openAtLogin: this.settings.launchOnStartup,
        openAsHidden: this.settings.runInBackground && this.settings.hideOnLaunch,
      });
    } catch (e) {
      console.error("[tray-safe] setLoginItemSettings failed", e);
    }
  }

  // ---------- hotkeys ----------

  registerHotkeys() {
    const { globalShortcut } = this.remote;
    const bind = (accel, fn) => {
      if (!accel) return;
      try {
        // Still held by a crashed renderer? Only our own app shows up here.
        if (globalShortcut.isRegistered(accel)) globalShortcut.unregister(accel);
        if (globalShortcut.register(accel, fn)) this.shortcuts.push(accel);
        else new Notice("Tray Safe: hotkey \"" + accel + "\" is taken by another app.", 8000);
      } catch (e) {
        console.error("[tray-safe] hotkey register failed", accel, e);
      }
    };
    bind(this.settings.toggleWindowHotkey, () => this.toggle());
    bind(this.settings.quickNoteHotkey, () => this.quickNote());
  }

  unregisterHotkeys() {
    if (!this.remote) return;
    const { globalShortcut } = this.remote;
    for (const accel of this.shortcuts || []) {
      try { globalShortcut.unregister(accel); } catch (_) {}
    }
    this.shortcuts = [];
  }

  // ---------- quick note ----------

  async quickNote() {
    this.showAll();
    try {
      const folder = (this.settings.quickNoteFolder || "").trim().replace(/^\/+|\/+$/g, "");
      const base = moment().format(this.settings.quickNoteDateFormat);
      if (folder && !this.app.vault.getAbstractFileByPath(normalizePath(folder))) {
        await this.app.vault.createFolder(normalizePath(folder)).catch(() => {});
      }
      const path = normalizePath((folder ? folder + "/" : "") + base + ".md");
      let file = this.app.vault.getAbstractFileByPath(path);
      if (!file) {
        // never clobber: if create races, fall back to a numbered suffix
        try {
          file = await this.app.vault.create(path, "");
        } catch (_) {
          for (let i = 1; i < 100; i++) {
            const alt = normalizePath((folder ? folder + "/" : "") + base + " " + i + ".md");
            if (!this.app.vault.getAbstractFileByPath(alt)) {
              file = await this.app.vault.create(alt, "");
              break;
            }
          }
        }
      }
      if (file) await this.app.workspace.getLeaf(true).openFile(file);
    } catch (e) {
      console.error("[tray-safe] quick note failed", e);
      new Notice("Tray Safe: quick note failed — see console.", 6000);
    }
  }

  async save() {
    await this.saveData(this.settings);
  }
};

class TraySafeSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();

    containerEl.createEl("p", {
      text:
        "Hides by minimising instead of Electron's hide(), so the GPU compositing surface is never destroyed. Hotkey, tray and taskbar changes apply immediately.",
      cls: "setting-item-description",
    });

    new Setting(containerEl)
      .setName("Run in background")
      .setDesc("Closing the window hides it to the tray instead of quitting Obsidian.")
      .addToggle((t) =>
        t.setValue(s.runInBackground).onChange(async (v) => {
          s.runInBackground = v;
          await this.plugin.save();
          if (v) this.plugin.interceptClose();
          else this.plugin.allowClose();
          this.plugin.applyLoginItem();
        })
      );

    new Setting(containerEl)
      .setName("Launch on startup")
      .addToggle((t) =>
        t.setValue(s.launchOnStartup).onChange(async (v) => {
          s.launchOnStartup = v;
          await this.plugin.save();
          this.plugin.applyLoginItem();
        })
      );

    new Setting(containerEl)
      .setName("Hide on launch")
      .setDesc("Start minimised to the tray.")
      .addToggle((t) =>
        t.setValue(s.hideOnLaunch).onChange(async (v) => {
          s.hideOnLaunch = v;
          await this.plugin.save();
          this.plugin.applyLoginItem();
        })
      );

    new Setting(containerEl)
      .setName("Hide taskbar icon")
      .setDesc("Keep Obsidian out of the taskbar while its window is visible.")
      .addToggle((t) =>
        t.setValue(s.hideTaskbarIcon).onChange(async (v) => {
          s.hideTaskbarIcon = v;
          await this.plugin.save();
          this.plugin.applyTaskbarPreference();
        })
      );

    new Setting(containerEl)
      .setName("Show tray icon")
      .setDesc("The official Obsidian mark in the notification area.")
      .addToggle((t) =>
        t.setValue(s.createTrayIcon).onChange(async (v) => {
          s.createTrayIcon = v;
          await this.plugin.save();
          if (v) this.plugin.createTray();
          else this.plugin.destroyTray();
        })
      );

    new Setting(containerEl)
      .setName("Diagnostic log")
      .setDesc(
        "Appends lifecycle events to .obsidian/plugins/tray-safe/tray-safe.log. Leave on: if Obsidian vanishes again, this file says who killed it."
      )
      .addToggle((t) =>
        t.setValue(s.diagnosticLog).onChange(async (v) => {
          s.diagnosticLog = v;
          await this.plugin.save();
        })
      )
      .addButton((b) =>
        b.setButtonText("Rebuild tray").onClick(() => {
          this.plugin.createTray();
          new Notice(this.plugin.trayAlive() ? "托盘图标已重建" : "重建失败,见控制台");
        })
      );

    new Setting(containerEl)
      .setName("Force repaint on restore")
      .setDesc("Extra safety nudge for hybrid-GPU laptops. Leave on unless you see flicker.")
      .addToggle((t) =>
        t.setValue(s.forceRepaint).onChange(async (v) => {
          s.forceRepaint = v;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName("自动修复渲染进程崩溃")
      .setDesc(
        "Obsidian 的界面跑在独立进程里,那个进程死掉时 Windows 不会有任何崩溃记录(所以看起来像“无声消失”)。打开后,主进程会在渲染进程异常死亡时自动重载窗口,并把原因写进 %APPDATA%\\obsidian\\tray-safe-main.log。"
      )
      .addToggle((t) =>
        t.setValue(s.autoRecover).onChange(async (v) => {
          s.autoRecover = v;
          await this.plugin.save();
          this.plugin.installMainSentinel();
        })
      );

    containerEl.createEl("h3", { text: "自动提交 (Git)" });
    containerEl.createEl("p", {
      text:
        "一次使用周期 = 一个 commit,而不是定时快照。仅在 vault 本身是 git 仓库时生效;不是仓库则静默跳过。失败会弹提示,不会假装成功。",
      cls: "setting-item-description",
    });

    new Setting(containerEl)
      .setName("启用自动提交")
      .setDesc("退出 Obsidian 时提交(同步执行,确保写完再退)。")
      .addToggle((t) =>
        t.setValue(s.autoCommit).onChange(async (v) => {
          s.autoCommit = v;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName("隐藏到托盘时也提交")
      .setDesc("关窗/热键收起时提交一次(异步,不卡窗口)。")
      .addToggle((t) =>
        t.setValue(s.commitOnHide).onChange(async (v) => {
          s.commitOnHide = v;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName("最小提交间隔(分钟)")
      .setDesc("防止反复开关窗刷出一堆 commit。退出时忽略此限制。")
      .addText((t) =>
        t.setValue(String(s.minCommitIntervalMin)).onChange(async (v) => {
          const n = parseInt(v, 10);
          s.minCommitIntervalMin = isNaN(n) || n < 0 ? 0 : n;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName("立即提交一次")
      .setDesc("用来验证配置是否可用。")
      .addButton((b) =>
        b.setButtonText("Commit now").onClick(() => {
          const r = this.plugin.gitCommit({ reason: "manual", sync: true });
          if (r === null) new Notice("跳过:未启用,或 vault 不是 git 仓库");
          else if (r === 0) new Notice("没有变更,无需提交");
          else if (r > 0) new Notice(`已提交 ${r} 处变更`);
        })
      );

    const hotkey = (name, key) =>
      new Setting(containerEl)
        .setName(name)
        .setDesc("Electron accelerator, e.g. CmdOrCtrl+Shift+Q. Empty to disable. Applies immediately.")
        .addText((t) =>
          t.setValue(s[key]).onChange(async (v) => {
            s[key] = v.trim();
            await this.plugin.save();
            this.plugin.unregisterHotkeys();
            this.plugin.registerHotkeys();
          })
        );

    hotkey("Show / hide hotkey", "toggleWindowHotkey");
    hotkey("Quick note hotkey", "quickNoteHotkey");

    new Setting(containerEl)
      .setName("Quick note folder")
      .setDesc("Vault-relative path. Empty = vault root.")
      .addText((t) =>
        t.setValue(s.quickNoteFolder).onChange(async (v) => {
          s.quickNoteFolder = v;
          await this.plugin.save();
        })
      );

    new Setting(containerEl)
      .setName("Quick note filename format")
      .setDesc("Moment.js format, e.g. YYYY-MM-DD.")
      .addText((t) =>
        t.setValue(s.quickNoteDateFormat).onChange(async (v) => {
          s.quickNoteDateFormat = v;
          await this.plugin.save();
        })
      );
  }
}
