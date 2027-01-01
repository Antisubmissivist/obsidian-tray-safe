// Against real repositories in a temporary folder.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { changed, Committer, messageFor } from "../src/git.ts";

function repository(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "tray-safe-git-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const git = (...args: string[]) => execFileSync("git", ["-c", "core.quotepath=false", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "core.autocrlf", "false");
  git("config", "commit.gpgsign", "false");
  return { root, git, write: (path: string, text = path) => writeFileSync(join(root, path), text) };
}

test("the first name keeps its first letter, whatever the kind of change", () => {
  assert.deepEqual(changed(" M note.md\0?? 新笔记.md\0R  new.md\0old.md\0 D gone.md\0"), ["note.md", "新笔记.md", "new.md", "gone.md"]);
  assert.deepEqual(changed(""), []);
});

test("the message names three files and counts the rest", () => {
  const now = new Date(2027, 0, 2, 3, 4);
  assert.equal(messageFor("quit", ["a/b.md", "c/", "d.md", "e.md"], now), "auto(quit) 2027-01-02 03:04 · 4 changes: b.md, c, d.md +1");
});

test("commits once, then finds nothing to do", async (t) => {
  const { root, git, write } = repository(t);
  write("笔记.md");
  const committer = new Committer(root);
  assert.equal(committer.isDue(5), true);
  assert.equal(await committer.commit("quit"), 1);
  assert.equal(committer.isDue(5), false);
  assert.equal(await committer.commit("quit"), 0);
  assert.equal(committer.commitNow("quit"), 0);
  assert.match(git("log", "--format=%s"), /^auto\(quit\) .* · 1 changes: 笔记\.md$/);
});

test("a vault inside a larger repository leaves the rest of it alone", async (t) => {
  const { root, git, write } = repository(t);
  mkdirSync(join(root, "vault"));
  write("vault/note.md");
  write("secret.txt");
  write("staged.txt");
  git("add", "staged.txt");
  const committer = new Committer(join(root, "vault"));
  assert.equal(await committer.commit("quit"), 1);
  write("vault/note.md", "changed");
  assert.equal(committer.commitNow("quit"), 1);
  assert.equal(git("ls-tree", "-r", "--name-only", "HEAD"), "vault/note.md");
  assert.equal(git("status", "--porcelain"), "A  staged.txt\n?? secret.txt");
});

test("renamed and deleted notes are committed too", async (t) => {
  const { root, git, write } = repository(t);
  write("a.md", "a long enough text to be recognized again");
  write("b.md");
  const committer = new Committer(root);
  await committer.commit("quit");
  renameSync(join(root, "a.md"), join(root, "c.md"));
  rmSync(join(root, "b.md"));
  await committer.commit("quit");
  assert.equal(git("ls-files"), "c.md");
  assert.equal(git("status", "--porcelain"), "");
});

test("a half finished merge is not committed by itself", async (t) => {
  const { root, git, write } = repository(t);
  const committer = new Committer(root);
  write("a.md", "one");
  await committer.commit("quit");
  git("checkout", "-q", "-b", "other");
  write("a.md", "two");
  await committer.commit("quit");
  git("checkout", "-q", "-");
  write("a.md", "three");
  await committer.commit("quit");
  assert.throws(() => git("merge", "other"));
  const before = git("rev-parse", "HEAD");
  await assert.rejects(committer.commit("quit"));
  assert.throws(() => committer.commitNow("quit"));
  assert.equal(git("rev-parse", "HEAD"), before);
});

test("two commits at the same moment do not get in each other's way", async (t) => {
  const { root, git, write } = repository(t);
  for (let i = 0; i < 300; i++) write(`${i}.md`);
  const committer = new Committer(root);
  const first = committer.commit("hide");
  const second = committer.commit("quit");
  assert.deepEqual([await first, await second], [300, 0]);
  write("lock.md");
  writeFileSync(join(root, ".git/index.lock"), "");
  // Another program lets go of the lock a little later.
  const remover = execFileSync.bind(null, process.execPath, ["-e", `require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => require('fs').rmSync('.git/index.lock'), 700)"], { detached: true, stdio: "ignore" }).unref()`], { cwd: root });
  remover();
  assert.equal(committer.commitNow("quit"), 1);
  assert.equal(git("status", "--porcelain"), "");
});

test("no repository is no error", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "tray-safe-plain-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(await new Committer(root).commit("quit"), null);
  assert.equal(new Committer(root).commitNow("quit"), null);
});
