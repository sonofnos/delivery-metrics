import { describe, expect, it } from "vitest";
import type { Analysis } from "../src/analysis.js";
import { checkTargets, parseTargets, passes } from "../src/targets.js";

const base: Analysis = {
  generatedAt: new Date("2026-03-01T00:00:00Z"),
  window: { from: new Date("2026-02-01T00:00:00Z"), to: new Date("2026-03-01T00:00:00Z") },
  problems: [],
  dora: {
    deployments: { count: 10, perWeek: 2.5 },
    leadTime: { changes: 30, medianHours: 20, p90Hours: 70, skippedNegative: 0 },
    changeFailure: { failed: 1, total: 10, rate: 0.1 },
    recovery: { resolved: 1, open: 0, medianHours: 3 },
    problems: [],
    warnings: [],
  },
  flow: {
    merged: 20,
    cycleMedianHours: 12,
    firstReviewMedianHours: 2,
    unreviewed: { count: 1, share: 0.05 },
    oversized: { count: 4, share: 0.2 },
    review: { reviews: 30, reviewers: 4, topShare: 0.4 },
    stalePrs: 1,
    warnings: [],
  },
};

describe("parseTargets", () => {
  it("rejects a target it does not know, so a typo cannot silently turn a check off", () => {
    expect(() => parseTargets({ leadTimeMedianHoursMaxx: 24 })).toThrow(/unknown target "leadTimeMedianHoursMaxx"/);
  });
  it("rejects values that are not numbers or are negative", () => {
    expect(() => parseTargets({ stalePrsMax: "3" })).toThrow(/must be a number/);
    expect(() => parseTargets({ stalePrsMax: -1 })).toThrow(/must be a number/);
  });
  it("rejects something that is not an object", () => {
    expect(() => parseTargets([])).toThrow(/expected a JSON object/);
  });
});

describe("checkTargets", () => {
  it("passes a maximum that is met, including exactly at the limit", () => {
    expect(checkTargets(base, { leadTimeMedianHoursMax: 20 })[0]!.status).toBe("ok");
    expect(checkTargets(base, { leadTimeMedianHoursMax: 19.9 })[0]!.status).toBe("breach");
  });
  it("treats deployment frequency as a minimum", () => {
    expect(checkTargets(base, { deploymentsPerWeekMin: 2.5 })[0]!.status).toBe("ok");
    expect(checkTargets(base, { deploymentsPerWeekMin: 3 })[0]!.status).toBe("breach");
  });
  it("checks each metric against its own number", () => {
    const rs = checkTargets(base, {
      changeFailureRateMax: 0.05,
      recoveryMedianHoursMax: 4,
      prCycleMedianHoursMax: 11,
      prFirstReviewMedianHoursMax: 2,
      prUnreviewedShareMax: 0.05,
      prOversizedShareMax: 0.1,
      reviewTopShareMax: 0.5,
      stalePrsMax: 0,
      leadTimeP90HoursMax: 70,
    });
    const status = Object.fromEntries(rs.map((r) => [r.target, r.status]));
    expect(status).toEqual({
      changeFailureRateMax: "breach",
      recoveryMedianHoursMax: "ok",
      prCycleMedianHoursMax: "breach",
      prFirstReviewMedianHoursMax: "ok",
      prUnreviewedShareMax: "ok",
      prOversizedShareMax: "breach",
      reviewTopShareMax: "ok",
      stalePrsMax: "breach",
      leadTimeP90HoursMax: "ok",
    });
  });
  it("reports no data when the metric was not collected", () => {
    const noFlow: Analysis = { ...base };
    delete noFlow.flow;
    expect(checkTargets(noFlow, { prCycleMedianHoursMax: 24 })[0]!.status).toBe("nodata");
  });
  it("reports no data when the number could not be worked out", () => {
    const a: Analysis = { ...base, dora: { ...base.dora!, changeFailure: { failed: 0, total: 10 } } };
    expect(checkTargets(a, { changeFailureRateMax: 0.2 })[0]!.status).toBe("nodata");
  });
});

describe("passes", () => {
  it("fails on a breach", () => {
    expect(passes([{ target: "stalePrsMax", limit: 0, actual: 1, status: "breach" }], true)).toBe(false);
  });
  it("fails on missing data unless told otherwise", () => {
    const rs = [{ target: "stalePrsMax" as const, limit: 0, status: "nodata" as const }];
    expect(passes(rs, false)).toBe(false);
    expect(passes(rs, true)).toBe(true);
  });
  it("passes when everything is ok", () => {
    expect(passes([{ target: "stalePrsMax", limit: 2, actual: 1, status: "ok" }], false)).toBe(true);
  });
});
