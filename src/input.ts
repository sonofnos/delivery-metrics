import { readFileSync } from "node:fs";
import type { Deployment, Incident, PullRequest } from "./types.js";
import { resolveSha } from "./git.js";

function date(value: unknown, where: string): Date {
  if (typeof value !== "string") throw new Error(`${where}: expected a date string, got ${JSON.stringify(value)}`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`${where}: "${value}" is not a date`);
  return d;
}

/** GitHub writes a missing time as null, some exports write the zero time */
function optionalDate(value: unknown, where: string): Date | null {
  if (value === null || value === undefined) return null;
  const d = date(value, where);
  return d.getUTCFullYear() < 1971 ? null : d;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`cannot read ${path}: ${(e as Error).message}`);
  }
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${path}: expected a JSON array`);
  return value;
}

export function parseIncidents(value: unknown, path = "incidents"): Incident[] {
  const seen = new Set<string>();
  return list(value, path).map((raw, i) => {
    const o = raw as Record<string, unknown>;
    const where = `${path}[${i}]`;
    if (typeof o.id !== "string" || !o.id) throw new Error(`${where}: id is required`);
    if (seen.has(o.id)) throw new Error(`${where}: incident id "${o.id}" appears twice`);
    seen.add(o.id);
    const startedAt = date(o.startedAt, `${where}.startedAt`);
    const resolvedAt = optionalDate(o.resolvedAt, `${where}.resolvedAt`);
    if (resolvedAt && resolvedAt < startedAt) throw new Error(`${where}: resolved before it started`);
    const inc: Incident = { id: o.id, startedAt, resolvedAt };
    if (typeof o.causedBy === "string" && o.causedBy) inc.causedBy = o.causedBy;
    return inc;
  });
}

export function loadIncidents(path: string): Incident[] {
  return parseIncidents(readJson(path), path);
}

function login(v: unknown): { name: string; bot: boolean } {
  if (typeof v === "string") return { name: v, bot: false };
  const o = (v ?? {}) as Record<string, unknown>;
  return { name: typeof o.login === "string" ? o.login : "unknown", bot: o.is_bot === true };
}

/** reads the output of: gh pr list --state all --json number,state,author,createdAt,mergedAt,additions,deletions,reviews */
export function parsePullRequests(value: unknown, path = "prs"): PullRequest[] {
  return list(value, path).map((raw, i) => {
    const o = raw as Record<string, unknown>;
    const where = `${path}[${i}]`;
    if (typeof o.number !== "number") throw new Error(`${where}: number is required`);
    const a = login(o.author);
    const mergedAt = optionalDate(o.mergedAt, `${where}.mergedAt`);
    const state = mergedAt ? "merged" : String(o.state).toUpperCase() === "OPEN" ? "open" : "closed";
    const reviews = (Array.isArray(o.reviews) ? o.reviews : []).flatMap((r, j) => {
      const rr = r as Record<string, unknown>;
      // a pending review has not been submitted, so it is not a review yet
      const at = optionalDate(rr.submittedAt, `${where}.reviews[${j}].submittedAt`);
      return at ? [{ reviewer: login(rr.author).name, at }] : [];
    });
    return {
      number: o.number,
      author: a.name,
      authorIsBot: a.bot,
      state,
      createdAt: date(o.createdAt, `${where}.createdAt`),
      mergedAt,
      additions: typeof o.additions === "number" ? o.additions : 0,
      deletions: typeof o.deletions === "number" ? o.deletions : 0,
      reviews,
    } satisfies PullRequest;
  });
}

export function loadPullRequests(path: string): PullRequest[] {
  return parsePullRequests(readJson(path), path);
}

/** a deployments file for teams that do not tag: [{ "name": "2026-12-01 api", "at": "...", "ref": "<tag, branch or sha>" }] */
export function loadDeployments(path: string, repo: string): { deployments: Deployment[]; problems: string[] } {
  const problems: string[] = [];
  const deployments: Deployment[] = [];
  list(readJson(path), path).forEach((raw, i) => {
    const o = raw as Record<string, unknown>;
    const where = `${path}[${i}]`;
    if (typeof o.name !== "string" || typeof o.ref !== "string") throw new Error(`${where}: name and ref are required`);
    const at = date(o.at, `${where}.at`);
    const sha = resolveSha(repo, o.ref);
    if (!sha) problems.push(`deployment "${o.name}" points at "${o.ref}", which is not a commit in this repository`);
    else deployments.push({ name: o.name, at, sha });
  });
  return { deployments, problems };
}
