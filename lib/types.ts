export type ResearchDimensionId =
  | "fundamentals"
  | "earnings"
  | "risk-factors"
  | "mda"
  | "insider-activity"
  | "institutional-flow"
  | "kpis-guidance"
  | "valuation";

export type ResearchDimension = {
  id: ResearchDimensionId;
  label: string;
  endpoint: string;
  why: string;
};

export type ResearchRequest = {
  ticker: string;
  focus?: string;
};

export type ResearchPlan = {
  ticker: string;
  focus: string;
  dimensions: ResearchDimension[];
  createdAt: string;
};

export type DimensionFinding = {
  dimension: ResearchDimensionId;
  label: string;
  summary: string;
  evidence: string[];
  sources: string[];
  costCents: number;
};

export type ResearchNote = {
  id: string;
  ticker: string;
  focus: string;
  markdown?: string;
  verdict: string;
  bullCase: string[];
  bearCase: string[];
  whatWouldChangeMyMind: string[];
  riskFactorDiff: string;
  sources: string[];
  costCents: number;
  createdAt: string;
};

export type ProgressEvent = {
  step: string;
  detail: string;
  percent: number;
  status?: "queued" | "running" | "waiting" | "success" | "error" | "skipped";
  primitive?: string;
  dimension?: ResearchDimensionId;
  timestamp?: string;
};
