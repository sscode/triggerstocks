import { NextResponse } from "next/server";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

type RateLimitOptions = {
  key: string;
  limit: number;
  windowMs: number;
};

export async function rateLimit(options: RateLimitOptions) {
  if (redisConfigured()) {
    return redisRateLimit(options);
  }

  return localRateLimit(options);
}

function localRateLimit({ key, limit, windowMs }: RateLimitOptions) {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }

  bucket.count += 1;

  if (bucket.count <= limit) return null;

  const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
  return NextResponse.json(
    {
      error: "rate_limited",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}

export function getClientKey(request: Request, namespace: string) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip");
  const ip = forwardedFor || realIp || "local";
  return `${namespace}:${ip}`;
}

async function redisRateLimit({ key, limit, windowMs }: RateLimitOptions) {
  const windowSeconds = Math.ceil(windowMs / 1000);
  const redisKey = `rate-limit:${key}:${Math.floor(Date.now() / windowMs)}`;
  const count = await redisCommand<number>(["INCR", redisKey]);

  if (count === 1) {
    await redisCommand<"OK" | number>(["EXPIRE", redisKey, String(windowSeconds)]);
  }

  if (count <= limit) return null;

  const ttl = await redisCommand<number>(["TTL", redisKey]);
  const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
  return NextResponse.json(
    {
      error: "rate_limited",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}

async function redisCommand<T>(command: string[]) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    throw new Error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required for Redis rate limiting.");
  }

  const response = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([command]),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Redis rate-limit command failed: ${response.status}`);
  }

  const json = (await response.json()) as [{ result?: T; error?: string }];
  const first = json[0];
  if (first?.error) throw new Error(`Redis rate-limit command failed: ${first.error}`);
  return first?.result as T;
}

function redisConfigured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}
