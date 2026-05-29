import { NextResponse } from "next/server";
import type { z } from "zod";

export async function readJson(request: Request) {
  try {
    return {
      ok: true as const,
      data: await request.json(),
    };
  } catch {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "invalid_json",
          detail: "Request body must be valid JSON.",
        },
        { status: 400 }
      ),
    };
  }
}

export function validateJson<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  data: unknown,
  error: string
) {
  const parsed = schema.safeParse(data);

  if (!parsed.success) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error,
          detail: parsed.error.flatten(),
        },
        { status: 400 }
      ),
    };
  }

  return {
    ok: true as const,
    data: parsed.data as z.infer<TSchema>,
  };
}
