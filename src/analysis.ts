import { analyseDeployments, type CommitSource, type DoraResult } from "./dora.js";
import { analyseFlow, DEFAULT_BOT_REVIEWERS, type FlowResult } from "./flow.js";
import type { Deployment, Incident, PullRequest, Window } from "./types.js";

export interface Analysis {
  generatedAt: Date;
  window: Window;
  dora?: DoraResult;
  flow?: FlowResult;
  problems: string[];
}

export interface AnalysisInput {
  now: Date;
  spanMs: number;
  deployments?: Deployment[];
  incidents?: Incident[];
  commits?: CommitSource;
  prs?: PullRequest[];
  sizeLimit?: number;
  staleDays?: number;
  botReviewers?: string[];
  inputProblems?: string[];
}

export function analyse(input: AnalysisInput): Analysis {
  const window: Window = { from: new Date(input.now.getTime() - input.spanMs), to: input.now };
  const out: Analysis = { generatedAt: input.now, window, problems: [...(input.inputProblems ?? [])] };
  if (input.deployments) {
    if (!input.commits) throw new Error("deployments need a commit source");
    out.dora = analyseDeployments(input.deployments, input.incidents, input.commits, window);
    out.problems.push(...out.dora.problems);
  }
  if (input.prs) {
    out.flow = analyseFlow(input.prs, {
      window,
      now: input.now,
      sizeLimit: input.sizeLimit ?? 400,
      staleDays: input.staleDays ?? 14,
      botReviewers: input.botReviewers ?? DEFAULT_BOT_REVIEWERS,
    });
  }
  return out;
}
