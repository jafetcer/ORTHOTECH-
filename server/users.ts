import { TRPCError } from "@trpc/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { users } from "../drizzle/schema";
import { hashPassword, ROLES, type SessionUser } from "./auth";
import { getDb } from "./db";

/** Política de contraseña: mínimo 10 caracteres con al menos una letra y un número. */
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{10,}$/;
export const PASSWORD_RULE_MSG =
  "La contraseña debe tener al menos 10 caracteres e incluir letras y números";

export function validatePassword(pw: string): void {
  if (!PASSWORD_RULE.test(pw)) throw new TRPCError({ code: "BAD_REQUEST", message: PASSWORD_RULE_MSG });
}

async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de datos no disponible" });
  return d;
}

const publicFields = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  active: users.active,
  mustChangePassword: users.mustChangePassword,
  lastSignedIn: users.lastSignedIn,
  createdAt: users.createdAt,
  createdBy: users.createdBy,
};

export async function listUsers() {
  const d = await db();
  return d.select(publicFields).from(users).orderBy(users.id);
}

export async function createUser(
  input: { name: string; email: string; role: string; password: string },
  actor: SessionUser
) {
  validatePassword(input.password);
  const d = await db();
  const email = input.email.trim().toLowerCase();
  const exists = await d.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists.length) throw new TRPCError({ code: "CONFLICT", message: "Ya existe un usuario con ese correo" });
  const [row] = await d
    .insert(users)
    .values({
      openId: `u_${randomBytes(12).toString("hex")}`,
      name: input.name.trim(),
      email,
      loginMethod: "password",
      role: input.role,
      passwordHash: await hashPassword(input.password),
      mustChangePassword: true, // la persona crea su propia contraseña al primer acceso
      active: true,
      createdBy: actor.id,
    })
    .returning(publicFields);
  return row;
}

async function getById(id: number) {
  const d = await db();
  const rows = await d.select().from(users).where(eq(users.id, id)).limit(1);
  const u = rows[0];
  if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "Usuario no encontrado" });
  return u;
}

async function activeAdmins(excludeId?: number) {
  const d = await db();
  const where = excludeId
    ? and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, excludeId))
    : and(eq(users.role, "admin"), eq(users.active, true));
  const rows = await d.select({ n: sql<number>`count(*)::int` }).from(users).where(where);
  return rows[0]?.n ?? 0;
}

export async function updateUser(
  input: { id: number; name?: string; role?: string; active?: boolean },
  actor: SessionUser
) {
  const target = await getById(input.id);
  const d = await db();
  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.role !== undefined && input.role !== target.role) {
    if (target.id === actor.id) throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes cambiar tu propio rol" });
    if (target.role === "admin" && target.active && (await activeAdmins(target.id)) === 0)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Debe quedar al menos un administrador activo" });
    patch.role = input.role;
  }
  if (input.active !== undefined && input.active !== target.active) {
    if (target.id === actor.id) throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes bloquear tu propio acceso" });
    if (!input.active && target.role === "admin" && target.active && (await activeAdmins(target.id)) === 0)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Debe quedar al menos un administrador activo" });
    patch.active = input.active;
    patch.sessionVersion = sql`${users.sessionVersion} + 1` as never; // cierra sus sesiones abiertas
  }
  const [row] = await d.update(users).set(patch).where(eq(users.id, input.id)).returning(publicFields);
  return row;
}

export async function resetUserPassword(input: { id: number; password: string }, actor: SessionUser) {
  validatePassword(input.password);
  const target = await getById(input.id);
  if (target.id === actor.id)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Para tu propio acceso usa “Cambiar mi contraseña”" });
  const d = await db();
  await d
    .update(users)
    .set({
      passwordHash: await hashPassword(input.password),
      mustChangePassword: true,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, input.id));
  return { success: true } as const;
}

export async function deleteUser(input: { id: number }, actor: SessionUser) {
  const target = await getById(input.id);
  if (target.id === actor.id) throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes eliminarte a ti mismo" });
  if (target.role === "admin" && target.active && (await activeAdmins(target.id)) === 0)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Debe quedar al menos un administrador activo" });
  const d = await db();
  await d.delete(users).where(eq(users.id, input.id));
  return { success: true } as const;
}

export const userSchemas = {
  role: z.enum(ROLES),
};
