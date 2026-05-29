import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, validateJson } from "@/lib/api-errors";
import { getClientKey, rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  tokenId: z.string().min(1),
  publicAccessToken: z.string().min(1),
  status: z.enum(["approved", "rejected"]).default("approved"),
});

export async function POST(request: Request) {
  const limited = await rateLimit({
    key: getClientKey(request, "research:approve"),
    limit: 40,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const json = await readJson(request);
  if (!json.ok) return json.response;

  const parsed = validateJson(schema, json.data, "invalid_approval_request");
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const triggerApiUrl = process.env.NEXT_PUBLIC_TRIGGER_API_URL ?? "https://api.trigger.dev";
  const response = await fetch(`${triggerApiUrl}/api/v1/waitpoints/tokens/${body.tokenId}/complete`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${body.publicAccessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: {
        status: body.status,
        reviewer: "stock-research-ui",
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    return NextResponse.json(
      {
        error: "approval_failed",
        detail,
      },
      { status: response.status }
    );
  }

  return NextResponse.json({ ok: true });
}
