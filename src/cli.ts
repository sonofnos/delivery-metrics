#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyse, type Analysis } from "./analysis.js";
import { commitTimes, deploymentsFromTags } from "./git.js";
import { loadDeployments, loadIncidents, loadPullRequests } from "./input.js";
import { renderReport } from "./report.js";
import { parseSpan } from "./stats.js";
import { checkTargets, loadTargets, passes } from "./targets.js";
import type { Deployment } from "./types.js";

const USAGE = `delivery-metrics <command>

  report  [inputs] [--json] [--out file]
  check   [inputs] --targets targets.json [--allow-no-data]

inputs
  --repo <dir>          git repository to read deployments from (default .)
  --tags <glob>         tags that mark a deployment, for example 'v*' (default v*)
  --deployments <file>  use this list of deployments instead of tags
  --incidents <file>    incident list, see docs/INPUTS.md
  --prs <file>          output of gh pr list, see docs/INPUTS.md
  --no-git              skip deployments, read pull requests only
  --since <span>        window length such as 90d, 12w (default 90d)
  --now <iso date>      end of the window (default now), for repeatable runs
  --size-limit <n>      lines changed above which a pull request is oversized (default 400)
  --stale-days <n>      days after which an open pull request is stale (default 14)
`;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`${name} needs a value`);
  return v;
}

function num(args: string[], name: string, fallback: number): number {
  const v = flag(args, name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a number of zero or more`);
  return n;
}

function build(args: string[]): Analysis {
  const nowText = flag(args, "--now");
  const now = nowText ? new Date(nowText) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error(`--now: "${nowText}" is not a date`);
  const spanMs = parseSpan(flag(args, "--since") ?? "90d");
  const repo = resolve(flag(args, "--repo") ?? ".");
  const inputProblems: string[] = [];

  let deployments: Deployment[] | undefined;
  if (!args.includes("--no-git")) {
    const file = flag(args, "--deployments");
    if (file) {
      const loaded = loadDeployments(resolve(file), repo);
      deployments = loaded.deployments.sort((a, b) => a.at.getTime() - b.at.getTime());
      inputProblems.push(...loaded.problems);
    } else {
      deployments = deploymentsFromTags(repo, flag(args, "--tags") ?? "v*");
    }
    if (deployments.length === 0) inputProblems.push("no deployments were found, so nothing about shipping can be measured");
  }
  const incidents = flag(args, "--incidents");
  const prs = flag(args, "--prs");
  return analyse({
    now,
    spanMs,
    ...(deployments ? { deployments, commits: (p: Deployment, c: Deployment) => commitTimes(repo, p.sha, c.sha) } : {}),
    ...(incidents ? { incidents: loadIncidents(resolve(incidents)) } : {}),
    ...(prs ? { prs: loadPullRequests(resolve(prs)) } : {}),
    sizeLimit: num(args, "--size-limit", 400),
    staleDays: num(args, "--stale-days", 14),
    inputProblems,
  });
}

function main(argv: string[]): number {
  const [cmd, ...args] = argv;
  if (cmd === "report" || cmd === "check") {
    const a = build(args);
    let results;
    if (cmd === "check") {
      const t = flag(args, "--targets");
      if (!t) throw new Error("--targets is required for check");
      results = checkTargets(a, loadTargets(resolve(t)));
    }
    const text = args.includes("--json") ? JSON.stringify({ ...a, targets: results }, null, 2) : renderReport(a, results);
    const out = flag(args, "--out");
    if (out) writeFileSync(out, text + "\n");
    else console.log(text);
    if (results) return passes(results, args.includes("--allow-no-data")) ? 0 : 1;
    return 0;
  }
  console.error(USAGE);
  return cmd === undefined || cmd === "--help" ? 0 : 2;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(`error: ${(e as Error).message}`);
  process.exitCode = 2;
}
