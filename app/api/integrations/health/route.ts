import { NextRequest, NextResponse } from "next/server";
import { getIntegrationHealth } from "@/lib/integration-health";

export async function GET(request: NextRequest) {
  const live = request.nextUrl.searchParams.get("live") === "1";
  const health = await getIntegrationHealth({ live });
  return NextResponse.json(health, { status: health.ok ? 200 : 207 });
}
