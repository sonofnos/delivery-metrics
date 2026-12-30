import { execFileSync } from "node:child_process";
import type { Deployment } from "./types.js";

function git(repo: string, args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

/** only * is supported, which is all anyone needs for v* or release-* */
export function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

export function resolveSha(repo: string, ref: string): string | undefined {
  try {
    return git(repo, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * A tag is a deployment. For an annotated tag the time is when the tag was made, for a
 * lightweight tag it is the commit time. If your pipeline tags at deploy time that is
 * the deploy time. If it does not, use a deployments file instead.
 */
export function deploymentsFromTags(repo: string, pattern: string): Deployment[] {
  const re = globToRegExp(pattern);
  const out = git(repo, ["for-each-ref", "refs/tags", "--format=%(refname:short)%09%(creatordate:unix)"]);
  const found: Deployment[] = [];
  for (const line of out.split("\n")) {
    if (!line) continue;
    const [name, unix] = line.split("\t");
    if (!name || !unix || !re.test(name)) continue;
    const sha = resolveSha(repo, `refs/tags/${name}`);
    if (!sha) continue;
    found.push({ name, at: new Date(Number(unix) * 1000), sha });
  }
  return sortDeployments(found);
}

export function sortDeployments(ds: Deployment[]): Deployment[] {
  return [...ds].sort((a, b) => a.at.getTime() - b.at.getTime() || a.name.localeCompare(b.name));
}

/** author times (unix seconds) of the non-merge commits in cur that are not in prev */
export function commitTimes(repo: string, prevSha: string, curSha: string): number[] {
  const out = git(repo, ["log", "--no-merges", "--format=%at", curSha, `^${prevSha}`]);
  return out.split("\n").filter(Boolean).map(Number);
}
