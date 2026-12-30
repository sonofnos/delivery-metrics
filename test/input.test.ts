import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyseFlow, DEFAULT_BOT_REVIEWERS } from "../src/flow.js";
import { loadDeployments, parseIncidents, parsePullRequests } from "../src/input.js";
import { commit, lightTag, newRepo, tmp } from "./helpers.js";

describe("parseIncidents", () => {
  const ok = { id: "i1", startedAt: "2026-02-01T10:00:00Z", resolvedAt: "2026-02-01T12:00:00Z", causedBy: "v1" };
  it("reads a good incident", () => {
    const [i] = parseIncidents([ok]);
    expect(i!.causedBy).toBe("v1");
    expect(i!.resolvedAt?.toISOString()).toBe("2026-02-01T12:00:00.000Z");
  });
  it("treats a missing or null resolvedAt as still open", () => {
    expect(parseIncidents([{ id: "a", startedAt: "2026-02-01T10:00:00Z" }])[0]!.resolvedAt).toBeNull();
    expect(parseIncidents([{ id: "a", startedAt: "2026-02-01T10:00:00Z", resolvedAt: null }])[0]!.resolvedAt).toBeNull();
  });
  it("treats the zero time as not resolved", () => {
    expect(parseIncidents([{ id: "a", startedAt: "2026-02-01T10:00:00Z", resolvedAt: "0001-01-01T00:00:00Z" }])[0]!.resolvedAt).toBeNull();
  });
  it("rejects what it cannot trust", () => {
    expect(() => parseIncidents({})).toThrow(/expected a JSON array/);
    expect(() => parseIncidents([{ startedAt: "2026-02-01T10:00:00Z" }])).toThrow(/id is required/);
    expect(() => parseIncidents([ok, ok])).toThrow(/appears twice/);
    expect(() => parseIncidents([{ id: "a", startedAt: "yesterday" }])).toThrow(/not a date/);
    expect(() => parseIncidents([{ id: "a", startedAt: "2026-02-01T12:00:00Z", resolvedAt: "2026-02-01T10:00:00Z" }])).toThrow(/resolved before it started/);
  });
});

describe("parsePullRequests", () => {
  const base = { number: 1, state: "MERGED", author: { login: "ada", is_bot: false }, createdAt: "2026-02-01T10:00:00Z", mergedAt: "2026-02-01T12:00:00Z", additions: 3, deletions: 1, reviews: [] };
  it("reads the gh shape", () => {
    const [p] = parsePullRequests([{ ...base, reviews: [{ author: { login: "bola" }, submittedAt: "2026-02-01T11:00:00Z" }] }]);
    expect(p!.state).toBe("merged");
    expect(p!.reviews[0]!.reviewer).toBe("bola");
  });
  it("calls a closed pull request with no merge time closed", () => {
    expect(parsePullRequests([{ ...base, state: "CLOSED", mergedAt: null }])[0]!.state).toBe("closed");
  });
  it("reads an open pull request", () => {
    expect(parsePullRequests([{ ...base, state: "OPEN", mergedAt: null }])[0]!.state).toBe("open");
  });
  it("drops a pending review, because it was never submitted", () => {
    const [p] = parsePullRequests([{ ...base, reviews: [{ author: { login: "bola" }, state: "PENDING" }] }]);
    expect(p!.reviews).toEqual([]);
  });
  it("keeps the bot flag, and accepts a plain string author", () => {
    expect(parsePullRequests([{ ...base, author: { login: "x", is_bot: true } }])[0]!.authorIsBot).toBe(true);
    expect(parsePullRequests([{ ...base, author: "ada" }])[0]!.author).toBe("ada");
  });
  it("rejects a pull request with no number or a bad date", () => {
    expect(() => parsePullRequests([{ ...base, number: undefined }])).toThrow(/number is required/);
    expect(() => parsePullRequests([{ ...base, createdAt: "soon" }])).toThrow(/not a date/);
  });
});

describe("a real export from gh pr list", () => {
  const raw = JSON.parse(readFileSync(new URL("./fixtures/gh-prs.json", import.meta.url), "utf8")) as Record<string, unknown>[];
  const prs = parsePullRequests(raw);

  it("parses every pull request in it", () => {
    expect(prs).toHaveLength(raw.length);
    expect(new Set(prs.map((p) => p.state))).toEqual(new Set(["merged", "closed", "open"]));
  });

  it("agrees with a count made straight from the raw JSON", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    const window = { from: new Date(now.getTime() - 400 * 86_400_000), to: now };
    const r = analyseFlow(prs, { window, now, sizeLimit: 400, staleDays: 14, botReviewers: DEFAULT_BOT_REVIEWERS });
    const expected = raw.filter((p) => p.mergedAt && !(p.author as { is_bot: boolean }).is_bot && !String((p.author as { login: string }).login).endsWith("[bot]")).length;
    expect(r.merged).toBe(expected);
  });
});

describe("loadDeployments", () => {
  it("resolves refs to commits and reports the ones that are not in the repository", () => {
    const repo = newRepo();
    const sha = commit(repo, "2026-02-01T10:00:00Z");
    lightTag(repo, "v1");
    const file = join(tmp(), "deploys.json");
    writeFileSync(file, JSON.stringify([{ name: "first", at: "2026-02-01T12:00:00Z", ref: "v1" }, { name: "ghost", at: "2026-02-02T12:00:00Z", ref: "deadbeef" }]));
    const { deployments, problems } = loadDeployments(file, repo);
    expect(deployments).toHaveLength(1);
    expect(deployments[0]!.sha).toBe(sha);
    expect(problems.join(" ")).toMatch(/"ghost" points at "deadbeef"/);
  });
  it("rejects an entry with no name or ref", () => {
    const file = join(tmp(), "deploys.json");
    writeFileSync(file, JSON.stringify([{ at: "2026-02-01T12:00:00Z" }]));
    expect(() => loadDeployments(file, newRepo())).toThrow(/name and ref are required/);
  });
});
