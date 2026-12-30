import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function tmp(): string {
  return mkdtempSync(join(tmpdir(), "dm-"));
}

export function git(dir: string, args: string[], when?: string): string {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } as NodeJS.ProcessEnv;
  if (when) {
    env.GIT_AUTHOR_DATE = when;
    env.GIT_COMMITTER_DATE = when;
  }
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "tag.gpgsign=false", "-c", "commit.gpgsign=false", ...args], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
}

export function newRepo(): string {
  const dir = tmp();
  git(dir, ["init", "-q", "-b", "main"]);
  return dir;
}

let n = 0;
/** a commit whose author and committer time is exactly `when` */
export function commit(dir: string, when: string, message = "change", file = "f.txt"): string {
  writeFileSync(join(dir, file), `${message} ${n++}\n`);
  git(dir, ["add", "."], when);
  git(dir, ["commit", "-q", "-m", message], when);
  return git(dir, ["rev-parse", "HEAD"]).trim();
}

/** a lightweight tag, so its time is the commit time */
export function lightTag(dir: string, name: string): void {
  git(dir, ["tag", name]);
}

/** an annotated tag made at `when` */
export function annotatedTag(dir: string, name: string, when: string): void {
  git(dir, ["tag", "-a", name, "-m", name], when);
}
