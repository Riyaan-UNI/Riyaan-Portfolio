import { existsSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import type { APIRoute } from "astro";

export const prerender = false;

const UPLOADS_DIR = resolve(process.env.NOTES_UPLOADS_DIR ?? "data/notes-uploads");
const SAFE_FILENAME_RE = /^[a-f0-9-]+\.(png|jpg|jpeg|webp|gif)$/i;

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export const GET: APIRoute = async (context) => {
  const filename = context.params.filename ?? "";
  if (!SAFE_FILENAME_RE.test(filename)) {
    return new Response("Not found", { status: 404 });
  }

  const fullPath = resolve(UPLOADS_DIR, filename);
  if (!fullPath.startsWith(UPLOADS_DIR) || !existsSync(fullPath)) {
    return new Response("Not found", { status: 404 });
  }

  const contentType = MIME_BY_EXT[extname(filename).toLowerCase()] ?? "application/octet-stream";
  const bytes = readFileSync(fullPath);

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
