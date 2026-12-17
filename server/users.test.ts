import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock mínimo de la base de datos: tabla en memoria con el mismo API de drizzle que usa users.ts.
const state: { rows: Record<string, unknown>[]; seq: number } = { rows: [], seq: 0 };
vi.mock("./db", () => ({ getDb: async () => buildDb() }));

function buildDb() {
  const api = {
    select: () => ({
      from: () => ({
        where: (w: any) => ({
          limit: async () => state.rows.filter(w.test),
          orderBy: async () => state.rows.filter(w.test),
          then: (res: any) => Promise.resolve(state.rows.filter(w.test)).then(res),
        }),
        orderBy: async () => state.rows,
      }),
    }),
    insert: () => ({
      values: (v: any) => ({
        returning: async () => {
          const row = { id: ++state.seq, sessionVersion: 0, active: true, mustChangePassword: false, ...v };
          state.rows.push(row);
          return [row];
        },
      }),
    }),
    update: () => ({
      set: (v: any) => ({
        where: (w: any) => ({
          returning: async () => {
            const r = state.rows.find(w.test);
            if (r) Object.assign(r, v);
            return r ? [r] : [];
          },
          then: (res: any) => {
            const r = state.rows.find(w.test);
            if (r) Object.assign(r, v);
            return Promise.resolve().then(res);
          },
        }),
      }),
    }),
    delete: () => ({
      where: async (w: any) => {
        state.rows = state.rows.filter(r => !w.test(r));
      },
    }),
  };
  return api as any;
}

// Traduce las condiciones eq/and de drizzle a un predicado simple sobre la fila.
vi.mock("drizzle-orm", async orig => {
  const o = await (orig as any)();
  const ops: any[] = [];
  const mk = (kind: string) => (col: any, val?: any) => {
    const key = col?.name ?? String(col);
    if (kind === "count") {
      ops.push({ kind, test: () => true });
      return { n: 0 } as any;
    }
    const pred: any = { kind, key, val, test: (r: any) => (val === undefined ? true : r[key] === val) };
    return pred;
  };
  return {
    ...o,
    eq: mk("eq"),
    ne: mk("ne"),
    and: (...ps: any[]) => ({ test: (r: any) => ps.every(p => p.test(r)) }),
    sql: () => ({ _sql: true }),
  };
});

const { createUser, deleteUser, resetUserPassword, updateUser } = await import("./users");

const admin = { id: 1, openId: "a", name: "Admin", email: "a@x.com", role: "admin", loginMethod: "password", teamRole: null, lastSignedIn: null, mustChangePassword: false };

beforeEach(() => {
  state.rows = [{ id: 1, openId: "a", name: "Admin", email: "a@x.com", role: "admin", active: true, sessionVersion: 0 }];
  state.seq = 1;
});

describe("gestión de usuarios", () => {
  it("rechaza contraseñas débiles (menos de 10 caracteres o sin letras y números)", async () => {
    await expect(createUser({ name: "Ana", email: "ana@x.com", role: "operador", password: "corta1" }, admin)).rejects.toThrow(/10 caracteres/);
    await expect(createUser({ name: "Ana", email: "ana@x.com", role: "operador", password: "sololetraslargo" }, admin)).rejects.toThrow(/10 caracteres/);
  });

  it("crea un usuario con contraseña temporal y cambio obligatorio al primer acceso", async () => {
    const u = await createUser({ name: "Ana", email: "ANA@x.com", role: "operador", password: "Orthotech2026!" }, admin);
    expect(u.email).toBe("ana@x.com");
    expect(u.mustChangePassword).toBe(true);
    expect(u.createdBy).toBe(1);
  });

  it("no permite duplicar correo", async () => {
    await createUser({ name: "Ana", email: "ana@x.com", role: "operador", password: "Orthotech2026!" }, admin);
    await expect(createUser({ name: "Otra", email: "ana@x.com", role: "operador", password: "Orthotech2026!" }, admin)).rejects.toThrow(/Ya existe/);
  });

  it("no deja que el administrador se quite su rol ni se bloquee", async () => {
    await expect(updateUser({ id: 1, role: "operador" }, admin)).rejects.toThrow(/tu propio rol/);
    await expect(updateUser({ id: 1, active: false }, admin)).rejects.toThrow(/tu propio acceso/);
  });

  it("no permite restablecer ni eliminar su propia cuenta desde aquí", async () => {
    await expect(resetUserPassword({ id: 1, password: "OtraClave2026!" }, admin)).rejects.toThrow(/Cambiar mi contraseña/);
    await expect(deleteUser({ id: 1 }, admin)).rejects.toThrow(/eliminarte/);
  });

  it("bloquear un usuario incrementa la versión de sesión (cierra sus sesiones)", async () => {
    const u = await createUser({ name: "Ana", email: "ana@x.com", role: "operador", password: "Orthotech2026!" }, admin);
    const upd = await updateUser({ id: u.id, active: false }, admin);
    expect(upd.active).toBe(false);
    expect((state.rows.find(r => r.id === u.id) as any).sessionVersion).not.toBe(0);
  });
});
