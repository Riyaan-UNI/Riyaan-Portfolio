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
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const VOTER_COOKIE_NAME = "notes_voter_id";
const VOTER_TTL_SECONDS = 365 * 24 * 60 * 60;
const VOTER_ID_RE = /^[a-f0-9-]{16,64}$/i;

const ADMIN_CACHE_TTL_MS = 30_000;
let cachedStoredHash: string | null | undefined;
let cachedStoredHashAt = 0;
let cachedDerivedHash: string | null = null;
let cachedDerivedKey: string | null = null;

function getEnvAdminPassword(): string | null {
  const value = process.env.NOTES_ADMIN_PASSWORD ?? import.meta.env.NOTES_ADMIN_PASSWORD;
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return null;
}

async function getCachedStoredAdminPasswordHash(forceRefresh = false): Promise<string | null> {
  const now = Date.now();
  if (!forceRefresh && cachedStoredHash !== undefined && now - cachedStoredHashAt < ADMIN_CACHE_TTL_MS) {
    return cachedStoredHash;
  }
  const storedHash = await getStoredAdminPasswordHash();
  cachedStoredHash = storedHash;
  cachedStoredHashAt = now;
  return storedHash;
}

function deriveKeyFromMaterial(material: string): string {
  if (cachedDerivedHash === material && cachedDerivedKey) {
    return cachedDerivedKey;
  }
  const derived = createHmac("sha256", "notes-session-key").update(material).digest("hex");
  cachedDerivedHash = material;
  cachedDerivedKey = derived;
  return derived;
}

function resolveSigningSecret(storedHash: string | null): string | null {
  const configured = process.env.NOTES_SESSION_SECRET ?? import.meta.env.NOTES_SESSION_SECRET;
  if (typeof configured === "string" && configured.trim().length >= 16) {
    return configured.trim();
  }
  if (process.env.VERCEL) {
    return null;
  }
  const envPw = getEnvAdminPassword();
  if (envPw) {
    return deriveKeyFromMaterial(envPw);
  }
  if (storedHash) {
    return deriveKeyFromMaterial(storedHash);
  }
  return null;
}

function signPayloadWithSecret(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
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
  return getEnvAdminPassword() !== null || (await getCachedStoredAdminPasswordHash()) !== null;
}

export async function needsAdminSetup(): Promise<boolean> {
  return !(await isAdminConfigured());
}

export async function setupAdminPassword(password: string): Promise<boolean> {
  if (getEnvAdminPassword() !== null) return false;
  const hashed = hashPassword(password);
  const saved = await saveStoredAdminPasswordHash(hashed);
  if (saved) {
    cachedStoredHash = hashed;
    cachedStoredHashAt = Date.now();
    cachedDerivedHash = null;
    cachedDerivedKey = null;
  }
  return saved;
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const envPw = getEnvAdminPassword();
  if (envPw) {
    return safeEqual(candidate, envPw);
  }
  const storedHash = await getCachedStoredAdminPasswordHash();
  if (!storedHash) return false;
  return verifyPasswordHash(candidate, storedHash);
}

export async function createAdminSessionCookie(cookies: AstroCookies, isSecure: boolean): Promise<void> {
  const storedHash = getEnvAdminPassword() ? null : await getCachedStoredAdminPasswordHash();
  const secret = resolveSigningSecret(storedHash);
  if (!secret) {
    throw new Error("Admin authentication is not configured.");
  }
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${expiresAt}`;
  const sig = signPayloadWithSecret(payload, secret);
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

function verifySessionCookieWithSecret(cookies: AstroCookies, secret: string): boolean {
  const raw = cookies.get(COOKIE_NAME)?.value;
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 3) return false;
  const [role, expiresRaw, sig] = parts;
  if (role !== "admin") return false;
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expectedSig = signPayloadWithSecret(`${role}.${expiresRaw}`, secret);
  return safeEqual(sig, expectedSig);
}

export async function isAdminRequest(cookies: AstroCookies): Promise<boolean> {
  if (!cookies.get(COOKIE_NAME)?.value) return false;
  const storedHash = getEnvAdminPassword() ? null : await getCachedStoredAdminPasswordHash();
  const secret = resolveSigningSecret(storedHash);
  if (!secret) return false;
  return verifySessionCookieWithSecret(cookies, secret);
}

export async function requireAdmin(context: APIContext): Promise<Response | null> {
  const envPw = getEnvAdminPassword();
  const storedHash = envPw ? null : await getCachedStoredAdminPasswordHash();
  if (!envPw && !storedHash) {
    return new Response(
      JSON.stringify({
        error: "Create your admin password first using the setup bar on /notes/.",
      }),
      { status: 401, headers: { "Content-Type": "application/json; charset=utf-8" } },
    );
  }
  const secret = resolveSigningSecret(storedHash);
  if (!secret || !verifySessionCookieWithSecret(context.cookies, secret)) {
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
