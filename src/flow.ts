import { hoursBetween, median } from "./stats.js";
import type { PullRequest, Window } from "./types.js";

export interface FlowOptions {
  window: Window;
  now: Date;
  /** lines changed (additions plus deletions) above which a pull request counts as oversized */
  sizeLimit: number;
  /** open pull requests older than this many days count as stale */
  staleDays: number;
  /** reviewers that are not people */
  botReviewers: string[];
}

export interface FlowResult {
  merged: number;
  cycleMedianHours?: number;
  firstReviewMedianHours?: number;
  unreviewed: { count: number; share?: number };
  oversized: { count: number; share?: number };
  review: { reviews: number; reviewers: number; topShare?: number };
  stalePrs: number;
  warnings: string[];
}

export const DEFAULT_BOT_REVIEWERS = ["copilot-pull-request-reviewer", "github-actions", "dependabot", "renovate"];

function isBot(name: string, bots: string[]): boolean {
  return name.endsWith("[bot]") || bots.includes(name);
}

/**
 * Team level only. The result has no per-person numbers on purpose: cycle time per author turns into a
 * leaderboard, people start splitting work to look fast, and the number stops meaning anything.
 */
export function analyseFlow(prs: PullRequest[], opts: FlowOptions): FlowResult {
  const people = prs.filter((p) => !p.authorIsBot && !isBot(p.author, opts.botReviewers));
  const merged = people.filter((p) => p.mergedAt && p.mergedAt >= opts.window.from && p.mergedAt <= opts.window.to);

  const cycle = merged.map((p) => hoursBetween(p.createdAt, p.mergedAt!));
  const firstReview: number[] = [];
  let unreviewed = 0;
  let oversized = 0;
  for (const p of merged) {
    const human = p.reviews
      .filter((r) => r.reviewer !== p.author && !isBot(r.reviewer, opts.botReviewers) && r.at >= p.createdAt)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (human.length === 0) unreviewed++;
    else firstReview.push(hoursBetween(p.createdAt, human[0]!.at));
    if (p.additions + p.deletions > opts.sizeLimit) oversized++;
  }

  const counts = new Map<string, number>();
  for (const p of merged) {
    for (const r of p.reviews) {
      if (r.reviewer === p.author || isBot(r.reviewer, opts.botReviewers)) continue;
      counts.set(r.reviewer, (counts.get(r.reviewer) ?? 0) + 1);
    }
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...counts.values());

  const staleCut = opts.now.getTime() - opts.staleDays * 86_400_000;
  const stale = people.filter((p) => p.state === "open" && p.createdAt.getTime() < staleCut).length;

  const warnings: string[] = [];
  if (merged.length < 5) warnings.push(`only ${merged.length} merged pull requests in the window, so these medians are a rough guide`);
  if (counts.size === 1 && total > 0) warnings.push("one person did all the reviews in the window");

  const result: FlowResult = {
    merged: merged.length,
    unreviewed: { count: unreviewed },
    oversized: { count: oversized },
    review: { reviews: total, reviewers: counts.size },
    stalePrs: stale,
    warnings,
  };
  const c = median(cycle);
  if (c !== undefined) result.cycleMedianHours = c;
  const f = median(firstReview);
  if (f !== undefined) result.firstReviewMedianHours = f;
  if (merged.length > 0) {
    result.unreviewed.share = unreviewed / merged.length;
    result.oversized.share = oversized / merged.length;
  }
  if (total > 0) result.review.topShare = top / total;
  return result;
}
