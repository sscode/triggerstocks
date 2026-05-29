import type { DimensionFinding, ResearchDimension } from "@/lib/types";

const baseUrl = "https://api.financialdatasets.ai";
const maxEvidenceLength = 900;

type FetchFinancialDataArgs = {
  ticker: string;
  focus: string;
  dimension: ResearchDimension;
};

type FetchedPayload = {
  url: URL;
  json: unknown;
};

export async function fetchFinancialDataset({
  ticker,
  focus,
  dimension,
}: FetchFinancialDataArgs): Promise<DimensionFinding> {
  const apiKey = process.env.FINANCIAL_DATASETS_API_KEY;

  if (!apiKey) {
    throw new Error("FINANCIAL_DATASETS_API_KEY is required for live financial data.");
  }

  const urls = buildFinancialDatasetsUrls(ticker, dimension);
  const payloads = await Promise.all(urls.map((url) => fetchJson(url, apiKey, dimension)));
  return normalizeDimensionFinding({ ticker, focus, dimension, payloads });
}

async function fetchJson(url: URL, apiKey: string, dimension: ResearchDimension): Promise<FetchedPayload> {
  const response = await fetch(url, {
    headers: {
      "X-API-KEY": apiKey,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Financial Datasets ${dimension.id} failed: ${response.status} ${url.pathname}`);
  }

  return {
    url,
    json: await response.json(),
  };
}

function buildFinancialDatasetsUrls(ticker: string, dimension: ResearchDimension) {
  const [latestFilingYear, priorFilingYear] = recentFilingYears();

  if (dimension.id === "fundamentals") {
    return [
      withParams("/financials/income-statements", { ticker, period: "annual", limit: "4" }),
      withParams("/financials/balance-sheets", { ticker, period: "annual", limit: "4" }),
      withParams("/financials/cash-flow-statements", { ticker, period: "annual", limit: "4" }),
    ];
  }

  if (dimension.id === "earnings") {
    return [withParams("/earnings", { ticker, limit: "8" })];
  }

  if (dimension.id === "risk-factors") {
    return [
      withParams("/filings/items", {
        ticker,
        filing_type: "10-K",
        item: "Item-1A",
        year: String(latestFilingYear),
      }),
      withParams("/filings/items", {
        ticker,
        filing_type: "10-K",
        item: "Item-1A",
        year: String(priorFilingYear),
      }),
    ];
  }

  if (dimension.id === "mda") {
    return [
      withParams("/filings/items", {
        ticker,
        filing_type: "10-K",
        item: "Item-7",
        year: String(latestFilingYear),
      }),
    ];
  }

  if (dimension.id === "insider-activity") {
    return [withParams("/insider-trades", { ticker, limit: "50" })];
  }

  if (dimension.id === "institutional-flow") {
    return [withParams("/institutional-holdings", { ticker, limit: "50" })];
  }

  if (dimension.id === "kpis-guidance") {
    return [withParams("/kpi/metrics", { ticker, period: "quarterly", limit: "20" })];
  }

  if (dimension.id === "valuation") {
    const { startDate, endDate } = trailingWindow(90);
    return [withParams("/prices", { ticker, interval: "day", start_date: startDate, end_date: endDate })];
  }

  return [withParams(dimension.endpoint, { ticker })];
}

function normalizeDimensionFinding({
  ticker,
  focus,
  dimension,
  payloads,
}: FetchFinancialDataArgs & { payloads: FetchedPayload[] }): DimensionFinding {
  const sources = payloads.map((payload) => payload.url.toString());
  const jsonTexts = payloads.map((payload) => JSON.stringify(payload.json));

  if (dimension.id === "fundamentals") {
    const income = firstRecord(payloads[0]?.json, "income_statements");
    const balance = firstRecord(payloads[1]?.json, "balance_sheets");
    const cashFlow = firstRecord(payloads[2]?.json, "cash_flow_statements");
    const evidence = [
      metricLine("Revenue", income, "revenue"),
      metricLine("Gross profit", income, "gross_profit"),
      metricLine("Net income", income, "net_income"),
      metricLine("Cash and equivalents", balance, "cash_and_equivalents"),
      metricLine("Total debt", balance, "total_debt"),
      metricLine("Free cash flow", cashFlow, "free_cash_flow"),
    ].filter(Boolean);

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} fundamentals loaded across income statement, balance sheet, and cash flow statement data.`,
    });
  }

  if (dimension.id === "earnings") {
    const earnings = records(payloads[0]?.json, "earnings").slice(0, 4);
    const evidence = earnings.map((earning) =>
      [
        valueFor(earning, "report_date", "date", "fiscal_period"),
        metricLine("EPS actual", earning, "eps_actual", "earnings_per_share"),
        metricLine("EPS estimate", earning, "eps_estimate", "earnings_per_share_estimate"),
        metricLine("Revenue actual", earning, "revenue_actual", "revenue"),
      ]
        .filter(Boolean)
        .join(" | ")
    );

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} earnings history loaded for recent surprise and guidance context.`,
    });
  }

  if (dimension.id === "risk-factors") {
    const latestText = filingItemText(payloads[0]?.json);
    const priorText = filingItemText(payloads[1]?.json);
    const evidence = [
      `Latest Item 1A excerpt: ${snippet(latestText)}`,
      `Prior Item 1A excerpt: ${snippet(priorText)}`,
      `Changed risk terms: ${changedRiskTerms(latestText, priorText).join(", ") || "no configured terms changed materially"}`,
    ];

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} Item 1A risk-factor language loaded for a year-over-year diff.`,
    });
  }

  if (dimension.id === "mda") {
    const text = filingItemText(payloads[0]?.json);
    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence: [`MD&A excerpt: ${snippet(text)}`],
      fallbackPayloads: jsonTexts,
      summary: `${ticker} MD&A narrative loaded for management commentary and operating drivers.`,
    });
  }

  if (dimension.id === "insider-activity") {
    const trades = records(payloads[0]?.json, "insider_trades").slice(0, 6);
    const evidence = trades.map((trade) =>
      [
        valueFor(trade, "filing_date", "transaction_date"),
        valueFor(trade, "name"),
        valueFor(trade, "title"),
        valueFor(trade, "transaction_type"),
        metricLine("Value", trade, "transaction_value"),
      ]
        .filter(Boolean)
        .join(" | ")
    );

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} insider activity loaded from recent Form 4 transactions.`,
    });
  }

  if (dimension.id === "institutional-flow") {
    const holdings = records(payloads[0]?.json, "institutional_holdings", "institutional-holdings", "holdings").slice(0, 6);
    const evidence = holdings.map((holding) =>
      [
        valueFor(holding, "report_period", "date"),
        valueFor(holding, "investor", "holder", "institution"),
        metricLine("Shares", holding, "shares"),
        metricLine("Market value", holding, "market_value"),
      ]
        .filter(Boolean)
        .join(" | ")
    );

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} institutional holdings loaded for 13F positioning context.`,
    });
  }

  if (dimension.id === "kpis-guidance") {
    const metrics = records(payloads[0]?.json, "kpi_metrics").slice(0, 8);
    const evidence = metrics.map((metric) =>
      [
        valueFor(metric, "period", "report_period"),
        valueFor(metric, "metric_name"),
        metricLine("Value", metric, "value"),
        metricLine("YoY change", metric, "yoy_change_pct"),
        valueFor(metric, "source_text"),
      ]
        .filter(Boolean)
        .join(" | ")
    );

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} operational KPIs loaded for company-specific driver analysis.`,
    });
  }

  if (dimension.id === "valuation") {
    const prices = records(payloads[0]?.json, "prices");
    const latest = prices.at(-1);
    const earliest = prices[0];
    const changePct = priceChangePct(earliest, latest);
    const evidence = [
      latest ? `Latest close: ${valueFor(latest, "close")} on ${valueFor(latest, "time", "date")}` : "",
      earliest ? `Window start close: ${valueFor(earliest, "close")} on ${valueFor(earliest, "time", "date")}` : "",
      changePct === null ? "" : `Trailing 90-day price change: ${changePct.toFixed(1)}%`,
    ].filter(Boolean);

    return finding({
      ticker,
      focus,
      dimension,
      sources,
      evidence,
      fallbackPayloads: jsonTexts,
      summary: `${ticker} price history loaded for valuation and market-context framing.`,
    });
  }

  return finding({
    ticker,
    focus,
    dimension,
    sources,
    evidence: [],
    fallbackPayloads: jsonTexts,
    summary: `Fetched ${dimension.label.toLowerCase()} for ${ticker} while researching ${focus}.`,
  });
}

function estimateCostCents(payloadSize: number) {
  return Math.max(1, Math.ceil(payloadSize / 4_000));
}

function finding({
  ticker,
  focus,
  dimension,
  sources,
  evidence,
  fallbackPayloads,
  summary,
}: {
  ticker: string;
  focus: string;
  dimension: ResearchDimension;
  sources: string[];
  evidence: string[];
  fallbackPayloads: string[];
  summary: string;
}): DimensionFinding {
  void ticker;
  void focus;

  const cleanEvidence = evidence.filter(Boolean).map((item) => truncate(item, maxEvidenceLength));
  const fallbackEvidence = fallbackPayloads.map((item) => truncate(item, maxEvidenceLength)).filter(Boolean);
  const finalEvidence = cleanEvidence.length ? cleanEvidence : fallbackEvidence;

  return {
    dimension: dimension.id,
    label: dimension.label,
    summary,
    evidence: finalEvidence,
    sources,
    costCents: estimateCostCents(fallbackPayloads.join("").length),
  };
}

function records(json: unknown, ...keys: string[]) {
  const record = asRecord(json);
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value.filter(isRecord);
  }

  if (Array.isArray(json)) return json.filter(isRecord);
  return [];
}

function firstRecord(json: unknown, key: string) {
  return records(json, key)[0];
}

function filingItemText(json: unknown) {
  const items = records(json, "items", "filing_items", "filings");
  const first = items[0] ?? asRecord(json);
  return String(valueFor(first, "text", "content", "item_text", "section_text") || "");
}

function valueFor(record: Record<string, unknown> | undefined, ...keys: string[]) {
  if (!record) return "";
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return formatValue(value);
  }
  return "";
}

function metricLine(label: string, record: Record<string, unknown> | undefined, ...keys: string[]) {
  const value = valueFor(record, ...keys);
  return value ? `${label}: ${value}` : "";
}

function formatValue(value: unknown) {
  if (typeof value === "number") {
    return Math.abs(value) >= 1_000 ? Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value) : String(value);
  }

  if (typeof value === "string") return value;
  if (typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function snippet(text: string) {
  return truncate(text.replace(/\s+/g, " ").trim(), maxEvidenceLength);
}

function truncate(text: string, length: number) {
  if (text.length <= length) return text;
  return `${text.slice(0, length - 1).trim()}...`;
}

function changedRiskTerms(latestText: string, priorText: string) {
  const terms = [
    "export control",
    "customer concentration",
    "supply constraint",
    "competition",
    "artificial intelligence",
    "cybersecurity",
    "geopolitical",
    "China",
    "Taiwan",
    "advanced packaging",
  ];
  const latest = latestText.toLowerCase();
  const prior = priorText.toLowerCase();

  return terms.filter((term) => latest.includes(term.toLowerCase()) && !prior.includes(term.toLowerCase()));
}

function priceChangePct(start: Record<string, unknown> | undefined, end: Record<string, unknown> | undefined) {
  const startClose = numericValue(start, "close");
  const endClose = numericValue(end, "close");
  if (!startClose || !endClose) return null;
  return ((endClose - startClose) / startClose) * 100;
}

function numericValue(record: Record<string, unknown> | undefined, key: string) {
  const value = record?.[key];
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function recentFilingYears() {
  const latestLikelyFiledYear = new Date().getUTCFullYear() - 1;
  return [latestLikelyFiledYear, latestLikelyFiledYear - 1] as const;
}

function trailingWindow(days: number) {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days);

  return {
    startDate: formatDate(start),
    endDate: formatDate(end),
  };
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function withParams(path: string, params: Record<string, string>) {
  const url = new URL(path, baseUrl);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url;
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
