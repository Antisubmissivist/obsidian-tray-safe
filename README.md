# Tray Safe

Keeps Obsidian running in the system tray when you close its window, and makes sure you always get the window back. The interface is in English, Japanese or Chinese, whichever Obsidian is set to; in all other languages it is in English.

- **Close the window, keep Obsidian.** The X puts Obsidian into the tray. A click on the tray icon brings it back, as large as it was. To really quit, use "Quit Obsidian" in the menu of the icon.
- **The window comes back.** It is minimized and taken out of the taskbar, but never hidden. On some computers a hidden window comes back black, or not at all.
- **It recovers from crashes.** If Obsidian's window crashes, it is loaded again by itself, at most three times in ten minutes. The tray icon and the hotkeys keep working meanwhile.
- **Optional:** start with the computer, start hidden, global hotkeys, quick notes, and one Git commit for each time you used Obsidian.

## Why minimize instead of hide

Obsidian is built on Electron. Hiding an Electron window throws away the surface it is drawn on, and showing it has to build a new one. On some computers, mostly those with two graphics chips, this goes wrong: the window stays black although Obsidian is running. Users of tray plugins have reported [windows that no longer open](https://github.com/dragonwocky/obsidian-tray/issues/48) and [settings that lock them out](https://github.com/dragonwocky/obsidian-tray/issues/40).

A minimized window keeps its surface, so there is nothing to rebuild. It looks the same: the window is gone, and only the tray icon is left. That hiding causes the black window was found by ruling out other causes, not proven in a debugger.

## What it does outside your vault

The plugin does not connect to the internet, and there is no telemetry and no advertising. By using it you agree to its [terms of use and privacy](docs/terms.en.md) ([中文](docs/terms.zh.md), [日本語](docs/terms.ja.md)). It touches these things outside your vault:

- **Obsidian's main process.** The plugin loads its own `main.js` there, because the tray icon has to survive when the window crashes.
- **A log file**, `tray-safe-main.log` in Obsidian's own data folder (on Windows `%APPDATA%\obsidian`). It notes crashes, closing and quitting, no note contents and no file names, and holds about 512 KB at most, plus one older file. It can be turned off.
- **The list of programs that start with the computer**, only if you turn that on.
- **The `git` program**, only if you turn commits on. It runs `git status`, `git add` and `git commit` for the vault's folder and never pushes.

## Good to know

- The icon in the tray is that of your installed Obsidian.
- No hotkey is set at first. Global hotkeys work in every program, so choose ones that no other program needs, such as Ctrl+Alt+O.
- Do not use it together with another tray plugin. Both would react to the closing window.
- If you switch the tray icon off, hidden windows stay in the taskbar, so you can never lock yourself out.
- A quick note is named after the date. With the format `YYYY-MM-DD` there is one a day, and the hotkey opens it again. Slashes in the format make folders.
- After a crash, words that Obsidian had not saved yet are lost.
- Git commits need an installed Git and a vault that is in a repository. If the vault is one folder of a larger repository, only that folder is committed. An unfinished merge is left alone.
- Tested on Windows 10 with Obsidian 1.16.2. **It has not been tried on macOS or Linux.** On macOS a minimized window stays visible in the Dock. Reports are [welcome](https://github.com/Antisubmissivist/obsidian-tray-safe/issues).

## 中文说明

关掉窗口后，Obsidian 会收进系统托盘继续运行，点一下托盘图标就回来，窗口大小和原来一样。要真正退出，请用托盘图标菜单里的“退出 Obsidian”。

有些电脑（多半是带两块显卡的）把 Obsidian 隐藏再显示后，窗口会变黑或者打不开。这个插件只把窗口最小化并从任务栏上拿掉，不真正隐藏它，所以不会有这个问题。窗口崩溃时，它会自动重新加载，十分钟内最多三次；崩溃前还没保存的字找不回来。

还可以选择：开机时启动、启动后直接隐藏、全局快捷键、快速笔记，以及每用一次 Obsidian 就做一次 Git 提交。这些默认都不开，快捷键默认是空的。

请不要和其他托盘插件同时使用。目前只在 Windows 10 上测试过，macOS 和 Linux 还没有试过。

[使用条款和隐私说明](docs/terms.zh.md)：作者不收集任何信息，插件也不联网。使用这个插件，就表示你同意这份条款。

## 日本語の説明

ウィンドウを閉じても、Obsidian はシステムトレイで動き続けます。トレイアイコンをクリックすると、元の大きさのまま戻ります。完全に終了するには、アイコンのメニューの「Obsidian を終了」を使ってください。

一部のコンピューター（主にグラフィックスチップが 2 つあるもの）では、隠した Obsidian を再び表示すると、ウィンドウが黒くなったり開かなくなったりします。このプラグインはウィンドウを最小化してタスクバーから外すだけで、本当には隠さないため、この問題を避けられます。ウィンドウがクラッシュしたときは、10 分間に 3 回まで自動で読み込み直します。まだ保存されていなかった文字は戻りません。

コンピューターの起動時に開始、隠した状態で起動、グローバルホットキー、クイックノート、Obsidian を使うたびに 1 回の Git コミットも選べます。いずれも最初はオフで、ホットキーは空です。

ほかのトレイプラグインと同時に使わないでください。動作を確認したのは Windows 10 だけです。macOS と Linux ではまだ試していません。

[利用規約とプライバシー](docs/terms.ja.md)：作者は情報を一切収集せず、プラグインはインターネットに接続しません。このプラグインを使用すると、この規約に同意したことになります。

## For developers

`src/plugin.ts` is the Obsidian side, `src/host.ts` runs in the main process and holds the windows, the tray icon and the hotkeys. Both are built into one `main.js`. Every text is in `src/words.ts`, the longer ones in `docs`.

```
npm run check    # types
npm run lint     # Obsidian's review rules
npm test         # texts, and commits in real repositories
npm run build    # writes main.js, and dist/ for the tests below
```

`test/obsidian` drives real, isolated Obsidian windows on Windows: `windows.mjs` closes, hides and crashes them, `leaving.mjs` quits in every way, and `settings.mjs` uses the settings in each language. Each takes an empty temporary folder.

## Credits

The idea of a tray plugin with quick notes and global hotkeys comes from [obsidian-tray](https://github.com/dragonwocky/obsidian-tray) by dragonwocky. This is an independent implementation, not a fork.

## License

[MIT](LICENSE)
