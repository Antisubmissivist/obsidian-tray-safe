import { type App, Component, getLanguage, MarkdownRenderer, Modal, PluginSettingTab, type SettingDefinition, type SettingDefinitionItem } from "obsidian";
import { type Page, REPOSITORY, termsFor } from "./docs.ts";
import { type Settings, t } from "./plugin.ts";
import type TraySafe from "./plugin.ts";

type Key = keyof Settings;

/** Obsidian's settings search finds every row by its name, description and aliases. */
export class SettingTab extends PluginSettingTab {
  private readonly plugin: TraySafe;

  constructor(plugin: TraySafe) {
    super(plugin.app, plugin);
    this.plugin = plugin;
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    await super.setControlValue(key, value);
    if (key === "launchOnStartup") this.plugin.applyStartup();
    else this.plugin.apply();
    // Some rows are only there while another one is on.
    if (typeof value === "boolean") this.update();
  }

  override getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    const { plugin } = this;
    const { settings } = plugin;
    const terms = termsFor(getLanguage());
    const toggle = (key: Key, [name, desc]: readonly [string, string], visible?: () => boolean): SettingDefinition<Key> => ({
      name, desc, control: { type: "toggle", key }, ...(visible && { visible }),
    });
    const commits = () => settings.autoCommit;
    return [
      toggle("runInBackground", t.background),
      toggle("createTrayIcon", t.icon),
      toggle("hideTaskbarIcon", t.taskbar, () => settings.createTrayIcon),
      toggle("launchOnStartup", t.startup),
      toggle("hideOnLaunch", t.hideOnLaunch),
      { type: "group", heading: t.hotkeys, items: [this.hotkey("toggleWindowHotkey", t.toggleHotkey, "Ctrl+Alt+O"), this.hotkey("quickNoteHotkey", t.noteHotkey, "Ctrl+Alt+N")] },
      {
        type: "group", heading: t.quickNote, items: [
          { name: t.folder[0], desc: t.folder[1], control: { type: "folder", key: "quickNoteFolder", includeRoot: true } },
          { name: t.format[0], desc: t.format[1], control: { type: "text", key: "quickNoteDateFormat", placeholder: "YYYY-MM-DD", validate: (v) => (v.trim() === "" ? t.formatEmpty : undefined) } },
        ],
      },
      { type: "group", heading: t.trouble, items: [toggle("autoRecover", t.recover), toggle("forceRepaint", t.repaint), toggle("diagnosticLog", t.log)] },
      {
        type: "group", heading: t.git, items: [
          toggle("autoCommit", t.autoCommit),
          toggle("commitOnHide", t.commitOnHide, commits),
          { name: t.commitPause[0], desc: t.commitPause[1], visible: () => commits() && settings.commitOnHide, control: { type: "number", key: "minCommitIntervalMin", min: 0, step: 1 } },
          {
            name: t.commitNow[0], desc: t.commitNow[1], visible: commits,
            render: (row) => {
              row.addButton((b) => b.setButtonText(t.commit).onClick(async () => {
                b.setDisabled(true);
                await plugin.commitByHand();
                b.setDisabled(false);
              }));
            },
          },
        ],
      },
      {
        type: "group", heading: t.about, items: [
          {
            name: terms.title, desc: t.termsDesc, aliases: t.termsAliases,
            render: (row) => {
              row.addButton((b) => b.setButtonText(t.open).onClick(() => new PageModal(plugin.app, terms).open()));
            },
          },
          {
            name: t.source, desc: REPOSITORY, aliases: t.sourceAliases,
            render: (row) => {
              row.addButton((b) => b.setButtonText(t.open).onClick(() => window.open(REPOSITORY)));
            },
          },
        ],
      },
    ];
  }

  /** Taken over when the field is left: half of a hotkey is often another program's. */
  private hotkey(key: "toggleWindowHotkey" | "quickNoteHotkey", [name, desc]: readonly [string, string], example: string): SettingDefinition<Key> {
    const { plugin } = this;
    return {
      name, desc,
      render: (row) => {
        row.addText((input) => {
          input.setValue(plugin.settings[key]).setPlaceholder(example);
          input.inputEl.addEventListener("change", () => {
            const typed = input.getValue().trim();
            // A single letter would be taken away from every program on the computer.
            const isGood = typed === "" || typed.includes("+") || /^F\d\d?$/i.test(typed);
            row.setDesc(isGood ? desc : t.hotkeyAlone);
            row.descEl.toggleClass("mod-warning", !isGood);
            if (!isGood) return;
            plugin.settings[key] = typed;
            void plugin.saveData(plugin.settings);
            plugin.apply();
          });
        });
      },
    };
  }
}

/** One of the longer texts. */
class PageModal extends Modal {
  private readonly parts = new Component();
  private readonly page: Page;

  constructor(app: App, page: Page) {
    super(app);
    this.page = page;
    this.setTitle(page.title);
  }
  override onOpen(): void {
    this.parts.load();
    void MarkdownRenderer.render(this.app, this.page.text, this.contentEl.createDiv({ cls: "markdown-rendered" }), "", this.parts);
  }
  override onClose(): void {
    this.parts.unload();
  }
}
