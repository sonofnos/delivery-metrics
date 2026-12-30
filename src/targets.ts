import { readFileSync } from "node:fs";
import type { Analysis } from "./analysis.js";

/** every field is optional, and a field that is not set is not checked */
export interface Targets {
  deploymentsPerWeekMin?: number;
  leadTimeMedianHoursMax?: number;
  leadTimeP90HoursMax?: number;
  changeFailureRateMax?: number;
  recoveryMedianHoursMax?: number;
  prCycleMedianHoursMax?: number;
  prFirstReviewMedianHoursMax?: number;
  prUnreviewedShareMax?: number;
  prOversizedShareMax?: number;
  reviewTopShareMax?: number;
  stalePrsMax?: number;
}

export type TargetStatus = "ok" | "breach" | "nodata";

export interface TargetResult {
  target: keyof Targets;
  limit: number;
  actual?: number;
  status: TargetStatus;
}

type Pick = { dir: "max" | "min"; value: (a: Analysis) => number | undefined };

const PICKS: Record<keyof Targets, Pick> = {
  deploymentsPerWeekMin: { dir: "min", value: (a) => a.dora?.deployments.perWeek },
  leadTimeMedianHoursMax: { dir: "max", value: (a) => a.dora?.leadTime.medianHours },
  leadTimeP90HoursMax: { dir: "max", value: (a) => a.dora?.leadTime.p90Hours },
  changeFailureRateMax: { dir: "max", value: (a) => a.dora?.changeFailure.rate },
  recoveryMedianHoursMax: { dir: "max", value: (a) => a.dora?.recovery.medianHours },
  prCycleMedianHoursMax: { dir: "max", value: (a) => a.flow?.cycleMedianHours },
  prFirstReviewMedianHoursMax: { dir: "max", value: (a) => a.flow?.firstReviewMedianHours },
  prUnreviewedShareMax: { dir: "max", value: (a) => a.flow?.unreviewed.share },
  prOversizedShareMax: { dir: "max", value: (a) => a.flow?.oversized.share },
  reviewTopShareMax: { dir: "max", value: (a) => a.flow?.review.topShare },
  stalePrsMax: { dir: "max", value: (a) => a.flow?.stalePrs },
};

export function parseTargets(value: unknown, path = "targets"): Targets {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path}: expected a JSON object`);
  const out: Targets = {};
  for (const [k, v] of Object.entries(value)) {
    // a misspelt target that is quietly ignored is a check that never runs
    if (!(k in PICKS)) throw new Error(`${path}: unknown target "${k}"`);
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`${path}: ${k} must be a number of zero or more`);
    out[k as keyof Targets] = v;
  }
  return out;
}

export function loadTargets(path: string): Targets {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`cannot read ${path}: ${(e as Error).message}`);
  }
  return parseTargets(raw, path);
}

export function checkTargets(a: Analysis, targets: Targets): TargetResult[] {
  return (Object.keys(targets) as (keyof Targets)[]).map((target) => {
    const limit = targets[target]!;
    const pick = PICKS[target];
    const actual = pick.value(a);
    if (actual === undefined) return { target, limit, status: "nodata" as const };
    const ok = pick.dir === "max" ? actual <= limit : actual >= limit;
    return { target, limit, actual, status: ok ? ("ok" as const) : ("breach" as const) };
  });
}

/** no data fails unless the caller says otherwise, the same stance a release gate takes on missing evidence */
export function passes(results: TargetResult[], allowNoData: boolean): boolean {
  return results.every((r) => r.status === "ok" || (allowNoData && r.status === "nodata"));
}
