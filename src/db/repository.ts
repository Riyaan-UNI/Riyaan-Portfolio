import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";

const databasePath = resolve(process.env.PORTFOLIO_DB_PATH ?? "data/portfolio.db");
mkdirSync(dirname(databasePath), { recursive: true });

const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS guestbook_entries (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS notes_posts (
    id INTEGER PRIMARY KEY,
    author TEXT NOT NULL DEFAULT 'P M Riyaan',
    handle TEXT NOT NULL DEFAULT '@riyaan',
    content TEXT NOT NULL,
    tag TEXT,
    image_url TEXT,
    likes INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS note_replies (
    id INTEGER PRIMARY KEY,
    post_id INTEGER NOT NULL REFERENCES notes_posts(id) ON DELETE CASCADE,
    author TEXT NOT NULL DEFAULT 'Visitor',
    handle TEXT NOT NULL DEFAULT '@guest',
    content TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS notes_admin (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS note_likes (
    post_id INTEGER NOT NULL REFERENCES notes_posts(id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (post_id, voter_id)
  );
`);

// Safe migration for existing databases created before image_url was added.
const noteColumns = database.prepare("PRAGMA table_info(notes_posts)").all() as Array<{ name: string }>;
if (!noteColumns.some((col) => col.name === "image_url")) {
  database.exec("ALTER TABLE notes_posts ADD COLUMN image_url TEXT");
}

const existingNotes = database
  .prepare("SELECT COUNT(*) AS count FROM notes_posts")
  .get() as { count: number };

if (existingNotes.count === 0) {
  database
    .prepare(
      `INSERT INTO notes_posts (author, handle, content, tag, likes, pinned)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      "P M Riyaan",
      "@riyaan",
      "Shipped the live Notes feed — backed by SQLite so every post sticks around across reloads. Now supports image attachments, threaded replies, and admin-only posting/deleting.",
      "ship",
      0,
      1,
    );
}

export type GuestbookEntry = {
  id: number;
  name: string;
  message: string;
  createdAt: string;
};

export function saveContact(input: {
  name: string;
  email: string;
  message: string;
}): void {
  database
    .prepare(
      "INSERT INTO contact_messages (name, email, message) VALUES (@name, @email, @message)",
    )
    .run(input);
}

export function listGuestbookEntries(limit = 50): GuestbookEntry[] {
  return database
    .prepare(
      `SELECT id, name, message, created_at AS createdAt
       FROM guestbook_entries ORDER BY id DESC LIMIT ?`,
    )
    .all(limit) as GuestbookEntry[];
}

export function saveGuestbookEntry(input: {
  name: string;
  message: string;
}): GuestbookEntry {
  const result = database
    .prepare(
      "INSERT INTO guestbook_entries (name, message) VALUES (@name, @message)",
    )
    .run(input);
  const entry = database
    .prepare(
      `SELECT id, name, message, created_at AS createdAt
       FROM guestbook_entries WHERE id = ?`,
    )
    .get(result.lastInsertRowid) as GuestbookEntry | undefined;

  if (!entry) throw new Error("The new guestbook entry could not be read back.");
  return entry;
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

type RawReplyRow = {
  id: number;
  postId: number;
  author: string;
  handle: string;
  content: string;
  isAdmin: number;
  createdAt: string;
};

type RawNoteRow = {
  id: number;
  author: string;
  handle: string;
  content: string;
  tag: string | null;
  imageUrl: string | null;
  likes: number;
  pinned: number;
  createdAt: string;
};

function mapReplyRow(row: RawReplyRow): NoteReply {
  return {
    id: row.id,
    postId: row.postId,
    author: row.author,
    handle: row.handle,
    content: row.content,
    isAdmin: Boolean(row.isAdmin),
    createdAt: row.createdAt,
  };
}

function mapNoteRow(
  row: RawNoteRow,
  replies: NoteReply[] = [],
  likedByMe = false,
): NotePost {
  return {
    id: row.id,
    author: row.author,
    handle: row.handle,
    content: row.content,
    tag: row.tag,
    imageUrl: row.imageUrl ?? null,
    likes: row.likes,
    likedByMe,
    pinned: Boolean(row.pinned),
    createdAt: row.createdAt,
    replies,
  };
}

export function listNotesPosts(limit = 100, voterId?: string | null): NotePost[] {
  const rows = database
    .prepare(
      `SELECT id, author, handle, content, tag, image_url AS imageUrl, likes, pinned, created_at AS createdAt
       FROM notes_posts
       ORDER BY pinned DESC, id DESC
       LIMIT ?`,
    )
    .all(limit) as RawNoteRow[];

  if (rows.length === 0) return [];

  const postIds = rows.map((r) => r.id);
  const placeholders = postIds.map(() => "?").join(",");
  const replyRows = database
    .prepare(
      `SELECT id, post_id AS postId, author, handle, content, is_admin AS isAdmin, created_at AS createdAt
       FROM note_replies
       WHERE post_id IN (${placeholders})
       ORDER BY id ASC`,
    )
    .all(...postIds) as RawReplyRow[];

  const repliesByPost = new Map<number, NoteReply[]>();
  for (const r of replyRows) {
    const mapped = mapReplyRow(r);
    const list = repliesByPost.get(mapped.postId) ?? [];
    list.push(mapped);
    repliesByPost.set(mapped.postId, list);
  }

  const likedPostIds = new Set<number>();
  if (voterId) {
    const likeRows = database
      .prepare(
        `SELECT post_id AS postId FROM note_likes
         WHERE voter_id = ? AND post_id IN (${placeholders})`,
      )
      .all(voterId, ...postIds) as Array<{ postId: number }>;
    for (const lr of likeRows) likedPostIds.add(lr.postId);
  }

  return rows.map((row) =>
    mapNoteRow(row, repliesByPost.get(row.id) ?? [], likedPostIds.has(row.id)),
  );
}

export function createNotePost(input: {
  author?: string;
  handle?: string;
  content: string;
  tag?: string | null;
  imageUrl?: string | null;
}): NotePost {
  const author = input.author?.trim() || "P M Riyaan";
  const rawHandle = input.handle?.trim() || "@riyaan";
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  const tag = input.tag?.trim().toLowerCase() || null;
  const imageUrl = input.imageUrl?.trim() || null;

  const result = database
    .prepare(
      `INSERT INTO notes_posts (author, handle, content, tag, image_url)
       VALUES (@author, @handle, @content, @tag, @imageUrl)`,
    )
    .run({ author, handle, content: input.content.trim(), tag, imageUrl });

  const row = database
    .prepare(
      `SELECT id, author, handle, content, tag, image_url AS imageUrl, likes, pinned, created_at AS createdAt
       FROM notes_posts WHERE id = ?`,
    )
    .get(result.lastInsertRowid) as RawNoteRow | undefined;

  if (!row) throw new Error("The new note post could not be read back.");
  return mapNoteRow(row, [], false);
}

const toggleLikeTx = database.transaction(
  (postId: number, voterId: string): { liked: boolean } | null => {
    const exists = database.prepare("SELECT id FROM notes_posts WHERE id = ?").get(postId);
    if (!exists) return null;

    const already = database
      .prepare("SELECT 1 FROM note_likes WHERE post_id = ? AND voter_id = ?")
      .get(postId, voterId);

    if (already) {
      database
        .prepare("DELETE FROM note_likes WHERE post_id = ? AND voter_id = ?")
        .run(postId, voterId);
      database
        .prepare("UPDATE notes_posts SET likes = MAX(0, likes - 1) WHERE id = ?")
        .run(postId);
      return { liked: false };
    }

    database
      .prepare("INSERT INTO note_likes (post_id, voter_id) VALUES (?, ?)")
      .run(postId, voterId);
    database
      .prepare("UPDATE notes_posts SET likes = likes + 1 WHERE id = ?")
      .run(postId);
    return { liked: true };
  },
);

export function toggleNoteLike(
  id: number,
  voterId: string,
): { post: NotePost; liked: boolean } | null {
  const outcome = toggleLikeTx(id, voterId);
  if (!outcome) return null;

  const row = database
    .prepare(
      `SELECT id, author, handle, content, tag, image_url AS imageUrl, likes, pinned, created_at AS createdAt
       FROM notes_posts WHERE id = ?`,
    )
    .get(id) as RawNoteRow | undefined;
  if (!row) return null;

  const replies = (
    database
      .prepare(
        `SELECT id, post_id AS postId, author, handle, content, is_admin AS isAdmin, created_at AS createdAt
         FROM note_replies WHERE post_id = ? ORDER BY id ASC`,
      )
      .all(id) as RawReplyRow[]
  ).map(mapReplyRow);

  return {
    post: mapNoteRow(row, replies, outcome.liked),
    liked: outcome.liked,
  };
}

export function getNoteImageUrl(id: number): string | null {
  const row = database
    .prepare("SELECT image_url AS imageUrl FROM notes_posts WHERE id = ?")
    .get(id) as { imageUrl: string | null } | undefined;
  return row?.imageUrl ?? null;
}

export function deleteNotePost(id: number): boolean {
  const info = database
    .prepare("DELETE FROM notes_posts WHERE id = ?")
    .run(id);
  return info.changes > 0;
}

export function createNoteReply(input: {
  postId: number;
  author?: string;
  handle?: string;
  content: string;
  isAdmin?: boolean;
}): NoteReply | null {
  const exists = database
    .prepare("SELECT id FROM notes_posts WHERE id = ?")
    .get(input.postId);
  if (!exists) return null;

  const isAdmin = Boolean(input.isAdmin);
  const author = input.author?.trim() || (isAdmin ? "P M Riyaan" : "Visitor");
  const rawHandle = input.handle?.trim() || (isAdmin ? "@riyaan" : "@guest");
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;

  const result = database
    .prepare(
      `INSERT INTO note_replies (post_id, author, handle, content, is_admin)
       VALUES (@postId, @author, @handle, @content, @isAdmin)`,
    )
    .run({
      postId: input.postId,
      author,
      handle,
      content: input.content.trim(),
      isAdmin: isAdmin ? 1 : 0,
    });

  const row = database
    .prepare(
      `SELECT id, post_id AS postId, author, handle, content, is_admin AS isAdmin, created_at AS createdAt
       FROM note_replies WHERE id = ?`,
    )
    .get(result.lastInsertRowid) as RawReplyRow | undefined;

  return row ? mapReplyRow(row) : null;
}

export function deleteNoteReply(postId: number, replyId: number): boolean {
  const info = database
    .prepare("DELETE FROM note_replies WHERE id = ? AND post_id = ?")
    .run(replyId, postId);
  return info.changes > 0;
}

export function getStoredAdminPasswordHash(): string | null {
  const row = database
    .prepare("SELECT password_hash AS passwordHash FROM notes_admin WHERE id = 1")
    .get() as { passwordHash: string } | undefined;
  return row?.passwordHash ?? null;
}

export function saveStoredAdminPasswordHash(passwordHash: string): boolean {
  const info = database
    .prepare("INSERT OR IGNORE INTO notes_admin (id, password_hash) VALUES (1, ?)")
    .run(passwordHash);
  return info.changes > 0;
}
