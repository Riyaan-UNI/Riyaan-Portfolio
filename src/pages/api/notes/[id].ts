import { existsSync, unlinkSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { APIRoute } from "astro";
import { deleteNotePost, getNoteImageUrl, toggleNoteLike } from "../../../db/repository";
import { getOrCreateVoterId, requireAdmin } from "../../../server/auth";
import {
  checkSameOrigin,
  jsonResponse,
  takeRateLimit,
} from "../../../server/api";

export const prerender = false;

const UPLOADS_DIR = resolve(process.env.NOTES_UPLOADS_DIR ?? "data/notes-uploads");
const SAFE_FILENAME_RE = /^[a-f0-9-]+\.(png|jpg|jpeg|webp|gif)$/i;

function parseId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export const PATCH: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const rateError = takeRateLimit(context, "notes_like", 60, 10 * 60_000);
  if (rateError) return rateError;

  const id = parseId(context.params.id);
  if (!id) return jsonResponse({ error: "Invalid post ID." }, 400);

  const isSecure = new URL(context.request.url).protocol === "https:";
  const voterId = getOrCreateVoterId(context.cookies, isSecure);
  const result = toggleNoteLike(id, voterId);
  if (!result) return jsonResponse({ error: "Post not found." }, 404);

  return jsonResponse({ post: result.post, liked: result.liked }, 200);
};

export const DELETE: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const authError = requireAdmin(context);
  if (authError) return authError;

  const rateError = takeRateLimit(context, "notes_delete", 30, 10 * 60_000);
  if (rateError) return rateError;

  const id = parseId(context.params.id);
  if (!id) return jsonResponse({ error: "Invalid post ID." }, 400);

  const imageUrl = getNoteImageUrl(id);
  const deleted = deleteNotePost(id);
  if (!deleted) return jsonResponse({ error: "Post not found." }, 404);

  if (imageUrl?.startsWith("/api/notes/uploads/")) {
    const filename = basename(imageUrl);
    if (SAFE_FILENAME_RE.test(filename)) {
      const fullPath = resolve(UPLOADS_DIR, filename);
      if (fullPath.startsWith(UPLOADS_DIR) && existsSync(fullPath)) {
        try {
          unlinkSync(fullPath);
        } catch {}
      }
    }
  }

  return jsonResponse({ deleted: true, id }, 200);
};
