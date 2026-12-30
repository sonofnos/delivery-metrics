import { describe, expect, it } from "vitest";
import { analyseDeployments, type CommitSource } from "../src/dora.js";
import type { Deployment, Incident } from "../src/types.js";

const t = (iso: string) => new Date(iso);
const dep = (name: string, iso: string): Deployment => ({ name, at: t(iso), sha: name });
const window = { from: t("2026-01-30T00:00:00Z"), to: t("2026-03-01T00:00:00Z") };

// five deployments in the window and one before it
const D0 = dep("D0", "2026-01-20T12:00:00Z");
const D1 = dep("D1", "2026-02-01T12:00:00Z");
const D2 = dep("D2", "2026-02-10T12:00:00Z");
const D3 = dep("D3", "2026-02-20T12:00:00Z");
const D4 = dep("D4", "2026-02-25T12:00:00Z");
const D5 = dep("D5", "2026-02-28T12:00:00Z");
const all = [D0, D1, D2, D3, D4, D5];

const hoursBefore = (d: Deployment, hs: number[]) => hs.map((h) => (d.at.getTime() - h * 3_600_000) / 1000);

// lead times in hours, per deployment
const LEADS: Record<string, number[]> = {
  D1: [12, 24],
  D2: [10],
  D3: [48, 6],
  D4: [2],
  D5: [100, 4],
};
const source: CommitSource = (_prev, cur) => hoursBefore(cur, LEADS[cur.name] ?? []);

const inc = (id: string, start: string, end: string | null, causedBy?: string): Incident => ({
  id,
  startedAt: t(start),
  resolvedAt: end ? t(end) : null,
  ...(causedBy ? { causedBy } : {}),
});

describe("deployment frequency", () => {
  it("counts only deployments inside the window", () => {
    const r = analyseDeployments(all, [], source, window);
    expect(r.deployments.count).toBe(5);
  });
  it("divides by the window length in weeks", () => {
    const r = analyseDeployments(all, [], source, window);
    expect(r.deployments.perWeek).toBeCloseTo(5 / (30 / 7), 5);
  });
  it("counts a deployment made exactly at the start and at the end of the window", () => {
    const atStart = dep("S", "2026-01-30T00:00:00Z");
    const atEnd = dep("E", "2026-03-01T00:00:00Z");
    expect(analyseDeployments([D0, atStart, atEnd], [], source, window).deployments.count).toBe(2);
  });
  it("is zero, not an error, when nothing shipped", () => {
    const r = analyseDeployments([D0], [], source, window);
    expect(r.deployments.count).toBe(0);
    expect(r.deployments.perWeek).toBe(0);
  });
});

describe("lead time", () => {
  it("is measured per commit, not per deployment", () => {
    const r = analyseDeployments(all, [], source, window);
    // 12 24 10 48 6 2 100 4 sorted: 2 4 6 10 12 24 48 100
    expect(r.leadTime.changes).toBe(8);
    expect(r.leadTime.medianHours).toBe(11);
    expect(r.leadTime.p90Hours).toBe(100);
  });
  it("measures the first deployment in the window from the one before the window", () => {
    const seen: string[] = [];
    analyseDeployments(all, [], (p, c) => {
      seen.push(`${p.name}>${c.name}`);
      return source(p, c);
    }, window);
    expect(seen[0]).toBe("D0>D1");
  });
  it("does not invent a lead time for the very first deployment", () => {
    const r = analyseDeployments([D1, D2], [], (p, c) => source(p, c), window);
    expect(r.leadTime.changes).toBe(1);
    expect(r.warnings.join(" ")).toMatch(/"D1" is the first deployment/);
  });
  it("leaves out commits dated after the deployment and says so", () => {
    const r = analyseDeployments(all, [], (p, c) => (c.name === "D2" ? [...hoursBefore(c, [10]), c.at.getTime() / 1000 + 3600] : source(p, c)), window);
    expect(r.leadTime.skippedNegative).toBe(1);
    expect(r.leadTime.changes).toBe(8);
    expect(r.warnings.join(" ")).toMatch(/1 commits were dated after/);
  });
  it("warns when commits waited over 90 days, which points at the tags and not the team", () => {
    const r = analyseDeployments(all, [], (p, c) => (c.name === "D3" ? hoursBefore(c, [90 * 24 + 1, 5]) : source(p, c)), window);
    expect(r.warnings.join(" ")).toMatch(/1 commits waited more than 90 days/);
  });
  it("does not warn at exactly 90 days", () => {
    const r = analyseDeployments(all, [], (p, c) => (c.name === "D3" ? hoursBefore(c, [90 * 24]) : source(p, c)), window);
    expect(r.warnings.join(" ")).not.toMatch(/waited more than 90 days/);
  });
  it("has no answer when no commits shipped", () => {
    const r = analyseDeployments(all, [], () => [], window);
    expect(r.leadTime.medianHours).toBeUndefined();
    expect(r.leadTime.p90Hours).toBeUndefined();
  });
});

