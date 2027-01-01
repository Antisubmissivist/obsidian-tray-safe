import * as electron from "electron";
import { FileSystemAdapter, getLanguage, moment, normalizePath, Notice, Plugin } from "obsidian";
import { type Committed, Committer } from "./git.ts";
import type * as Host from "./host.ts";
import { SettingTab } from "./settings.ts";
import { wordsFor } from "./words.ts";

/** Obsidian adds this to Electron, whose own types do not know it. */
interface Remote { app: Electron.App; getCurrentWindow(): Electron.BrowserWindow; require(path: string): unknown }
const { remote } = electron as unknown as { remote: Remote };

/** Obsidian starts anew when its language is changed, and this with it. */
export const t = wordsFor(getLanguage());

const DEFAULTS = {
  runInBackground: true,
  createTrayIcon: true,
  hideTaskbarIcon: false,
  launchOnStartup: false,
  hideOnLaunch: false,
  toggleWindowHotkey: "",
  quickNoteHotkey: "",
  quickNoteFolder: "",
  quickNoteDateFormat: "YYYY-MM-DD",
  autoRecover: true,
  forceRepaint: true,
  diagnosticLog: true,
  autoCommit: false,
  commitOnHide: false,
  minCommitIntervalMin: 5,
};
export type Settings = typeof DEFAULTS;

export default class TraySafe extends Plugin {
  settings: Settings = DEFAULTS;
  private host!: typeof Host;
  private id = 0;
  private git: Committer | null = null;
  private isSaved = false;

  override async onload(): Promise<void> {
    this.settings = { ...DEFAULTS, ...(await this.loadData() as Partial<Settings> | null) };
    const { adapter } = this.app.vault;
    if (!(adapter instanceof FileSystemAdapter)) return;
    this.git = new Committer(adapter.getBasePath());
    this.id = remote.getCurrentWindow().id;
    this.host = this.loadHost(adapter.getFullPath(`${this.manifest.dir ?? ""}/main.js`));

    const told = (_: unknown, what: Host.Told) => this.told(what);
    electron.ipcRenderer.on("tray-safe", told);
    this.register(() => electron.ipcRenderer.removeListener("tray-safe", told));
    this.register(() => this.host.dispose(this.id));
    this.apply();
    if (this.settings.launchOnStartup) this.applyStartup();
    // Obsidian does not unload plugins when it quits, only when they are switched off, removed or updated.
    this.register(() => {
      if (this.settings.launchOnStartup) remote.app.setLoginItemSettings({ openAtLogin: false });
    });

    this.registerDomEvent(window, "beforeunload", () => this.onUnload());
    this.addCommand({ id: "hide-to-tray", name: t.commandHide, callback: () => this.host.hide(this.id) });
    this.addCommand({ id: "quick-note", name: t.commandNote, callback: () => void this.quickNote() });
    this.addSettingTab(new SettingTab(this));

    if (this.settings.hideOnLaunch && this.host.justStarted()) {
      this.app.workspace.onLayoutReady(() => {
        // Obsidian is still arranging its window at this moment.
        const timer = window.setTimeout(() => this.host.hide(this.id), 1500);
        this.register(() => window.clearTimeout(timer));
      });
    }
  }

  /** Called after every change in the settings. */
  apply(): void {
    const s = this.settings;
    const missing = this.host.mount(this.id, {
      icon: s.createTrayIcon,
      background: s.runInBackground,
      hideTaskbarIcon: s.hideTaskbarIcon,
      repaint: s.forceRepaint,
      recover: s.autoRecover,
      log: s.diagnosticLog,
      toggleHotkey: s.toggleWindowHotkey,
      noteHotkey: s.quickNoteHotkey,
      tooltip: `${this.app.vault.getName()} - Obsidian`,
      labels: { toggle: t.menuToggle, note: t.menuNote, quit: t.menuQuit },
    });
    if (missing.icon) new Notice(t.noIcon, 10_000);
    for (const hotkey of missing.hotkeys) new Notice(t.noHotkey(hotkey), 10_000);
  }

  applyStartup(): void {
    remote.app.setLoginItemSettings({ openAtLogin: this.settings.launchOnStartup });
  }

  /** For the button in the settings: always says what came of it. */
  async commitByHand(): Promise<void> {
    const n = await this.commit("manual");
    if (n !== undefined) new Notice(n === null ? t.noRepository : n === 0 ? t.nothingToCommit : t.committed(n));
  }

  /** This very file is also the program for the main process, see esbuild.config.mjs. */
  private loadHost(file: string): typeof Host {
    const host = remote.require(file) as typeof Host;
    if (host.version === VERSION) return host;
    host.forget();
    return remote.require(file) as typeof Host;
  }

  private told(what: Host.Told): void {
    if (what === "note") void this.quickNote();
    else if (what === "quit") void this.quit();
    else if (this.settings.autoCommit && this.settings.commitOnHide && this.git?.isDue(this.settings.minCommitIntervalMin)) void this.commit("hide");
  }

  private async quit(): Promise<void> {
    this.host.answered(this.id);
    if (this.settings.autoCommit) await this.commit("quit");
    this.isSaved = true;
    remote.app.quit();
  }

  /** The window closes without "Quit" in the tray menu, or it is only loaded anew. */
  private onUnload(): void {
    if (this.isSaved || !this.settings.autoCommit || !this.host.isClosing(this.id)) return;
    try {
      this.git?.commitNow("quit");
    } catch (e) {
      console.error("Tray Safe: commit failed", e);
    }
  }

  /** Undefined if it failed, which the user was told. */
  private async commit(why: string): Promise<Committed | undefined> {
    try {
      return await this.git?.commit(why) ?? null;
    } catch (e) {
      console.error("Tray Safe: commit failed", e);
      new Notice(t.commitFailed, 10_000);
      return undefined;
    }
  }

  private async quickNote(): Promise<void> {
    this.host.show(this.id);
    const { vault, workspace } = this.app;
    try {
      // The format may hold slashes for folders. What file names must not contain is replaced.
      const name = moment.unix(Date.now() / 1000).format(this.settings.quickNoteDateFormat).replace(/[\\:*?"<>|#^[\]]/g, "-");
      const path = normalizePath(`${this.settings.quickNoteFolder}/${name}.md`);
      const folder = path.slice(0, Math.max(0, path.lastIndexOf("/")));
      if (folder !== "" && !vault.getFolderByPath(folder)) await vault.createFolder(folder);
      const file = vault.getFileByPath(path) ?? await vault.create(path, "");
      await workspace.getLeaf("tab").openFile(file);
    } catch (e) {
      console.error("Tray Safe: quick note failed", e);
      new Notice(t.noteFailed(e instanceof Error ? e.message : String(e)), 10_000);
    }
  }
}
