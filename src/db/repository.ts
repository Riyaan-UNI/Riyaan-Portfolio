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
`);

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