describe("change failure rate", () => {
  it("counts deployments that an incident names", () => {
    const r = analyseDeployments(all, [inc("i1", "2026-02-10T13:00:00Z", "2026-02-10T15:00:00Z", "D2"), inc("i2", "2026-02-25T13:00:00Z", "2026-02-25T14:00:00Z", "D4")], source, window);
    expect(r.changeFailure).toEqual({ failed: 2, total: 5, rate: 0.4 });
  });
  it("counts a deployment once however many incidents it caused", () => {
    const r = analyseDeployments(all, [inc("i1", "2026-02-10T13:00:00Z", null, "D2"), inc("i2", "2026-02-10T14:00:00Z", null, "D2")], source, window);
    expect(r.changeFailure.failed).toBe(1);
  });
  it("ignores an incident caused by a deployment outside the window", () => {
    const r = analyseDeployments(all, [inc("i1", "2026-01-21T13:00:00Z", "2026-01-21T14:00:00Z", "D0")], source, window);
    expect(r.changeFailure.failed).toBe(0);
  });
  it("is zero when the incident list is empty", () => {
    expect(analyseDeployments(all, [], source, window).changeFailure.rate).toBe(0);
  });
  it("is unknown, not zero, when there is no incident list", () => {
    const r = analyseDeployments(all, undefined, source, window);
    expect(r.changeFailure.rate).toBeUndefined();
    expect(r.recovery.medianHours).toBeUndefined();
    expect(r.warnings.join(" ")).toMatch(/unknown, not zero/);
  });
  it("reports an incident that names a deployment that does not exist", () => {
    const r = analyseDeployments(all, [inc("i1", "2026-02-10T13:00:00Z", null, "D99")], source, window);
    expect(r.problems.join(" ")).toMatch(/incident i1 names deployment "D99"/);
  });
  it("warns when incidents are not linked to a deployment", () => {
    const r = analyseDeployments(all, [inc("i1", "2026-02-10T13:00:00Z", "2026-02-10T14:00:00Z")], source, window);
    expect(r.warnings.join(" ")).toMatch(/1 incidents have no causedBy/);
  });
  it("reports duplicate deployment names", () => {
    const r = analyseDeployments([D0, D1, { ...D2, name: "D1" }], [], source, window);
    expect(r.problems.join(" ")).toMatch(/two deployments are called "D1"/);
  });
});

describe("recovery time", () => {
  const incidents = [
    inc("a", "2026-02-02T00:00:00Z", "2026-02-02T02:00:00Z"),
    inc("b", "2026-02-12T00:00:00Z", "2026-02-12T06:00:00Z"),
    inc("c", "2026-02-15T00:00:00Z", null),
    inc("old", "2026-01-01T00:00:00Z", "2026-01-05T00:00:00Z"),
  ];
  it("takes the median of resolved incidents that started in the window", () => {
    const r = analyseDeployments(all, incidents, source, window);
    expect(r.recovery.resolved).toBe(2);
    expect(r.recovery.medianHours).toBe(4);
  });
  it("counts open incidents separately and warns that they flatter the number", () => {
    const r = analyseDeployments(all, incidents, source, window);
    expect(r.recovery.open).toBe(1);
    expect(r.warnings.join(" ")).toMatch(/still open/);
  });
});

describe("small samples", () => {
  it("warns below five deployments", () => {
    const r = analyseDeployments([D0, D1, D2, D3], [], source, window);
    expect(r.warnings.join(" ")).toMatch(/only 3 deployments/);
  });
  it("warns at four", () => {
    const r = analyseDeployments([D0, D1, D2, D3, D4], [], source, window);
    expect(r.warnings.join(" ")).toMatch(/only 4 deployments/);
  });
  it("does not warn at five", () => {
    const r = analyseDeployments(all, [], source, window);
    expect(r.warnings.join(" ")).not.toMatch(/only \d+ deployments/);
  });
});
