import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Client } from "@libsql/client";

const localDatabasePath = resolve(process.env.PORTFOLIO_DB_PATH ?? "data/portfolio.db");
if (!process.env.TURSO_DATABASE_URL) mkdirSync(dirname(localDatabasePath), { recursive: true });

const database: Client = createClient({
  url: process.env.TURSO_DATABASE_URL ?? `file:${localDatabasePath}`,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

let schemaReady: Promise<void> | null = null;

async function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await database.execute("PRAGMA foreign_keys = ON");
      await database.batch([
        `CREATE TABLE IF NOT EXISTS contact_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS guestbook_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS notes_posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          author TEXT NOT NULL DEFAULT 'P M Riyaan',
          handle TEXT NOT NULL DEFAULT '@riyaan',
          content TEXT NOT NULL,
          tag TEXT,
          image_url TEXT,
          likes INTEGER NOT NULL DEFAULT 0,
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS note_replies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          post_id INTEGER NOT NULL REFERENCES notes_posts(id) ON DELETE CASCADE,
          author TEXT NOT NULL DEFAULT 'Visitor',
          handle TEXT NOT NULL DEFAULT '@guest',
          content TEXT NOT NULL,
          is_admin INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS notes_admin (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS note_likes (
          post_id INTEGER NOT NULL REFERENCES notes_posts(id) ON DELETE CASCADE,
          voter_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          PRIMARY KEY (post_id, voter_id)
        )`,
        `CREATE TABLE IF NOT EXISTS rate_limits (
          bucket TEXT PRIMARY KEY,
          count INTEGER NOT NULL,
          reset_at INTEGER NOT NULL
        )`,
      ], "write");

      const noteColumns = await database.execute("PRAGMA table_info(notes_posts)");
      if (!noteColumns.rows.some((row) => row.name === "image_url")) {
        await database.execute("ALTER TABLE notes_posts ADD COLUMN image_url TEXT");
      }

      await database.execute(`
        INSERT INTO notes_posts (author, handle, content, tag, likes, pinned)
        SELECT 'P M Riyaan', '@riyaan',
          'Shipped the live Notes feed — backed by SQLite so every post sticks around across reloads. Now supports image attachments, threaded replies, and admin-only posting/deleting.',
          'ship', 0, 1
        WHERE NOT EXISTS (SELECT 1 FROM notes_posts)
      `);
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

function numeric(value: unknown): number {
  return typeof value === "bigint" ? Number(value) : Number(value ?? 0);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function nullableText(value: unknown): string | null {
  return value == null ? null : text(value);
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === 1n;
}

export type GuestbookEntry = {
  id: number;
  name: string;
  message: string;
  createdAt: string;
};

export async function saveContact(input: {
  name: string;
  email: string;
  message: string;
}): Promise<void> {
  await ensureSchema();
  await database.execute({
    sql: "INSERT INTO contact_messages (name, email, message) VALUES (?, ?, ?)",
    args: [input.name, input.email, input.message],
  });
}

export async function listGuestbookEntries(limit = 50): Promise<GuestbookEntry[]> {
  await ensureSchema();
  const result = await database.execute({
    sql: `SELECT id, name, message, created_at AS createdAt
      FROM guestbook_entries ORDER BY id DESC LIMIT ?`,
    args: [limit],
  });
  return result.rows.map((row) => ({
    id: numeric(row.id),
    name: text(row.name),
    message: text(row.message),
    createdAt: text(row.createdAt),
  }));
}

export async function saveGuestbookEntry(input: {
  name: string;
  message: string;
}): Promise<GuestbookEntry> {
  await ensureSchema();
  const result = await database.execute({
    sql: "INSERT INTO guestbook_entries (name, message) VALUES (?, ?) RETURNING id, name, message, created_at AS createdAt",
    args: [input.name, input.message],
  });
  const row = result.rows[0];
  if (!row) throw new Error("The new guestbook entry could not be read back.");
  return {
    id: numeric(row.id),
    name: text(row.name),
    message: text(row.message),
    createdAt: text(row.createdAt),
  };
}

export type NoteReply = {
  id: number;
  postId: number;
  author: string;
  handle: string;
  content: string;
  isAdmin: boolean;
  createdAt: string;
};

export type NotePost = {
  id: number;
  author: string;
  handle: string;
  content: string;
  tag: string | null;
  imageUrl: string | null;
  likes: number;
  likedByMe?: boolean;
  pinned: boolean;
  createdAt: string;
  replies: NoteReply[];
};

type RawNoteRow = {
  id: number | bigint;
  author: string;
  handle: string;
  content: string;
  tag: string | null;
  imageUrl: string | null;
  likes: number | bigint;
  pinned: number | bigint | boolean;
  createdAt: string;
};

type RawReplyRow = {
  id: number | bigint;
  postId: number | bigint;
  author: string;
  handle: string;
  content: string;
  isAdmin: number | bigint | boolean;
  createdAt: string;
};

function mapReplyRow(row: RawReplyRow): NoteReply {
  return {
    id: numeric(row.id),
    postId: numeric(row.postId),
    author: row.author,
    handle: row.handle,
    content: row.content,
    isAdmin: bool(row.isAdmin),
    createdAt: row.createdAt,
  };
}

function mapNoteRow(
  row: RawNoteRow,
  replies: NoteReply[] = [],
  likedByMe = false,
): NotePost {
  return {
    id: numeric(row.id),
    author: row.author,
    handle: row.handle,
    content: row.content,
    tag: row.tag,
    imageUrl: row.imageUrl ?? null,
    likes: numeric(row.likes),
    likedByMe,
    pinned: bool(row.pinned),
    createdAt: row.createdAt,
    replies,
  };
}

const NOTE_SELECT = `SELECT id, author, handle, content, tag,
  image_url AS imageUrl, likes, pinned, created_at AS createdAt
  FROM notes_posts`;
const REPLY_SELECT = `SELECT id, post_id AS postId, author, handle, content,
  is_admin AS isAdmin, created_at AS createdAt FROM note_replies`;

export async function listNotesPosts(limit = 100, voterId?: string | null): Promise<NotePost[]> {
  await ensureSchema();
  const result = await database.execute({
    sql: `${NOTE_SELECT} ORDER BY pinned DESC, id DESC LIMIT ?`,
    args: [limit],
  });
  const rows = result.rows as unknown as RawNoteRow[];
  if (rows.length === 0) return [];

  const postIds = rows.map((row) => numeric(row.id));
  const placeholders = postIds.map(() => "?").join(",");
  const replyResult = await database.execute({
    sql: `${REPLY_SELECT} WHERE post_id IN (${placeholders}) ORDER BY id ASC`,
    args: postIds,
  });
  const repliesByPost = new Map<number, NoteReply[]>();
  for (const row of replyResult.rows as unknown as RawReplyRow[]) {
    const reply = mapReplyRow(row);
    const replies = repliesByPost.get(reply.postId) ?? [];
    replies.push(reply);
    repliesByPost.set(reply.postId, replies);
  }

  const likedIds = new Set<number>();
  if (voterId) {
    const likedResult = await database.execute({
      sql: `SELECT post_id AS postId FROM note_likes
        WHERE voter_id = ? AND post_id IN (${placeholders})`,
      args: [voterId, ...postIds],
    });
    for (const row of likedResult.rows) likedIds.add(numeric(row.postId));
  }

  return rows.map((row) => mapNoteRow(
    row,
    repliesByPost.get(numeric(row.id)) ?? [],
    likedIds.has(numeric(row.id)),
  ));
}

export async function createNotePost(input: {
  author?: string;
  handle?: string;
  content: string;
  tag?: string | null;
  imageUrl?: string | null;
}): Promise<NotePost> {
  await ensureSchema();
  const author = input.author?.trim() || "P M Riyaan";
  const rawHandle = input.handle?.trim() || "@riyaan";
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  const tag = input.tag?.trim().toLowerCase() || null;
  const imageUrl = input.imageUrl?.trim() || null;
  const result = await database.execute({
    sql: `INSERT INTO notes_posts (author, handle, content, tag, image_url)
      VALUES (?, ?, ?, ?, ?) RETURNING id, author, handle, content, tag,
      image_url AS imageUrl, likes, pinned, created_at AS createdAt`,
    args: [author, handle, input.content.trim(), tag, imageUrl],
  });
  const row = result.rows[0] as unknown as RawNoteRow | undefined;
  if (!row) throw new Error("The new note post could not be read back.");
  return mapNoteRow(row);
}

export async function toggleNoteLike(
  id: number,
  voterId: string,
): Promise<{ post: NotePost; liked: boolean } | null> {
  await ensureSchema();
  const tx = await database.transaction("write");
  let liked: boolean;
  try {
    const post = await tx.execute({ sql: "SELECT id FROM notes_posts WHERE id = ?", args: [id] });
    if (!post.rows[0]) {
      await tx.rollback();
      return null;
    }
    const prior = await tx.execute({
      sql: "SELECT 1 FROM note_likes WHERE post_id = ? AND voter_id = ?",
      args: [id, voterId],
    });
    if (prior.rows[0]) {
      await tx.execute({ sql: "DELETE FROM note_likes WHERE post_id = ? AND voter_id = ?", args: [id, voterId] });
      await tx.execute({ sql: "UPDATE notes_posts SET likes = MAX(0, likes - 1) WHERE id = ?", args: [id] });
      liked = false;
    } else {
      await tx.execute({ sql: "INSERT INTO note_likes (post_id, voter_id) VALUES (?, ?)", args: [id, voterId] });
      await tx.execute({ sql: "UPDATE notes_posts SET likes = likes + 1 WHERE id = ?", args: [id] });
      liked = true;
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }

  const [postResult, replyResult] = await Promise.all([
    database.execute({ sql: `${NOTE_SELECT} WHERE id = ?`, args: [id] }),
    database.execute({ sql: `${REPLY_SELECT} WHERE post_id = ? ORDER BY id ASC`, args: [id] }),
  ]);
  const row = postResult.rows[0] as unknown as RawNoteRow | undefined;
  if (!row) return null;
  return {
    post: mapNoteRow(row, (replyResult.rows as unknown as RawReplyRow[]).map(mapReplyRow), liked),
    liked,
  };
}

export async function getNoteImageUrl(id: number): Promise<string | null> {
  await ensureSchema();
  const result = await database.execute({
    sql: "SELECT image_url AS imageUrl FROM notes_posts WHERE id = ?",
    args: [id],
  });
  return nullableText(result.rows[0]?.imageUrl);
}

export async function deleteNotePost(id: number): Promise<boolean> {
  await ensureSchema();
  const tx = await database.transaction("write");
  try {
    await tx.execute({ sql: "DELETE FROM note_replies WHERE post_id = ?", args: [id] });
    await tx.execute({ sql: "DELETE FROM note_likes WHERE post_id = ?", args: [id] });
    const result = await tx.execute({ sql: "DELETE FROM notes_posts WHERE id = ?", args: [id] });
    await tx.commit();
    return result.rowsAffected > 0;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function createNoteReply(input: {
  postId: number;
  author?: string;
  handle?: string;
  content: string;
  isAdmin?: boolean;
}): Promise<NoteReply | null> {
  await ensureSchema();
  const isAdmin = Boolean(input.isAdmin);
  const author = input.author?.trim() || (isAdmin ? "P M Riyaan" : "Visitor");
  const rawHandle = input.handle?.trim() || (isAdmin ? "@riyaan" : "@guest");
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  const result = await database.execute({
    sql: `INSERT INTO note_replies (post_id, author, handle, content, is_admin)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM notes_posts WHERE id = ?)
      RETURNING id, post_id AS postId, author, handle, content, is_admin AS isAdmin,
      created_at AS createdAt`,
    args: [input.postId, author, handle, input.content.trim(), isAdmin ? 1 : 0, input.postId],
  });
  const row = result.rows[0] as unknown as RawReplyRow | undefined;
  return row ? mapReplyRow(row) : null;
}

export async function deleteNoteReply(postId: number, replyId: number): Promise<boolean> {
  await ensureSchema();
  const result = await database.execute({
    sql: "DELETE FROM note_replies WHERE id = ? AND post_id = ?",
    args: [replyId, postId],
  });
  return result.rowsAffected > 0;
}

export async function getStoredAdminPasswordHash(): Promise<string | null> {
  await ensureSchema();
  const result = await database.execute("SELECT password_hash AS passwordHash FROM notes_admin WHERE id = 1");
  return nullableText(result.rows[0]?.passwordHash);
}

export async function saveStoredAdminPasswordHash(passwordHash: string): Promise<boolean> {
  await ensureSchema();
  const result = await database.execute({
    sql: "INSERT OR IGNORE INTO notes_admin (id, password_hash) VALUES (1, ?)",
    args: [passwordHash],
  });
  return result.rowsAffected > 0;
}

let lastRateLimitPrune = 0;

export async function consumeRateLimit(
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  await ensureSchema();
  const now = Date.now();
  const nextReset = now + windowMs;

  if (now - lastRateLimitPrune > 10 * 60_000) {
    lastRateLimitPrune = now;
    void database
      .execute({ sql: "DELETE FROM rate_limits WHERE reset_at <= ?", args: [now] })
      .catch(() => {});
  }

  const result = await database.execute({
    sql: `INSERT INTO rate_limits (bucket, count, reset_at)
      VALUES (?, 1, ?)
      ON CONFLICT(bucket) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
      RETURNING count, reset_at AS resetAt`,
    args: [bucket, nextReset, now, now, nextReset],
  });
  const row = result.rows[0];
  const count = numeric(row?.count ?? 1);
  const resetAt = numeric(row?.resetAt ?? nextReset);
  return {
    allowed: count <= limit,
    retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}
