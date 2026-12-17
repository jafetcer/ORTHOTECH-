import { eq, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users } from "../drizzle/schema";

export type Db = NodePgDatabase<Record<string, never>>;

let _db: Db | null = null;

function createDb(url: string): Db {
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });
  pool.on("error", err => console.warn("[Database] idle client error:", err.message));
  return drizzle(pool);
}

/** Devuelve el cliente Drizzle/Postgres, o null si DATABASE_URL no está configurada. */
export async function getDb(): Promise<Db | null> {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return rows[0];
}

export async function touchUser(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, id));
}

/** Guarda la contraseña e invalida sesiones abiertas (sessionVersion + 1). */
export async function setUserPassword(id: number, passwordHash: string, opts?: { mustChange?: boolean }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db
    .update(users)
    .set({
      passwordHash,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      mustChangePassword: opts?.mustChange ?? false,
      updatedAt: new Date(),
    })
    .where(eq(users.id, id));
}
