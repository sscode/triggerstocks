import { ALL_DIMENSIONS } from "@/lib/dimensions";
import { fetchFinancialDataset } from "@/lib/financial-datasets";
import { saveNote, getNote } from "@/lib/note-store";
import { rateLimit } from "@/lib/rate-limit";
import { synthesizeSeededNote } from "@/lib/demo-data";
import { createResearchPlan } from "@/lib/dimensions";

export type IntegrationStatus = "ok" | "missing" | "skipped" | "error";

export type IntegrationCheck = {
  name: string;
  status: IntegrationStatus;
  detail: string;
  durationMs?: number;
};

type IntegrationHealthOptions = {
  live?: boolean;
};

export async function getIntegrationHealth(options: IntegrationHealthOptions = {}) {
  const checks = await Promise.all([
    checkTriggerConfig(),
    checkAnthropicConfig(),
    checkFinancialDatasets(options),
    checkNoteStorage(),
    checkRateLimit(),
  ]);

  return {
    ok: checks.every((check) => check.status === "ok" || check.status === "skipped"),
    mode: options.live ? "live" : "config",
    checks,
  };
}

async function checkTriggerConfig(): Promise<IntegrationCheck> {
  return timed("trigger.dev", async () => {
    const missing = missingEnv(["TRIGGER_SECRET_KEY", "TRIGGER_PROJECT_REF"]);
    if (missing.length) {
      return {
        status: "missing",
        detail: `Missing ${missing.join(", ")}. Demo mode remains available.`,
      };
    }

    return {
      status: "ok",
      detail: "Trigger.dev credentials are configured. Run `pnpm trigger:dev` to validate the worker connection.",
    };
  });
}

async function checkAnthropicConfig(): Promise<IntegrationCheck> {
  return timed("anthropic", async () => {
    if (!process.env.ANTHROPIC_API_KEY) {
      return {
        status: "missing",
        detail: "Missing ANTHROPIC_API_KEY. Synthesis falls back to seeded deterministic text.",
      };
    }

    return {
      status: "ok",
      detail: "ANTHROPIC_API_KEY is configured.",
    };
  });
}

async function checkFinancialDatasets({ live }: IntegrationHealthOptions): Promise<IntegrationCheck> {
  return timed("financialdatasets.ai", async () => {
    if (!process.env.FINANCIAL_DATASETS_API_KEY) {
      return {
        status: "missing",
        detail: "Missing FINANCIAL_DATASETS_API_KEY. Financial data tasks use seeded demo findings.",
      };
    }

    if (!live) {
      return {
        status: "ok",
        detail: "FINANCIAL_DATASETS_API_KEY is configured. Re-run with live validation to make a test API call.",
      };
    }

    const valuation = ALL_DIMENSIONS.find((dimension) => dimension.id === "valuation");
    if (!valuation) {
      return {
        status: "error",
        detail: "Valuation dimension is not registered.",
      };
    }

    const finding = await fetchFinancialDataset({
      ticker: "NVDA",
      focus: "integration validation",
      dimension: valuation,
    });

    return {
      status: "ok",
      detail: `Fetched ${finding.label} with ${finding.evidence.length} evidence item(s).`,
    };
  });
}

async function checkNoteStorage(): Promise<IntegrationCheck> {
  return timed("note storage", async () => {
    const note = synthesizeSeededNote(createResearchPlan("NVDA", "integration validation"));
    const saved = await saveNote({
      ...note,
      id: `health-${Date.now()}`,
    });
    const loaded = await getNote(saved.id);

    if (!loaded) {
      return {
        status: "error",
        detail: "Saved a health-check note but could not read it back.",
      };
    }

    const backend = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL ? "Postgres" : "local file";
    return {
      status: "ok",
      detail: `${backend} note storage can save and read notes.`,
    };
  });
}

async function checkRateLimit(): Promise<IntegrationCheck> {
  return timed("rate limiter", async () => {
    const response = await rateLimit({
      key: `health:${Date.now()}`,
      limit: 1,
      windowMs: 60_000,
    });

    if (response) {
      return {
        status: "error",
        detail: "First health-check rate-limit request was rejected.",
      };
    }

    const backend = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? "Redis" : "local memory";
    return {
      status: "ok",
      detail: `${backend} rate limiting accepted a health-check request.`,
    };
  });
}

async function timed(
  name: string,
  check: () => Promise<Omit<IntegrationCheck, "name" | "durationMs">>
): Promise<IntegrationCheck> {
  const startedAt = Date.now();

  try {
    const result = await check();
    return {
      name,
      durationMs: Date.now() - startedAt,
      ...result,
    };
  } catch (error) {
    return {
      name,
      status: "error",
      detail: error instanceof Error ? error.message : "Unknown integration error.",
      durationMs: Date.now() - startedAt,
    };
  }
}

function missingEnv(names: string[]) {
  return names.filter((name) => !process.env[name]);
}
