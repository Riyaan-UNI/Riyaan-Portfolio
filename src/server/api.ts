import type { APIContext } from "astro";
import { consumeRateLimit } from "../db/repository";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const MAX_BODY_BYTES = 8 * 1024;
const buckets = new Map<string, { count: number; resetAt: number }>();
let lastCleanup = 0;

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

export function checkSameOrigin(context: APIContext): Response | null {
  const secFetchSite = context.request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return jsonResponse({ error: "Cross-site requests are not accepted." }, 403);
  }

  const origin = context.request.headers.get("origin");
  if (!origin) return null;

  try {
    if (new URL(origin).origin === new URL(context.request.url).origin) return null;
  } catch {
    return jsonResponse({ error: "Invalid request origin." }, 403);
  }
  return jsonResponse({ error: "Cross-origin requests are not accepted." }, 403);
}

export function takeRateLimit(
  context: APIContext,
  scope: string,
  limit: number,
  windowMs: number,
): Response | null {
  const now = Date.now();
  if (now - lastCleanup > 60_000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    lastCleanup = now;
  }

  const key = `${scope}:${context.clientAddress}`;
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (current.count >= limit) {
    return jsonResponse(
      { error: "Too many requests. Please try again in a little while." },
      429,
      { "Retry-After": String(Math.max(1, Math.ceil((current.resetAt - now) / 1000))) },
    );
  }
  current.count += 1;
  return null;
}

export async function takeSharedRateLimit(
  context: APIContext,
  scope: string,
  limit: number,
  windowMs: number,
): Promise<Response | null> {
  const bucket = `${scope}:${context.clientAddress}`;
  try {
    const result = await consumeRateLimit(bucket, limit, windowMs);
    if (!result.allowed) {
      return jsonResponse(
        { error: "Too many requests. Please try again in a little while." },
        429,
        { "Retry-After": String(result.retryAfterSec) },
      );
    }
    return null;
  } catch (error) {
    console.error("Shared rate limit check failed, falling back to in-memory:", scope, error);
    return takeRateLimit(context, scope, limit, windowMs);
  }
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim();
  if (contentType !== "application/json") {
    throw new TypeError("Send this form as application/json.");
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    throw new RangeError("The submitted data is too large.");
  }
  if (!request.body) throw new SyntaxError("The request body is empty.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new RangeError("The submitted data is too large.");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
