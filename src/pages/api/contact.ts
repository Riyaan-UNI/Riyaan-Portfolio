import type { APIRoute } from "astro";
import { z } from "zod";
import { saveContact } from "../../db/repository";
import {
  checkSameOrigin,
  jsonResponse,
  readJsonBody,
  takeSharedRateLimit,
} from "../../server/api";

export const prerender = false;

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(254).pipe(z.email()),
  message: z.string().trim().min(10).max(4000),
});

export const POST: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const rateError = await takeSharedRateLimit(context, "contact", 5, 15 * 60_000);
  if (rateError) return rateError;

  let body: unknown;
  try {
    body = await readJsonBody(context.request);
  } catch (error) {
    const status = error instanceof RangeError ? 413 : 400;
    const message = error instanceof Error ? error.message : "The request body is invalid.";
    return jsonResponse({ error: message }, status);
  }

  const result = contactSchema.safeParse(body);
  if (!result.success) {
    return jsonResponse(
      { error: "Check your name, email, and message, then try again." },
      422,
    );
  }

  await saveContact(result.data);
  return jsonResponse(
    { message: "Message saved. Thank you for taking the time to write." },
    201,
  );
};
