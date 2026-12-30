import { describe, expect, it } from "vitest";
import { commit, git, lightTag, annotatedTag, newRepo } from "./helpers.js";
import { commitTimes, deploymentsFromTags, globToRegExp, resolveSha } from "../src/git.js";

const unix = (iso: string) => Date.parse(iso) / 1000;

function twoReleases() {
  const dir = newRepo();
  commit(dir, "2026-01-01T10:00:00Z");
  commit(dir, "2026-01-02T10:00:00Z");
  annotatedTag(dir, "v1.0.0", "2026-01-02T12:00:00Z");
  commit(dir, "2026-01-03T08:00:00Z");
  commit(dir, "2026-01-04T08:00:00Z");
  annotatedTag(dir, "v1.1.0", "2026-01-04T20:00:00Z");
  return dir;
}

describe("deploymentsFromTags", () => {
  it("returns tags oldest first with the time the tag was made", () => {
    const ds = deploymentsFromTags(twoReleases(), "v*");
    expect(ds.map((d) => d.name)).toEqual(["v1.0.0", "v1.1.0"]);
    expect(ds[0]!.at.toISOString()).toBe("2026-01-02T12:00:00.000Z");
    expect(ds[1]!.at.toISOString()).toBe("2026-01-04T20:00:00.000Z");
  });

  it("ignores tags that do not match the pattern", () => {
    const dir = twoReleases();
    git(dir, ["tag", "nightly"]);
    expect(deploymentsFromTags(dir, "v*").map((d) => d.name)).not.toContain("nightly");
  });

  it("uses the commit time for a lightweight tag", () => {
    const dir = newRepo();
    commit(dir, "2026-02-01T09:30:00Z");
    lightTag(dir, "v2");
    expect(deploymentsFromTags(dir, "v*")[0]!.at.toISOString()).toBe("2026-02-01T09:30:00.000Z");
  });

  it("sorts by time, not by name", () => {
    const dir = newRepo();
    commit(dir, "2026-02-01T09:00:00Z");
    annotatedTag(dir, "v9", "2026-02-01T10:00:00Z");
    commit(dir, "2026-02-02T09:00:00Z");
    annotatedTag(dir, "v10", "2026-02-02T10:00:00Z");
    // by name "v10" sorts before "v9", by time it comes after
    expect(deploymentsFromTags(dir, "v*").map((d) => d.name)).toEqual(["v9", "v10"]);
  });

  it("returns nothing for a repository with no tags", () => {
    const dir = newRepo();
    commit(dir, "2026-02-01T09:00:00Z");
    expect(deploymentsFromTags(dir, "v*")).toEqual([]);
  });
});

describe("commitTimes", () => {
  it("lists the commits that are in the later deployment and not the earlier one", () => {
    const dir = twoReleases();
    const [a, b] = deploymentsFromTags(dir, "v*");
    expect(commitTimes(dir, a!.sha, b!.sha).sort()).toEqual([unix("2026-01-03T08:00:00Z"), unix("2026-01-04T08:00:00Z")]);
  });

  it("leaves out merge commits but keeps the work that was merged", () => {
    const dir = newRepo();
    commit(dir, "2026-03-01T08:00:00Z", "base");
    annotatedTag(dir, "v1", "2026-03-01T09:00:00Z");
    git(dir, ["checkout", "-q", "-b", "feat"]);
    commit(dir, "2026-03-02T08:00:00Z", "feature work", "feature.txt");
    git(dir, ["checkout", "-q", "main"]);
    commit(dir, "2026-03-03T08:00:00Z", "main work");
    git(dir, ["merge", "--no-ff", "-q", "-m", "merge feat", "feat"], "2026-03-04T08:00:00Z");
    annotatedTag(dir, "v2", "2026-03-04T10:00:00Z");
    const [a, b] = deploymentsFromTags(dir, "v*");
    expect(commitTimes(dir, a!.sha, b!.sha).sort()).toEqual([unix("2026-03-02T08:00:00Z"), unix("2026-03-03T08:00:00Z")]);
  });

  it("is empty when two deployments point at the same commit", () => {
    const dir = newRepo();
    commit(dir, "2026-03-01T08:00:00Z");
    annotatedTag(dir, "v1", "2026-03-01T09:00:00Z");
    annotatedTag(dir, "v1-redeploy", "2026-03-01T11:00:00Z");
    const [a, b] = deploymentsFromTags(dir, "v1*");
    expect(commitTimes(dir, a!.sha, b!.sha)).toEqual([]);
  });
});

describe("resolveSha", () => {
  it("resolves tags and branches to a full sha", () => {
    const dir = newRepo();
    const sha = commit(dir, "2026-03-01T08:00:00Z");
    lightTag(dir, "v1");
    expect(resolveSha(dir, "v1")).toBe(sha);
    expect(resolveSha(dir, "main")).toBe(sha);
  });
  it("returns nothing for a ref that does not exist", () => {
    const dir = newRepo();
    commit(dir, "2026-03-01T08:00:00Z");
    expect(resolveSha(dir, "nope")).toBeUndefined();
  });
  it("refuses a ref that would be read as an option", () => {
    const dir = newRepo();
    commit(dir, "2026-03-01T08:00:00Z");
    expect(resolveSha(dir, "--all")).toBeUndefined();
  });
});

describe("globToRegExp", () => {
  it("treats the dot literally", () => {
    expect(globToRegExp("v1.*").test("v1.2")).toBe(true);
    expect(globToRegExp("v1.*").test("v1x2")).toBe(false);
  });
  it("matches the whole name", () => {
    expect(globToRegExp("v*").test("xv1")).toBe(false);
    expect(globToRegExp("release-*").test("release-2026-01")).toBe(true);
  });
});
