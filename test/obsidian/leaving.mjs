// Every way to quit really quits, and the vault is committed. Usage: node leaving.mjs <temp root>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { click, gone, launch, quit, sleep, steps } from "./app.mjs";

const root = process.argv[2];
const step = steps();
const ways = {
  "Quit in the tray menu": [{}, (app) => app.main(({ slot }) => { setTimeout(() => slot.quit(), 50); })],
  "Quit in a menu, a restart or the system": [{}, (app) => app.main(({ electron }) => { setTimeout(() => electron.app.quit(), 50); })],
  "the X when nothing runs in the background": [{ runInBackground: false }, (app) => click(app, ".titlebar-button.mod-close")],
};
await Promise.all(Object.entries(ways).map(async ([name, [settings, leave]], i) => {
  const vault = resolve(root, `leaving-${i}`, "vault");
  mkdirSync(vault, { recursive: true });
  const git = (...args) => execFileSync("git", args, { cwd: vault, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(vault, ".gitignore"), ".obsidian/\n");
  const app = await launch(`leaving-${i}`, 9361 + i, root, { settings: { autoCommit: true, ...settings } });
  let left = false;
  try {
    await step(name, async () => {
      await app.run(async () => { await window.app.vault.create("笔记.md", "text"); });
      // Does Obsidian unload plugins when it quits?
      await app.run((file) => { window.app.plugins.plugins["tray-safe"].register(() => window.electron.remote.require("fs").writeFileSync(file, "")); }, join(app.home, "unloaded"));
      await sleep(300);
      await leave(app);
      await gone(app);
      left = true;
      assert.equal(git("log", "--format=%s").split("\n").length, 1);
      assert.match(git("-c", "core.quotepath=false", "log", "--name-only", "--format=%s"), /^auto\(quit\)[^]*笔记\.md/);
      assert.equal(git("status", "--porcelain"), "");
      return `unloaded: ${existsSync(join(app.home, "unloaded"))}`;
    });
  } finally {
    if (!left) await quit(app);
  }
}));
