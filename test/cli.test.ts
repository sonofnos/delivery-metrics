import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { annotatedTag, commit, newRepo, tmp } from "./helpers.js";

const CLI = new URL("../dist/cli.js", import.meta.url).pathname;
const NOW = "2026-03-01T00:00:00Z";

function run(args: string[]) {
  const r = spawnSync("node", [CLI, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

let repo: string;
let dir: string;
let incidents: string;
let prs: string;

beforeAll(() => {
  repo = newRepo();
  commit(repo, "2026-02-01T08:00:00Z");
  annotatedTag(repo, "v1", "2026-02-01T10:00:00Z");
  // two commits, 20h and 8h old when v2 goes out, so the median is 14h
  commit(repo, "2026-02-10T04:00:00Z");
  commit(repo, "2026-02-10T16:00:00Z");
  annotatedTag(repo, "v2", "2026-02-11T00:00:00Z");
  commit(repo, "2026-02-20T00:00:00Z");
  annotatedTag(repo, "v3", "2026-02-20T06:00:00Z");

  dir = tmp();
  incidents = join(dir, "incidents.json");
  writeFileSync(incidents, JSON.stringify([{ id: "i1", startedAt: "2026-02-11T01:00:00Z", resolvedAt: "2026-02-11T03:00:00Z", causedBy: "v2" }]));
  prs = join(dir, "prs.json");
  writeFileSync(
    prs,
    JSON.stringify([
      { number: 1, state: "MERGED", author: { login: "ada", is_bot: false }, createdAt: "2026-02-10T00:00:00Z", mergedAt: "2026-02-10T10:00:00Z", additions: 20, deletions: 5, reviews: [{ author: { login: "bola" }, submittedAt: "2026-02-10T03:00:00Z" }] },
    ]),
  );
});

describe("report", () => {
  it("reads deployments from tags and works out lead time per commit", () => {
    const r = run(["report", "--repo", repo, "--since", "30d", "--now", NOW, "--incidents", incidents]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Deployments: 3");
    // v2: 20h and 8h, v3: 6h. sorted 6, 8, 20, median 8
    expect(r.out).toContain("median 8h");
    expect(r.out).toContain("over 3 commits");
    expect(r.out).toContain("Change failure rate: 33.3% (1 of 3");
    expect(r.out).toContain("Recovery time, median: 2h");
  });

  it("says the failure rate is unknown when there is no incident list", () => {
    const r = run(["report", "--repo", repo, "--since", "30d", "--now", NOW]);
    expect(r.out).toContain("Change failure rate: no data");
    expect(r.out).toMatch(/unknown, not zero/);
  });

  it("reads pull requests alone with --no-git", () => {
    const r = run(["report", "--no-git", "--prs", prs, "--since", "30d", "--now", NOW]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Merged: 1");
    expect(r.out).toContain("Time to first review from another person, median: 3h");
    expect(r.out).not.toContain("## Shipping");
  });

  it("says plainly when the repository has no deployments", () => {
    const empty = newRepo();
    commit(empty, "2026-02-01T10:00:00Z");
    const r = run(["report", "--repo", empty, "--now", NOW]);
    expect(r.out).toMatch(/PROBLEM: no deployments were found/);
  });

  it("produces JSON that parses", () => {
    const r = run(["report", "--repo", repo, "--since", "30d", "--now", NOW, "--incidents", incidents, "--json"]);
    const parsed = JSON.parse(r.out);
    expect(parsed.dora.deployments.count).toBe(3);
  });

  it("filters by the window", () => {
    const r = run(["report", "--repo", repo, "--since", "5d", "--now", NOW, "--incidents", incidents]);
    expect(r.out).toContain("Deployments: 0");
  });
});

describe("check", () => {
  const targetsFile = (t: object) => {
    const f = join(tmp(), "targets.json");
    writeFileSync(f, JSON.stringify(t));
    return f;
  };
  const common = () => ["--repo", repo, "--since", "30d", "--now", NOW, "--incidents", incidents, "--prs", prs];

  it("exits 0 when every target is met", () => {
    const r = run(["check", ...common(), "--targets", targetsFile({ leadTimeMedianHoursMax: 10, changeFailureRateMax: 0.5, prFirstReviewMedianHoursMax: 4 })]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/OK\s+lead time, median, hours: 8 against 10/);
  });

  it("exits 1 and shows the breach when a target is missed", () => {
    const r = run(["check", ...common(), "--targets", targetsFile({ changeFailureRateMax: 0.1 })]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/BREACH\s+change failure rate: 33.3% against 10%/);
  });

  it("exits 1 when a target has no data behind it", () => {
    const r = run(["check", "--repo", repo, "--since", "30d", "--now", NOW, "--targets", targetsFile({ changeFailureRateMax: 0.5 })]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/NODATA/);
  });

  it("lets no-data through only when asked", () => {
    const r = run(["check", "--repo", repo, "--since", "30d", "--now", NOW, "--allow-no-data", "--targets", targetsFile({ changeFailureRateMax: 0.5 })]);
    expect(r.code).toBe(0);
  });

  it("exits 2 on a misspelt target", () => {
    const r = run(["check", ...common(), "--targets", targetsFile({ leadTimeMedianHrsMax: 10 })]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/unknown target/);
  });

  it("exits 2 when --targets is missing", () => {
    const r = run(["check", ...common()]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/--targets is required/);
  });
});

describe("bad input", () => {
  it("reports a bad window", () => {
    const r = run(["report", "--repo", repo, "--since", "lots"]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/cannot read "lots"/);
  });
  it("reports a flag with no value", () => {
    const r = run(["report", "--repo", repo, "--since"]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/--since needs a value/);
  });
  it("reports a missing file by name", () => {
    const r = run(["report", "--repo", repo, "--incidents", "/nonexistent/i.json"]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/cannot read \/nonexistent\/i.json/);
  });
  it("exits 2 for an unknown command", () => {
    expect(run(["frobnicate"]).code).toBe(2);
  });
});
