import { existsSync, unlinkSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { APIRoute } from "astro";
import { del } from "@vercel/blob";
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
  const result = await toggleNoteLike(id, voterId);
  if (!result) return jsonResponse({ error: "Post not found." }, 404);

  return jsonResponse({ post: result.post, liked: result.liked }, 200);
};

export const DELETE: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const authError = await requireAdmin(context);
  if (authError) return authError;

  const rateError = takeRateLimit(context, "notes_delete", 30, 10 * 60_000);
  if (rateError) return rateError;

  const id = parseId(context.params.id);
  if (!id) return jsonResponse({ error: "Invalid post ID." }, 400);

  const imageUrl = await getNoteImageUrl(id);
  const isLocalUpload = Boolean(imageUrl?.startsWith("/api/notes/uploads/"));

  // Delete remote Vercel Blob before removing the DB row so failures don't orphan the blob
  if (imageUrl && !isLocalUpload) {
    try {
      const parsed = new URL(imageUrl);
      if (parsed.protocol === "https:" && parsed.hostname.endsWith(".public.blob.vercel-storage.com")) {
        await del(imageUrl);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : "";
      const isMissingBlob = msg.includes("not found") || msg.includes("404");
      if (!isMissingBlob) {
        console.error("Failed to delete Vercel Blob for note", id, error);
        return jsonResponse({ error: "Could not delete the attached image. Please try again." }, 502);
      }
    }
  }

  const deleted = await deleteNotePost(id);
  if (!deleted) return jsonResponse({ error: "Post not found." }, 404);

  if (imageUrl && isLocalUpload) {
    try {
      const filename = basename(imageUrl);
      const fullPath = resolve(UPLOADS_DIR, filename);
      if (SAFE_FILENAME_RE.test(filename) && fullPath.startsWith(UPLOADS_DIR) && existsSync(fullPath)) {
        unlinkSync(fullPath);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") {
        console.error("Failed to delete local upload for note", id, error);
      }
    }
  }

  return jsonResponse({ deleted: true, id }, 200);
};
