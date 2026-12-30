import { hoursBetween, median, percentile } from "./stats.js";
import type { Deployment, Incident, Window } from "./types.js";

export interface DoraResult {
  deployments: { count: number; perWeek: number };
  leadTime: { changes: number; medianHours?: number; p90Hours?: number; skippedNegative: number };
  changeFailure: { failed: number; total: number; rate?: number };
  recovery: { resolved: number; open: number; medianHours?: number };
  problems: string[];
  warnings: string[];
}

export type CommitSource = (prev: Deployment, cur: Deployment) => number[];

const FEW = 5;
/** a commit that waited longer than this is more likely a tagging pattern than a slow team */
const IMPLAUSIBLE_HOURS = 90 * 24;

/**
 * all must be every deployment the repository has, oldest first, so that the first deployment in the
 * window can still be measured from the one before it. incidents is undefined when nobody supplied a list,
 * which is different from an empty list: no list means we do not know, an empty list means nothing broke.
 */
export function analyseDeployments(
  all: Deployment[],
  incidents: Incident[] | undefined,
  commits: CommitSource,
  window: Window,
): DoraResult {
  const problems: string[] = [];
  const warnings: string[] = [];

  const names = new Set<string>();
  for (const d of all) {
    if (names.has(d.name)) problems.push(`two deployments are called "${d.name}", so incidents cannot be linked to either`);
    names.add(d.name);
  }

  const inWindow = all.filter((d) => d.at >= window.from && d.at <= window.to);
  const weeks = (window.to.getTime() - window.from.getTime()) / 604_800_000;

  const lead: number[] = [];
  let skippedNegative = 0;
  for (const d of inWindow) {
    const idx = all.indexOf(d);
    if (idx === 0) {
      warnings.push(`"${d.name}" is the first deployment, so there is nothing before it to measure lead time from`);
      continue;
    }
    for (const unix of commits(all[idx - 1]!, d)) {
      const h = hoursBetween(new Date(unix * 1000), d.at);
      if (h < 0) skippedNegative++;
      else lead.push(h);
    }
  }
  if (skippedNegative > 0) {
    warnings.push(`${skippedNegative} commits were dated after the deployment that shipped them (clock skew or a back-dated tag), and are left out of lead time`);
  }

  const ancient = lead.filter((h) => h > IMPLAUSIBLE_HOURS).length;
  if (ancient > 0) {
    warnings.push(
      `${ancient} commits waited more than 90 days for a deployment. That is usually tags that are not one line of releases (a hotfix branch, or the first tag after a long gap) and not a slow team, so check the tags before you trust lead time`,
    );
  }

  const result: DoraResult = {
    deployments: { count: inWindow.length, perWeek: weeks > 0 ? inWindow.length / weeks : 0 },
    leadTime: { changes: lead.length, skippedNegative },
    changeFailure: { failed: 0, total: inWindow.length },
    recovery: { resolved: 0, open: 0 },
    problems,
    warnings,
  };
  const md = median(lead);
  const p90 = percentile(lead, 90);
  if (md !== undefined) result.leadTime.medianHours = md;
  if (p90 !== undefined) result.leadTime.p90Hours = p90;

  if (incidents === undefined) {
    warnings.push("no incident list was supplied, so change failure rate and recovery time are unknown, not zero");
  } else {
    for (const inc of incidents) {
      if (inc.causedBy !== undefined && !names.has(inc.causedBy)) {
        problems.push(`incident ${inc.id} names deployment "${inc.causedBy}", which does not exist`);
      }
    }
    const blamed = new Set(incidents.flatMap((i) => (i.causedBy ? [i.causedBy] : [])));
    result.changeFailure.failed = inWindow.filter((d) => blamed.has(d.name)).length;
    if (inWindow.length > 0) result.changeFailure.rate = result.changeFailure.failed / inWindow.length;

    const started = incidents.filter((i) => i.startedAt >= window.from && i.startedAt <= window.to);
    const resolved = started.filter((i) => i.resolvedAt !== null);
    result.recovery.resolved = resolved.length;
    result.recovery.open = started.length - resolved.length;
    const mttr = median(resolved.map((i) => hoursBetween(i.startedAt, i.resolvedAt!)));
    if (mttr !== undefined) result.recovery.medianHours = mttr;

    const unlinked = started.filter((i) => !i.causedBy).length;
    if (unlinked > 0) {
      warnings.push(`${unlinked} incidents have no causedBy, so the change failure rate may be understated`);
    }
    if (result.recovery.open > 0) {
      warnings.push(`${result.recovery.open} incidents are still open and are left out of recovery time, which flatters it`);
    }
  }

  if (inWindow.length < FEW) {
    warnings.push(`only ${inWindow.length} deployments in the window, so treat the percentages and the p90 as a rough guide`);
  }
  return result;
}
