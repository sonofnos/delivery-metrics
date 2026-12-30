import { describe, expect, it } from "vitest";
import { analyseFlow, DEFAULT_BOT_REVIEWERS, type FlowOptions } from "../src/flow.js";
import type { PullRequest } from "../src/types.js";

const t = (iso: string) => new Date(iso);
const opts: FlowOptions = {
  window: { from: t("2026-02-01T00:00:00Z"), to: t("2026-03-01T00:00:00Z") },
  now: t("2026-03-01T00:00:00Z"),
  sizeLimit: 400,
  staleDays: 14,
  botReviewers: DEFAULT_BOT_REVIEWERS,
};

let n = 0;
function pr(over: Partial<PullRequest> & { opened?: string; mergedHoursLater?: number | null; reviewAfterHours?: number[] } = {}): PullRequest {
  const { opened = "2026-02-10T10:00:00Z", mergedHoursLater = 10, reviewAfterHours, ...rest } = over;
  const createdAt = t(opened);
  const mergedAt = mergedHoursLater === null ? null : new Date(createdAt.getTime() + mergedHoursLater * 3_600_000);
  return {
    number: ++n,
    author: "ada",
    authorIsBot: false,
    state: mergedAt ? "merged" : "open",
    createdAt,
    mergedAt,
    additions: 10,
    deletions: 5,
    reviews: (reviewAfterHours ?? [2]).map((h) => ({ reviewer: "bola", at: new Date(createdAt.getTime() + h * 3_600_000) })),
    ...rest,
  };
}

describe("cycle time and first review", () => {
  it("takes medians over merged pull requests", () => {
    const r = analyseFlow([pr({ mergedHoursLater: 4, reviewAfterHours: [1] }), pr({ mergedHoursLater: 10, reviewAfterHours: [2] }), pr({ mergedHoursLater: 100, reviewAfterHours: [9] })], opts);
    expect(r.merged).toBe(3);
    expect(r.cycleMedianHours).toBe(10);
    expect(r.firstReviewMedianHours).toBe(2);
  });
  it("uses the earliest review, whatever order they were listed in", () => {
    const r = analyseFlow([pr({ reviewAfterHours: [8, 3, 5] })], opts);
    expect(r.firstReviewMedianHours).toBe(3);
  });
  it("only counts pull requests merged inside the window", () => {
    const r = analyseFlow([pr(), pr({ opened: "2026-01-05T10:00:00Z" }), pr({ opened: "2026-03-05T10:00:00Z" })], opts);
    expect(r.merged).toBe(1);
  });
  it("leaves out pull requests that were closed without merging", () => {
    const r = analyseFlow([pr(), pr({ mergedHoursLater: null, state: "closed" })], opts);
    expect(r.merged).toBe(1);
  });
  it("has no answer, not zero, when nothing merged", () => {
    const r = analyseFlow([], opts);
    expect(r.cycleMedianHours).toBeUndefined();
    expect(r.unreviewed.share).toBeUndefined();
    expect(r.oversized.share).toBeUndefined();
    expect(r.review.topShare).toBeUndefined();
  });
});

describe("reviews by another person", () => {
  it("does not count the author reviewing their own pull request", () => {
    const own = pr({ reviews: [{ reviewer: "ada", at: t("2026-02-10T11:00:00Z") }] });
    const r = analyseFlow([own], opts);
    expect(r.unreviewed.count).toBe(1);
    expect(r.firstReviewMedianHours).toBeUndefined();
  });
  it("does not count a bot reviewer as a person", () => {
    const botReviewed = pr({ reviews: [{ reviewer: "copilot-pull-request-reviewer", at: t("2026-02-10T11:00:00Z") }] });
    expect(analyseFlow([botReviewed], opts).unreviewed.count).toBe(1);
    const suffix = pr({ reviews: [{ reviewer: "some-app[bot]", at: t("2026-02-10T11:00:00Z") }] });
    expect(analyseFlow([suffix], opts).unreviewed.count).toBe(1);
  });
  it("does not count a review dated before the pull request was opened", () => {
    const early = pr({ reviews: [{ reviewer: "bola", at: t("2026-02-10T09:00:00Z") }] });
    expect(analyseFlow([early], opts).unreviewed.count).toBe(1);
  });
  it("reports the share merged with nobody else looking", () => {
    const r = analyseFlow([pr(), pr({ reviews: [] }), pr({ reviews: [] }), pr()], opts);
    expect(r.unreviewed).toEqual({ count: 2, share: 0.5 });
  });
});

describe("size", () => {
  it("treats exactly the limit as fine and one line over as oversized", () => {
    const r = analyseFlow([pr({ additions: 300, deletions: 100 }), pr({ additions: 300, deletions: 101 })], opts);
    expect(r.oversized).toEqual({ count: 1, share: 0.5 });
  });
});

describe("review load", () => {
  it("reports the share of reviews done by the busiest reviewer, without naming them", () => {
    const at = t("2026-02-10T12:00:00Z");
    const prs = [
      pr({ reviews: [{ reviewer: "bola", at }] }),
      pr({ reviews: [{ reviewer: "bola", at }] }),
      pr({ reviews: [{ reviewer: "bola", at }, { reviewer: "chi", at }] }),
    ];
    const r = analyseFlow(prs, opts);
    expect(r.review).toEqual({ reviews: 4, reviewers: 2, topShare: 0.75 });
    expect(JSON.stringify(r)).not.toContain("bola");
  });
  it("warns when one person did every review", () => {
    expect(analyseFlow([pr(), pr()], opts).warnings.join(" ")).toMatch(/one person did all the reviews/);
  });
  it("does not count bot reviews towards the load", () => {
    const at = t("2026-02-10T12:00:00Z");
    const r = analyseFlow([pr({ reviews: [{ reviewer: "bola", at }, { reviewer: "copilot-pull-request-reviewer", at }] })], opts);
    expect(r.review.reviews).toBe(1);
  });
});

describe("bots as authors", () => {
  it("leaves out dependency bot pull requests everywhere", () => {
    const bot = pr({ author: "dependabot[bot]", reviews: [] });
    const flagged = pr({ authorIsBot: true, author: "some-app", reviews: [] });
    const r = analyseFlow([bot, flagged, pr()], opts);
    expect(r.merged).toBe(1);
    expect(r.unreviewed.count).toBe(0);
  });
});

describe("stale pull requests", () => {
  it("counts open pull requests older than the limit", () => {
    const old = pr({ opened: "2026-02-10T00:00:00Z", mergedHoursLater: null });
    const fresh = pr({ opened: "2026-02-25T00:00:00Z", mergedHoursLater: null });
    expect(analyseFlow([old, fresh], opts).stalePrs).toBe(1);
  });
  it("does not count one that is exactly at the limit", () => {
    const edge = pr({ opened: "2026-02-15T00:00:00Z", mergedHoursLater: null });
    expect(analyseFlow([edge], opts).stalePrs).toBe(0);
  });
  it("does not count merged pull requests", () => {
    expect(analyseFlow([pr({ opened: "2026-02-02T00:00:00Z" })], opts).stalePrs).toBe(0);
  });
});

describe("small samples", () => {
  it("warns below five merged pull requests", () => {
    expect(analyseFlow([pr(), pr()], opts).warnings.join(" ")).toMatch(/only 2 merged/);
  });
});
