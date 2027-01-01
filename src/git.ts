// Optional commits of the vault: one for each time Obsidian was used, not one every few minutes.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

/** How many files were committed, or null if the vault is not in a Git repository. */
export type Committed = number | null;

const run = promisify(execFile);
const FLAGS = ["-c", "core.quotepath=false"];
const options = (cwd: string) => ({ cwd, encoding: "utf8", timeout: 30_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 } as const);
// The vault can be one folder of a larger repository. `-- .` leaves the rest of it alone.
const INSIDE = ["rev-parse", "--is-inside-work-tree"];
const STATUS = ["status", "--porcelain", "-z", "--", "."];
const ADD = ["add", "-A", "--", "."];
const commit = (message: string) => ["commit", "-q", "-m", message, "--", "."];

/** The changed files in the output of `git status --porcelain -z`. */
export function changed(status: string): string[] {
  const entries = status.split("\0");
  const paths: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? "";
    if (entry === "") continue;
    paths.push(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2))) i++; // the old name follows
  }
  return paths;
}

export function messageFor(why: string, paths: string[], now: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const at = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  const names = paths.slice(0, 3).map((path) => path.replace(/\/$/, "").split("/").pop()).join(", ");
  const more = paths.length > 3 ? ` +${paths.length - 3}` : "";
  return `auto(${why}) ${at} · ${paths.length} changes: ${names}${more}`;
}

export class Committer {
  private readonly vault: string;
  private running: Promise<Committed> | null = null;
  private last = 0;

  constructor(vault: string) {
    this.vault = vault;
  }

  /** Waits for a commit that is under way, then makes its own. */
  async commit(why: string): Promise<Committed> {
    const mine = (this.running ?? Promise.resolve()).catch(() => {}).then(() => this.work(why));
    this.running = mine;
    try {
      return await mine;
    } finally {
      if (this.running === mine) this.running = null;
    }
  }

  isDue(minutes: number): boolean {
    return this.running === null && Date.now() - this.last >= minutes * 60_000;
  }

  /** For the moment in which the window closes, when nothing can be waited for. */
  commitNow(why: string): Committed {
    const git = (args: string[]) => execFileSync("git", [...FLAGS, ...args], { ...options(this.vault), stdio: ["ignore", "pipe", "pipe"] });
    try {
      git(INSIDE);
    } catch {
      return null;
    }
    for (let attempt = 1; ; attempt++) {
      try {
        const paths = changed(git(STATUS));
        if (paths.length === 0) return 0;
        git(ADD);
        git(commit(messageFor(why, paths, new Date())));
        this.last = Date.now();
        return paths.length;
      } catch (e) {
        // A commit that had begun before still holds the lock.
        if (attempt === 20 || !String(e).includes("index.lock")) throw e;
        const until = Date.now() + 250;
        while (Date.now() < until);
      }
    }
  }

  private async work(why: string): Promise<Committed> {
    const git = async (args: string[]) => (await run("git", [...FLAGS, ...args], options(this.vault))).stdout;
    try {
      await git(INSIDE);
    } catch {
      return null;
    }
    const paths = changed(await git(STATUS));
    if (paths.length === 0) return 0;
    await git(ADD);
    await git(commit(messageFor(why, paths, new Date())));
    this.last = Date.now();
    return paths.length;
  }
}
