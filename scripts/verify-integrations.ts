import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getIntegrationHealth } from "@/lib/integration-health";

loadEnvFile(".env");
loadEnvFile(".env.local");

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

async function main() {
  const live = process.argv.includes("--live");
  const strict = process.argv.includes("--strict");
  const health = await getIntegrationHealth({ live });

  console.log(`Integration health (${health.mode})`);
  for (const check of health.checks) {
    const duration = check.durationMs === undefined ? "" : ` ${check.durationMs}ms`;
    console.log(`${symbolFor(check.status)} ${check.name}: ${check.status}${duration}`);
    console.log(`  ${check.detail}`);
  }

  const failed = health.checks.some((check) => check.status === "error" || (strict && check.status === "missing"));
  if (failed) process.exit(1);
}

function symbolFor(status: string) {
  if (status === "ok") return "OK";
  if (status === "missing") return "--";
  if (status === "skipped") return "SKIP";
  return "ERR";
}

function loadEnvFile(path: string) {
  const fullPath = resolve(process.cwd(), path);
  if (!existsSync(fullPath)) return;

  const lines = readFileSync(fullPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex === -1) continue;

    const key = trimmed.slice(0, equalsIndex).trim();
    const rawValue = trimmed.slice(equalsIndex + 1).trim();
    if (!key || process.env[key] !== undefined) continue;

    process.env[key] = stripQuotes(rawValue);
  }
}

function stripQuotes(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}
