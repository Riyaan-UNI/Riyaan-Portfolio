import type { APIRoute } from "astro";
import { z } from "zod";
import { createNoteReply, deleteNoteReply } from "../../../../db/repository";
import { isAdminRequest, requireAdmin } from "../../../../server/auth";
import {
  checkSameOrigin,
  jsonResponse,
  readJsonBody,
  takeSharedRateLimit,
} from "../../../../server/api";

export const prerender = false;

const replySchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Write a reply first.")
    .max(400, "Keep replies under 400 characters."),
  author: z.string().trim().min(1).max(60).optional(),
  handle: z.string().trim().min(1).max(32).optional(),
});

function parseId(raw: string | undefined | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export const POST: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const rateError = await takeSharedRateLimit(context, "notes_reply", 30, 10 * 60_000);
  if (rateError) return rateError;

  const postId = parseId(context.params.id);
  if (!postId) return jsonResponse({ error: "Invalid post ID." }, 400);

  let body: unknown;
  try {
    body = await readJsonBody(context.request);
  } catch (error) {
    const status = error instanceof RangeError ? 413 : 400;
    const message = error instanceof Error ? error.message : "Invalid JSON payload.";
    return jsonResponse({ error: message }, status);
  }

  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check your reply and try again.";
    return jsonResponse({ error: firstIssue }, 422);
  }

  const isAdmin = await isAdminRequest(context.cookies);
  if (!isAdmin) {
    const claimedAuthor = parsed.data.author?.toLowerCase() ?? "";
    const claimedHandle = parsed.data.handle?.replace(/^@/, "").toLowerCase() ?? "";
    if (claimedAuthor === "p m riyaan" || claimedAuthor === "riyaan" || claimedHandle === "riyaan") {
      return jsonResponse({ error: "That name or handle is reserved for the site admin." }, 403);
    }
  }
  const reply = await createNoteReply({
    postId,
    content: parsed.data.content,
    author: parsed.data.author,
    handle: parsed.data.handle,
    isAdmin,
  });

  if (!reply) return jsonResponse({ error: "Parent post not found." }, 404);
  return jsonResponse({ reply }, 201);
};

export const DELETE: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const authError = await requireAdmin(context);
  if (authError) return authError;

  const postId = parseId(context.params.id);
  const replyId = parseId(new URL(context.request.url).searchParams.get("replyId"));
  if (!postId || !replyId) return jsonResponse({ error: "Invalid post or reply ID." }, 400);

  const deleted = await deleteNoteReply(postId, replyId);
  if (!deleted) return jsonResponse({ error: "Reply not found." }, 404);

  return jsonResponse({ deleted: true, replyId }, 200);
};
