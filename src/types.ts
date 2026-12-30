export interface Deployment {
  name: string;
  at: Date;
  /** full commit sha the deployment points at */
  sha: string;
}

export interface Incident {
  id: string;
  startedAt: Date;
  resolvedAt: Date | null;
  /** name of the deployment that caused it, when someone has worked that out */
  causedBy?: string;
}

export interface Review {
  reviewer: string;
  at: Date;
}

export interface PullRequest {
  number: number;
  author: string;
  authorIsBot: boolean;
  state: "open" | "merged" | "closed";
  createdAt: Date;
  mergedAt: Date | null;
  additions: number;
  deletions: number;
  reviews: Review[];
}

export interface Window {
  from: Date;
  to: Date;
}
