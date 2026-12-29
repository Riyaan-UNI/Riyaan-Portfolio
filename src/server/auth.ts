import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { APIContext, AstroCookies } from "astro";
import {
  getStoredAdminPasswordHash,
  saveStoredAdminPasswordHash,
} from "../db/repository";

const COOKIE_NAME = "notes_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VOTER_COOKIE_NAME = "notes_voter_id";
const VOTER_TTL_SECONDS = 365 * 24 * 60 * 60;
const VOTER_ID_RE = /^[a-f0-9-]{16,64}$/i;

const devFallbackSecret = randomBytes(32).toString("hex");

function getEnvAdminPassword(): string | null {
  const value = process.env.NOTES_ADMIN_PASSWORD ?? import.meta.env.NOTES_ADMIN_PASSWORD;
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return null;
}

async function getSigningSecret(): Promise<string> {
  const configured = process.env.NOTES_SESSION_SECRET ?? import.meta.env.NOTES_SESSION_SECRET;
  if (typeof configured === "string" && configured.trim().length >= 16) {
    return configured.trim();
  }
  const envPw = getEnvAdminPassword();
  if (envPw) {
    return createHmac("sha256", "notes-session-key").update(envPw).digest("hex");
  }
  const storedHash = await getStoredAdminPasswordHash();
  if (storedHash) {
    return createHmac("sha256", "notes-session-key").update(storedHash).digest("hex");
  }
  return devFallbackSecret;
}

async function signPayload(payload: string): Promise<string> {
  return createHmac("sha256", await getSigningSecret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return timingSafeEqual(derived, keyBuf);
}

export async function isAdminConfigured(): Promise<boolean> {
  return getEnvAdminPassword() !== null || (await getStoredAdminPasswordHash()) !== null;
}

export async function needsAdminSetup(): Promise<boolean> {
  return !(await isAdminConfigured());
}

export async function setupAdminPassword(password: string): Promise<boolean> {
  if (await isAdminConfigured()) return false;
  const hashed = hashPassword(password);
  return await saveStoredAdminPasswordHash(hashed);
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const envPw = getEnvAdminPassword();
  if (envPw) {
    return safeEqual(candidate, envPw);
  }
  const storedHash = await getStoredAdminPasswordHash();
  if (!storedHash) return false;
  return verifyPasswordHash(candidate, storedHash);
}

export async function createAdminSessionCookie(cookies: AstroCookies, isSecure: boolean): Promise<void> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${expiresAt}`;
  const sig = await signPayload(payload);
  cookies.set(COOKIE_NAME, `${payload}.${sig}`, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearAdminSessionCookie(cookies: AstroCookies): void {
  cookies.delete(COOKIE_NAME, { path: "/" });
}

export async function isAdminRequest(cookies: AstroCookies): Promise<boolean> {
  const raw = cookies.get(COOKIE_NAME)?.value;
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 3) return false;
  const [role, expiresRaw, sig] = parts;
  if (role !== "admin") return false;
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expectedSig = await signPayload(`${role}.${expiresRaw}`);
  return safeEqual(sig, expectedSig);
}

export async function requireAdmin(context: APIContext): Promise<Response | null> {
  if (!(await isAdminConfigured())) {
    return new Response(
      JSON.stringify({
        error: "Create your admin password first using the setup bar on /notes/.",
      }),
      { status: 401, headers: { "Content-Type": "application/json; charset=utf-8" } },
    );
  }
  if (!(await isAdminRequest(context.cookies))) {
    return new Response(
      JSON.stringify({ error: "Admin sign-in required for this action." }),
      { status: 401, headers: { "Content-Type": "application/json; charset=utf-8" } },
    );
  }
  return null;
}

export function getVoterId(cookies: AstroCookies): string | null {
  const value = cookies.get(VOTER_COOKIE_NAME)?.value;
  if (value && VOTER_ID_RE.test(value)) return value;
  return null;
}

export function getOrCreateVoterId(cookies: AstroCookies, isSecure: boolean): string {
  const existing = getVoterId(cookies);
  if (existing) return existing;
  const fresh = randomBytes(16).toString("hex");
  cookies.set(VOTER_COOKIE_NAME, fresh, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    maxAge: VOTER_TTL_SECONDS,
  });
  return fresh;
}
