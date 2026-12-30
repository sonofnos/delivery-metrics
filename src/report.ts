import type { Analysis } from "./analysis.js";
import { fmtHours, fmtPct, round1 } from "./stats.js";
import type { TargetResult } from "./targets.js";

const day = (d: Date) => d.toISOString().slice(0, 10);

const LABELS: Record<string, string> = {
  deploymentsPerWeekMin: "deployments per week, at least",
  leadTimeMedianHoursMax: "lead time, median, hours",
  leadTimeP90HoursMax: "lead time, p90, hours",
  changeFailureRateMax: "change failure rate",
  recoveryMedianHoursMax: "recovery time, median, hours",
  prCycleMedianHoursMax: "pull request cycle time, median, hours",
  prFirstReviewMedianHoursMax: "time to first review, median, hours",
  prUnreviewedShareMax: "merged with no review from another person",
  prOversizedShareMax: "oversized pull requests",
  reviewTopShareMax: "share of reviews done by one person",
  stalePrsMax: "stale open pull requests",
};

export function renderReport(a: Analysis, targets?: TargetResult[]): string {
  const L: string[] = [];
  L.push(`# Delivery metrics, ${day(a.window.from)} to ${day(a.window.to)}`, "");

  if (a.dora) {
    const d = a.dora;
    L.push("## Shipping", "");
    L.push(`- Deployments: ${d.deployments.count} (${round1(d.deployments.perWeek)} a week)`);
    L.push(`- Lead time for a commit to reach production: median ${fmtHours(d.leadTime.medianHours)}, p90 ${fmtHours(d.leadTime.p90Hours)}, over ${d.leadTime.changes} commits`);
    L.push(
      d.changeFailure.rate === undefined
        ? "- Change failure rate: no data"
        : `- Change failure rate: ${fmtPct(d.changeFailure.rate)} (${d.changeFailure.failed} of ${d.changeFailure.total} deployments caused an incident)`,
    );
    L.push(
      d.recovery.medianHours === undefined
        ? `- Recovery time, median: no data${d.recovery.open ? `, ${d.recovery.open} incidents still open` : ""}`
        : `- Recovery time, median: ${fmtHours(d.recovery.medianHours)} over ${d.recovery.resolved} resolved incidents${d.recovery.open ? `, ${d.recovery.open} still open` : ""}`,
    );
    L.push("");
  }
  if (a.flow) {
    const f = a.flow;
    L.push("## Pull requests", "");
    L.push(`- Merged: ${f.merged}`);
    L.push(`- Cycle time, opened to merged, median: ${fmtHours(f.cycleMedianHours)}`);
    L.push(`- Time to first review from another person, median: ${fmtHours(f.firstReviewMedianHours)}`);
    L.push(`- Merged with no review from another person: ${f.unreviewed.count} (${fmtPct(f.unreviewed.share)})`);
    L.push(`- Oversized: ${f.oversized.count} (${fmtPct(f.oversized.share)})`);
    L.push(`- Reviews: ${f.review.reviews} from ${f.review.reviewers} people, the busiest reviewer did ${fmtPct(f.review.topShare)}`);
    L.push(`- Stale open pull requests: ${f.stalePrs}`);
    L.push("");
  }
  if (targets) {
    L.push("## Targets", "");
    for (const t of targets) {
      const label = LABELS[t.target] ?? t.target;
      const actual = t.actual === undefined ? "no data" : String(round1(t.actual * (t.target.includes("Share") || t.target.includes("Rate") ? 100 : 1)));
      const limit = t.target.includes("Share") || t.target.includes("Rate") ? `${round1(t.limit * 100)}%` : String(t.limit);
      L.push(`- ${t.status.toUpperCase().padEnd(6)} ${label}: ${actual}${t.target.includes("Share") || t.target.includes("Rate") ? "%" : ""} against ${limit}`);
    }
    L.push("");
  }
  const notes = [...a.problems.map((p) => `PROBLEM: ${p}`), ...(a.dora?.warnings ?? []), ...(a.flow?.warnings ?? [])];
  if (notes.length) {
    L.push("## Read this before you trust the numbers", "");
    for (const n of notes) L.push(`- ${n}`);
    L.push("");
  }
  return L.join("\n");
}
