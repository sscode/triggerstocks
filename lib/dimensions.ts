import type { ResearchDimension, ResearchDimensionId, ResearchPlan } from "@/lib/types";

export const ALL_DIMENSIONS: ResearchDimension[] = [
  {
    id: "fundamentals",
    label: "Fundamentals trend",
    endpoint: "/financials/income-statements + /financials/balance-sheets + /financials/cash-flow-statements",
    why: "Revenue, margin, cash generation, leverage, and share-count direction.",
  },
  {
    id: "earnings",
    label: "Earnings surprises",
    endpoint: "/earnings",
    why: "Recent beats or misses reveal whether consensus is lagging the business.",
  },
  {
    id: "risk-factors",
    label: "10-K Item 1A risk diff",
    endpoint: "/filings/items?item=Item-1A",
    why: "Year-over-year language changes are the sharpest source of non-obvious risk.",
  },
  {
    id: "mda",
    label: "MD&A narrative",
    endpoint: "/filings/items?item=Item-7",
    why: "Management's explanation of operating drivers and capital allocation.",
  },
  {
    id: "insider-activity",
    label: "Insider activity",
    endpoint: "/insider-trades",
    why: "Officer and director transactions can add useful sentiment context.",
  },
  {
    id: "institutional-flow",
    label: "Institutional flow",
    endpoint: "/institutional-holdings",
    why: "13F ownership shifts show whether large holders are accumulating or reducing.",
  },
  {
    id: "kpis-guidance",
    label: "KPIs + guidance",
    endpoint: "/kpi/metrics",
    why: "Company-specific operating metrics often explain the headline numbers.",
  },
  {
    id: "valuation",
    label: "Valuation snapshot",
    endpoint: "/prices",
    why: "The note needs current market context, not just business quality.",
  },
];

const focusMap: Record<string, ResearchDimensionId[]> = {
  margin: ["fundamentals", "mda", "risk-factors", "earnings", "valuation"],
  compression: ["fundamentals", "mda", "risk-factors", "earnings", "valuation"],
  ai: ["kpis-guidance", "mda", "risk-factors", "fundamentals", "valuation"],
  insider: ["insider-activity", "institutional-flow", "valuation", "risk-factors"],
  valuation: ["valuation", "fundamentals", "earnings", "mda", "risk-factors"],
  risk: ["risk-factors", "mda", "fundamentals", "institutional-flow"],
};

export function normalizeTicker(ticker: string) {
  return ticker.replace(/[^a-zA-Z.-]/g, "").toUpperCase().slice(0, 8);
}

export function createResearchPlan(ticker: string, focus = "quality of earnings") {
  const normalized = normalizeTicker(ticker) || "TICKER";
  const lowerFocus = focus.toLowerCase();
  const requested = Object.entries(focusMap).find(([term]) => lowerFocus.includes(term))?.[1];
  const prioritizedIds = requested ?? ["fundamentals", "earnings", "risk-factors", "mda", "valuation"];
  const selectedIds = [
    ...prioritizedIds,
    ...ALL_DIMENSIONS.map((dimension) => dimension.id).filter((id) => !prioritizedIds.includes(id)),
  ];
  const dimensions = selectedIds
    .map((id) => ALL_DIMENSIONS.find((dimension) => dimension.id === id))
    .filter(Boolean) as ResearchDimension[];

  return {
    ticker: normalized,
    focus,
    dimensions,
    createdAt: new Date().toISOString(),
  } satisfies ResearchPlan;
}
