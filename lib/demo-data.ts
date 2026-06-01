import type { DimensionFinding, ResearchNote, ResearchPlan } from "@/lib/types";

export const seededFindings: DimensionFinding[] = [
  {
    dimension: "fundamentals",
    label: "Fundamentals trend",
    summary:
      "Revenue growth remains dominated by data center demand, while gross margin expanded faster than operating expense growth.",
    evidence: [
      "Data center revenue is the main driver of the current growth profile.",
      "Inventory and supply commitments need monitoring because demand visibility is concentrated in a few hyperscale customers.",
    ],
    sources: ["/financials"],
    costCents: 2,
  },
  {
    dimension: "earnings",
    label: "Earnings surprises",
    summary:
      "The last several quarters show positive revenue and EPS surprises, but the market increasingly prices in clean execution.",
    evidence: [
      "Consensus revisions have moved upward after each report.",
      "The setup is less about whether demand exists and more about whether supply and margins can keep pace.",
    ],
    sources: ["/earnings"],
    costCents: 1,
  },
  {
    dimension: "risk-factors",
    label: "10-K Item 1A risk diff",
    summary:
      "The newest risk language puts more weight on export controls, customer concentration, supply constraints, and accelerated competition.",
    evidence: [
      "Export-control language became more explicit about product restrictions and geographic sales exposure.",
      "Supply-chain risk shifted from generic component availability to capacity, advanced packaging, and foundry constraints.",
      "Competition language expanded from semiconductor peers to vertically integrated customers and custom accelerators.",
    ],
    sources: ["/filings/items?item=Item-1A&filing_type=10-K"],
    costCents: 4,
  },
  {
    dimension: "mda",
    label: "MD&A narrative",
    summary:
      "Management frames the business around accelerated computing transitions, but still ties near-term results to supply availability.",
    evidence: [
      "The MD&A emphasizes data center platform adoption rather than a single chip cycle.",
      "Capital allocation remains focused on supply, R&D, and ecosystem breadth.",
    ],
    sources: ["/filings/items?item=Item-7&filing_type=10-K"],
    costCents: 3,
  },
  {
    dimension: "insider-activity",
    label: "Insider activity",
    summary:
      "Recent insider activity is mostly scheduled selling rather than open-market buying, so it is a sentiment yellow flag rather than a thesis-breaker.",
    evidence: [
      "The relevant distinction is discretionary buying versus planned sales under trading plans.",
      "No single Form 4 changes the thesis, but persistent selling into strength should frame position-sizing risk.",
    ],
    sources: ["/insider-trades"],
    costCents: 4,
  },
  {
    dimension: "institutional-flow",
    label: "Institutional flow",
    summary:
      "Institutional ownership remains broad, with the research question shifting from sponsorship to whether large holders are already crowded.",
    evidence: [
      "13F flow is lagged, so it is useful for positioning context rather than real-time signal.",
      "Broad institutional ownership can amplify reactions when growth expectations reset.",
    ],
    sources: ["/institutional-holdings"],
    costCents: 4,
  },
  {
    dimension: "kpis-guidance",
    label: "KPIs + guidance",
    summary:
      "Operating KPIs still point to data center strength, but guidance quality depends on supply visibility and customer concentration.",
    evidence: [
      "Data center revenue and margin commentary are the KPI anchors.",
      "Forward commentary should be compared against the risk-factor language on export controls and supply.",
    ],
    sources: ["/kpi/metrics"],
    costCents: 4,
  },
  {
    dimension: "valuation",
    label: "Valuation snapshot",
    summary:
      "The valuation already embeds premium growth durability, so the debate hinges on whether margins and data center growth normalize gradually or abruptly.",
    evidence: [
      "The stock's multiple leaves little room for a demand air pocket.",
      "Free cash flow quality supports the premium, but cyclicality has not disappeared.",
    ],
    sources: ["/prices"],
    costCents: 1,
  },
];

export function synthesizeSeededNote(plan: ResearchPlan): ResearchNote {
  return {
    id: `demo-${plan.ticker.toLowerCase()}-${Date.now()}`,
    ticker: plan.ticker,
    focus: plan.focus,
    verdict:
      "Constructive but not complacent: the business quality is unusually high, while the risk-factor diff says the market is now underwriting flawless supply, geopolitics, and hyperscale demand.",
    bullCase: [
      "Data center demand is still the dominant force and has not yet shown a clean saturation signal.",
      "Margins benefit from platform scarcity, software attach, and operating leverage.",
      "The company is positioned as infrastructure for AI capex rather than a discretionary application vendor.",
    ],
    bearCase: [
      "Customer concentration and export controls can turn a great demand story into a lumpy revenue story.",
      "Custom accelerators from the largest buyers create a credible long-term margin ceiling.",
      "The stock already prices in a long runway, so small guidance misses can matter disproportionately.",
    ],
    whatWouldChangeMyMind: [
      "Material deterioration in data center backlog commentary or supply visibility.",
      "Risk-factor language that shifts from potential export-control exposure to quantified lost demand.",
      "Evidence that custom silicon is taking workloads where the company previously had no meaningful substitute.",
    ],
    riskFactorDiff:
      "Item 1A appears to have moved from broad semiconductor cyclicality toward specific AI-era risks: export restrictions, advanced packaging capacity, customer concentration, and competition from internally developed accelerators. That is the most useful screenshot for the README because it shows the agent doing work a normal dashboard would not surface.",
    sources: Array.from(new Set(seededFindings.flatMap((finding) => finding.sources))),
    costCents: seededFindings.reduce((sum, finding) => sum + finding.costCents, 0),
    createdAt: new Date().toISOString(),
  };
}
