import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { APIRoute } from "astro";
import { put } from "@vercel/blob";
import { z } from "zod";
import { createNotePost, listNotesPosts } from "../../../db/repository";
import { getVoterId, requireAdmin } from "../../../server/auth";
import {
  checkSameOrigin,
  jsonResponse,
  readJsonBody,
  takeSharedRateLimit,
} from "../../../server/api";

export const prerender = false;

const ALLOWED_TAGS = ["devlog", "ship", "thought", "lab"] as const;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const UPLOADS_DIR = resolve(process.env.NOTES_UPLOADS_DIR ?? "data/notes-uploads");

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const createNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Write something before posting.")
    .max(600, "Keep posts under 600 characters."),
  author: z.string().trim().min(1).max(60).optional(),
  handle: z.string().trim().min(1).max(32).optional(),
  tag: z.enum(ALLOWED_TAGS).nullable().optional(),
});

class UploadValidationError extends Error {
  constructor(
    message: string,
    readonly status: 413 | 415,
  ) {
    super(message);
    this.name = "UploadValidationError";
  }
}

function matchesImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (ext === "png") {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
      && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
  }
  if (ext === "jpg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === "gif") {
    if (buf.length < 6) return false;
    const header = buf.subarray(0, 6).toString("ascii");
    return header === "GIF87a" || header === "GIF89a";
  }
  if (ext === "webp") {
    return buf.length >= 12
      && buf.subarray(0, 4).toString("ascii") === "RIFF"
      && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}

async function saveUploadedImage(file: File): Promise<string> {
  const ext = EXT_BY_MIME[file.type];
  if (!ext) {
    throw new UploadValidationError("Only PNG, JPEG, WebP, or GIF images are allowed.", 415);
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new UploadValidationError("Image must be 4 MB or smaller.", 413);
  }

  const filename = `${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesImageMagicBytes(buffer, ext)) {
    throw new UploadValidationError("Uploaded file does not match its declared image format.", 415);
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    if (process.env.VERCEL) {
      throw new Error("Image storage is not configured for this deployment.");
    }
    mkdirSync(UPLOADS_DIR, { recursive: true });
    writeFileSync(resolve(UPLOADS_DIR, filename), buffer);
    return `/api/notes/uploads/${filename}`;
  }
  const uploaded = await put(`notes/${filename}`, buffer, {
    access: "public",
    contentType: file.type,
    addRandomSuffix: false,
  });
  return uploaded.url;
}

export const GET: APIRoute = async (context) => {
  const voterId = getVoterId(context.cookies);
  const posts = await listNotesPosts(100, voterId);
  return jsonResponse({ posts }, 200, { "Cache-Control": "no-store" });
};

export const POST: APIRoute = async (context) => {
  const originError = checkSameOrigin(context);
  if (originError) return originError;

  const authError = await requireAdmin(context);
  if (authError) return authError;

  const rateError = await takeSharedRateLimit(context, "notes_post", 30, 10 * 60_000);
  if (rateError) return rateError;

  const contentType = context.request.headers.get("content-type") ?? "";
  let rawFields: Record<string, unknown>;
  let imageUrl: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await context.request.formData();
    } catch {
      return jsonResponse({ error: "Invalid multipart form data." }, 400);
    }

    const rawTag = String(formData.get("tag") ?? "").trim();
    const rawAuthor = String(formData.get("author") ?? "").trim();
    const rawHandle = String(formData.get("handle") ?? "").trim();
    rawFields = {
      content: String(formData.get("content") ?? ""),
      author: rawAuthor || undefined,
      handle: rawHandle || undefined,
      tag: rawTag || null,
    };

    const imageEntry = formData.get("image");
    if (imageEntry instanceof File && imageEntry.size > 0) {
      try {
        imageUrl = await saveUploadedImage(imageEntry);
      } catch (error) {
        if (error instanceof UploadValidationError) {
          return jsonResponse({ error: error.message }, error.status);
        }
        console.error("Failed to store uploaded note image", error);
        return jsonResponse(
          { error: "Image storage is unavailable right now. Please try again later." },
          500,
        );
      }
    }
  } else {
    let body: unknown;
    try {
      body = await readJsonBody(context.request);
    } catch (error) {
      const status = error instanceof RangeError ? 413 : 400;
      const message = error instanceof Error ? error.message : "Invalid JSON payload.";
      return jsonResponse({ error: message }, status);
    }
    rawFields = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  }

  const parsed = createNoteSchema.safeParse(rawFields);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check your note and try again.";
    return jsonResponse({ error: firstIssue }, 422);
  }

  const post = await createNotePost({ ...parsed.data, imageUrl });
  return jsonResponse({ post }, 201);
};
