import bcrypt from "bcryptjs";
import { parse as parseCookieHeader } from "cookie";
import type { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getUserByEmail, touchUser } from "./db";

/** Usuario tal como lo ve el cliente (sin hash de contraseña). */
export type SessionUser = {
  id: number;
  openId: string;
  name: string | null;
  email: string | null;
  role: string;
  loginMethod: string | null;
  teamRole: string | null;
  lastSignedIn: Date | null;
  mustChangePassword: boolean;
};

export const ROLES = ["admin", "operador"] as const;
export type Role = (typeof ROLES)[number];
export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

function secretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET no está configurada (mínimo 32 caracteres)");
  }
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

// Hash descartable para igualar tiempos cuando el correo no existe.
let dummyHash: Promise<string> | null = null;
export function burnTime(plain: string): Promise<boolean> {
  dummyHash ??= bcrypt.hash("orthotech-dummy-password", 12);
  return dummyHash.then(h => bcrypt.compare(plain, h));
}

export async function createSessionToken(user: {
  id: number;
  email: string | null;
  sessionVersion?: number;
}): Promise<string> {
  return new SignJWT({ uid: user.id, email: user.email ?? "", pv: user.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + ONE_YEAR_MS) / 1000))
    .sign(secretKey());
}

const isProd = () => process.env.NODE_ENV === "production";

export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: isProd(),
    maxAge: ONE_YEAR_MS,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, path: "/", sameSite: "lax", secure: isProd() });
}

function readToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (header) {
    try {
      const value = parseCookieHeader(header)[COOKIE_NAME];
      if (value) return value;
    } catch {
      /* ignore malformed cookie header */
    }
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith("Bearer ")) return auth.slice(7).trim() || null;
  return null;
}

/** Verifica la cookie de sesión y carga el usuario vigente desde la base de datos. */
export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const token = readToken(req);
  if (!token) return null;
  let uid: number;
  let pv = 0;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    uid = Number(payload.uid);
    pv = Number(payload.pv ?? 0);
    if (!Number.isInteger(uid) || uid <= 0) return null;
  } catch {
    return null;
  }
  const db = await (await import("./db")).getDb();
  if (!db) return null;
  const { users } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  const rows = await db.select().from(users).where(eq(users.id, uid)).limit(1);
  const u = rows[0];
  // Sesión válida solo si el usuario existe, está activo, tiene rol válido y la contraseña no cambió.
  if (!u || !u.active || !isRole(u.role) || (u.sessionVersion ?? 0) !== pv) return null;
  return {
    id: u.id,
    openId: u.openId,
    name: u.name,
    email: u.email,
    role: u.role,
    loginMethod: u.loginMethod,
    teamRole: u.teamRole,
    lastSignedIn: u.lastSignedIn,
    mustChangePassword: u.mustChangePassword,
  };
}

/* ---------- límite simple de intentos de login (en memoria por instancia) ---------- */
const MAX_FAILS = 8;
const WINDOW_MS = 15 * 60 * 1000;
const fails = new Map<string, { n: number; at: number }>();

export function loginRateCheck(key: string) {
  const rec = fails.get(key);
  if (rec && Date.now() - rec.at < WINDOW_MS && rec.n >= MAX_FAILS) {
    const mins = Math.ceil((WINDOW_MS - (Date.now() - rec.at)) / 60000);
    return { ok: false as const, mins };
  }
  return { ok: true as const };
}
export function loginRateFail(key: string) {
  const rec = fails.get(key);
  if (!rec || Date.now() - rec.at >= WINDOW_MS) fails.set(key, { n: 1, at: Date.now() });
  else rec.n += 1;
  if (fails.size > 5000) fails.clear();
}
export function loginRateReset(key: string) {
  fails.delete(key);
}

export function clientIp(req: Request): string {
  const xf = req.headers["x-forwarded-for"];
  const first = (Array.isArray(xf) ? xf[0] : xf)?.split(",")[0]?.trim();
  return first || req.socket?.remoteAddress || "unknown";
}

export { getUserByEmail, touchUser };
