import type { APIRoute } from "astro";
import { z } from "zod";
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  isAdminConfigured,
  isAdminRequest,
  needsAdminSetup,
  setupAdminPassword,
  verifyAdminPassword,
} from "../../../server/auth";
import {
  checkSameOrigin,
  jsonResponse,
  readJsonBody,
  takeSharedRateLimit,
} from "../../../server/api";

export const prerender = false;

const loginSchema = z.object({
  mode: z.enum(["login", "setup"]).optional(),
  password: z.string().min(1).max(200),
});

export const GET: APIRoute = async (context) => {
  return jsonResponse(
    {
      isAdmin: await isAdminRequest(context.cookies),
      configured: await isAdminConfigured(),
      needsSetup: await needsAdminSetup(),
    },
    200,
    { "Cache-Control": "no-store" },
  );
};

export const POST: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const rateError = await takeSharedRateLimit(context, "notes_auth", 15, 15 * 60_000);
  if (rateError) return rateError;

  let body: unknown;
  try {
    body = await readJsonBody(context.request);
  } catch (error) {
    const status = error instanceof RangeError ? 413 : 400;
    const message = error instanceof Error ? error.message : "Invalid JSON payload.";
    return jsonResponse({ error: message }, status);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonResponse({ error: "Enter a password." }, 422);
  }

  const isSecure = new URL(context.request.url).protocol === "https:";

  if (parsed.data.mode === "setup") {
    if (process.env.VERCEL) {
      return jsonResponse({ error: "Admin setup is disabled in production. Configure NOTES_ADMIN_PASSWORD instead." }, 403);
    }
    if (!(await needsAdminSetup())) {
      return jsonResponse({ error: "An admin password is already set. Sign in instead." }, 409);
    }
    if (parsed.data.password.length < 12) {
      return jsonResponse({ error: "Choose a password with at least 12 characters." }, 422);
    }
    const created = await setupAdminPassword(parsed.data.password);
    if (!created) {
      return jsonResponse({ error: "An admin password is already set." }, 409);
    }
    await createAdminSessionCookie(context.cookies, isSecure);
    return jsonResponse({ isAdmin: true, configured: true, needsSetup: false }, 201);
  }

  if (!(await isAdminConfigured())) {
    return jsonResponse({ error: "No admin password exists yet. Create one first." }, 400);
  }

  if (!(await verifyAdminPassword(parsed.data.password))) {
    return jsonResponse({ error: "Incorrect admin password." }, 401);
  }

  await createAdminSessionCookie(context.cookies, isSecure);
  return jsonResponse({ isAdmin: true, configured: true, needsSetup: false }, 200);
};

export const DELETE: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  clearAdminSessionCookie(context.cookies);
  return jsonResponse({ isAdmin: false }, 200);
};
