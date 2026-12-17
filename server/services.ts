import { tokenizeQuery, tokenVariants, buildSearchText } from "./lib/normalize";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, like, or, sql, count, gte, lt } from "drizzle-orm";
import { getDb } from "./db";
import {
  inventory,
  inventoryMovements,
  orderItems,
  orders,
  products,
  settings,
  type Product,
} from "../drizzle/schema";

export const CATEGORIES = [
  "plate",
  "screw",
  "nail",
  "pin_wire",
  "instrument",
  "sterilization_box",
  "implant_other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<string, string> = {
  plate: "Placas",
  screw: "Tornillos",
  nail: "Clavos",
  pin_wire: "Agujas y clavos de Kirschner",
  instrument: "Instrumental",
  sterilization_box: "Cajas de esterilización",
  implant_other: "Otros implantes",
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  abierto: "En curso",
  cerrado: "Cerrado",
  enviado: "Enviado",
  recibido: "Recibido",
};

function normalizeCategory(c: string): Category {
  const v = (c || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((CATEGORIES as readonly string[]).includes(v)) return v as Category;
  if (v.startsWith("plate")) return "plate";
  if (v.startsWith("screw")) return "screw";
  if (v.startsWith("nail")) return "nail";
  if (v.startsWith("pin")) return "pin_wire";
  if (v.startsWith("instr") || v.startsWith("kit") || v.startsWith("power")) return "instrument";
  if (v.startsWith("ster") || v.startsWith("box")) return "sterilization_box";
  return "implant_other";
}

async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de datos no disponible" });
  return d;
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export async function getSettings() {
  const d = await db();
  const rows = await d.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (rows.length > 0) return rows[0];
  await d.insert(settings).values({ id: 1 });
  const again = await d.select().from(settings).where(eq(settings.id, 1)).limit(1);
  return again[0];
}

export async function updateSettings(patch: Partial<typeof settings.$inferInsert>) {
  const d = await db();
  await getSettings();
  await d.update(settings).set(patch).where(eq(settings.id, 1));
  return getSettings();
}

/* ------------------------------------------------------------------ */
/* Products                                                            */
/* ------------------------------------------------------------------ */

export type ProductListInput = {
  q?: string;
  category?: string;
  system?: string;
  page?: number;
  pageSize?: number;
};

/**
 * Condición de búsqueda tolerante: cada palabra de la consulta debe aparecer (en cualquier orden)
 * en el texto normalizado del producto, aceptando sinónimos ES/EN, "x"/"*" como separador de medida,
 * coma decimal y unidades pegadas. Soporta "3,5x20", "tornillo cortical 3.5 x 20", "screw 3.5x20".
 */
export function productSearchCond(q: string) {
  const esc = (v: string) => v.replace(/[%_\\]/g, m => `\\${m}`);
  const tokens = tokenizeQuery(q).slice(0, 8);
  if (!tokens.length) {
    const p = `%${esc(q.trim())}%`;
    return or(like(products.code, p), like(products.nameEs, p), like(products.nameEn, p), like(products.size, p), like(products.system, p))!;
  }
  const conds = tokens.map(t =>
    or(...tokenVariants(t).map(v => like(products.searchText, `%${esc(v)}%`)))!
  );
  return and(...conds)!;
}

/**
 * Si una búsqueda no devuelve nada, sugiere las variantes de la misma familia de producto
 * quitando la última medida numérica (p. ej. "tornillo cortical 3.5 x 20" -> "tornillo cortical 3.5").
 */
export async function productSuggestions(q: string, limit = 6) {
  const tokens = tokenizeQuery(q);
  const numeric = /^\d+(\.\d+)?$/;
  let toks = [...tokens];
  while (toks.length > 1 && numeric.test(toks[toks.length - 1])) toks.pop();
  if (toks.length === tokens.length) return [];
  const d = await db();
  return d
    .select({ id: products.id, code: products.code, nameEs: products.nameEs, nameEn: products.nameEn, size: products.size, priceList: products.priceList })
    .from(products)
    .where(and(eq(products.active, true), productSearchCond(toks.join(" "))))
    .orderBy(
      asc(sql`${products.category} = 'instrument'`),
      desc(sql`cast(${products.priceList} as decimal(12,2)) > 0`),
      asc(products.system),
      asc(products.nameEs),
      asc(products.code)
    )
    .limit(limit);
}

export async function listProducts(input: ProductListInput) {
  const d = await db();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(200, Math.max(10, input.pageSize ?? 50));
  const conds = [eq(products.active, true)];
  const q = (input.q ?? "").trim();
  if (q) conds.push(productSearchCond(q));
  if (input.category && input.category !== "all") conds.push(eq(products.category, input.category));
  if (input.system && input.system !== "all") conds.push(eq(products.system, input.system));
  const where = and(...conds);
  // Con búsqueda: primero implantes con precio (los que se piden), al final instrumentos/sin precio.
  const ranking = [
    asc(sql`${products.category} = 'instrument'`),
    desc(sql`cast(${products.priceList} as decimal(12,2)) > 0`),
    asc(products.system),
    asc(products.nameEs),
    asc(products.code),
  ];
  const items = await d
    .select()
    .from(products)
    .where(where)
    .orderBy(...(q ? ranking : [asc(products.system), asc(products.nameEs), asc(products.code)]))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await d.select({ total: count() }).from(products).where(where);
  const suggestions = Number(total) === 0 && q ? await productSuggestions(q) : [];
  return { items, total: Number(total), page, pageSize, suggestions };
}

export async function productFacets() {
  const d = await db();
  const cats = await d
    .select({ category: products.category, n: count() })
    .from(products)
    .where(eq(products.active, true))
    .groupBy(products.category);
  const systems = await d
    .select({ system: products.system })
    .from(products)
    .where(eq(products.active, true))
    .groupBy(products.system)
    .orderBy(asc(products.system));
  return {
    categories: cats.map(c => ({ key: c.category, label: CATEGORY_LABELS[c.category] ?? c.category, count: Number(c.n) })),
    systems: systems.map(s => s.system),
  };
}

export async function getProduct(id: number) {
  const d = await db();
  const r = await d.select().from(products).where(eq(products.id, id)).limit(1);
  if (!r[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Producto no encontrado" });
  return r[0];
}

export async function createProduct(input: {
  code: string;
  nameEn: string;
  nameEs: string;
  system: string;
  category: string;
  size?: string;
  unit?: string;
  priceList?: string;
}) {
  const d = await db();
  const code = input.code.trim();
  if (!code) throw new TRPCError({ code: "BAD_REQUEST", message: "El código es obligatorio" });
  const exists = await d.select({ id: products.id }).from(products).where(eq(products.code, code)).limit(1);
  if (exists[0]) throw new TRPCError({ code: "CONFLICT", message: `El código ${code} ya existe en el catálogo` });
  await d.insert(products).values({
    code,
    nameEn: input.nameEn.trim() || input.nameEs.trim(),
    nameEs: input.nameEs.trim() || input.nameEn.trim(),
    system: input.system.trim() || "Personalizado",
    category: normalizeCategory(input.category),
    size: input.size?.trim() ?? "",
    unit: input.unit?.trim() || "pcs",
    priceList: input.priceList ?? "0",
    sourceFile: "Manual",
    searchText: buildSearchText([
      code,
      input.nameEs,
      input.nameEn,
      input.size,
      input.system || "Personalizado",
      normalizeCategory(input.category),
      input.unit || "pcs",
    ]),
  });
  const r = await d.select().from(products).where(eq(products.code, code)).limit(1);
  return r[0];
}

export async function updateProduct(
  id: number,
  patch: { nameEn?: string; nameEs?: string; system?: string; category?: string; size?: string; unit?: string; priceList?: string; active?: boolean }
) {
  const d = await db();
  await getProduct(id);
  const set: Record<string, unknown> = {};
  if (patch.nameEn !== undefined) set.nameEn = patch.nameEn;
  if (patch.nameEs !== undefined) set.nameEs = patch.nameEs;
  if (patch.system !== undefined) set.system = patch.system;
  if (patch.category !== undefined) set.category = normalizeCategory(patch.category);
  if (patch.size !== undefined) set.size = patch.size;
  if (patch.unit !== undefined) set.unit = patch.unit;
  if (patch.priceList !== undefined) set.priceList = patch.priceList;
  if (patch.active !== undefined) set.active = patch.active;
  if (Object.keys(set).length) await d.update(products).set(set).where(eq(products.id, id));
  return getProduct(id);
}

/* ------------------------------------------------------------------ */
/* Orders (cart = the single open order)                               */
/* ------------------------------------------------------------------ */

function weekLabel(d = new Date()) {
  // ISO week label, e.g. "Semana 51 · 2026"
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `Semana ${String(week).padStart(2, "0")} · ${t.getUTCFullYear()}`;
}

async function nextOrderNumber() {
  const d = await db();
  // sequential numbers that never reuse a deleted order
  const [{ maxId }] = await d.select({ maxId: sql<number>`coalesce(max(${orders.id}), 0)` }).from(orders);
  const seq = Number(maxId) + 1;
  return { orderNumber: `OT-${String(seq).padStart(5, "0")}`, weekLabel: weekLabel() };
}

export async function recomputeOrderTotal(orderId: number) {
  const d = await db();
  const rows = await d.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const total = rows.reduce((s, r) => s + Number(r.unitPrice) * r.quantity, 0);
  await d.update(orders).set({ total: total.toFixed(2) }).where(eq(orders.id, orderId));
  return total;
}

export async function getOpenOrder() {
  const d = await db();
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = await d.select().from(orders).where(eq(orders.status, "abierto")).orderBy(asc(orders.id)).limit(1);
    if (rows[0]) return rows[0];
    const s = await getSettings();
    const num = await nextOrderNumber();
    try {
      await d.insert(orders).values({ ...num, showPrices: s.defaultShowPrices });
    } catch {
      // another request created the open order (or number) at the same time; retry the lookup
    }
  }
  const created = await d.select().from(orders).where(eq(orders.status, "abierto")).orderBy(asc(orders.id)).limit(1);
  if (!created[0]) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No se pudo crear el pedido en curso" });
  return created[0];
}

export async function getOrderWithItems(orderId: number) {
  const d = await db();
  const o = await d.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
  const items = await d
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.system), asc(orderItems.nameEs), asc(orderItems.code), asc(orderItems.id));
  return { ...o[0], items };
}

async function assertOpen(orderId: number) {
  const d = await db();
  const o = await d.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
  if (o[0].status !== "abierto")
    throw new TRPCError({ code: "BAD_REQUEST", message: "Este pedido ya fue cerrado. Duplícalo en el pedido en curso para modificarlo." });
  return o[0];
}

export async function addOrderItem(input: {
  productId?: number | null;
  code?: string;
  nameEs?: string;
  nameEn?: string;
  system?: string;
  size?: string;
  unit?: string;
  quantity: number;
  reference?: string;
  notes?: string;
}) {
  const d = await db();
  const order = await getOpenOrder();
  const qty = Math.max(1, Math.round(input.quantity));
  const reference = (input.reference ?? "").trim();
  const notes = (input.notes ?? "").trim();

  let product: Product | undefined;
  if (input.productId) product = await getProduct(input.productId);
  else if (input.code && input.code.trim()) {
    const r = await d.select().from(products).where(eq(products.code, input.code.trim())).limit(1);
    product = r[0];
  }
  const code = product?.code ?? input.code?.trim() ?? "";
  const nameEs = product?.nameEs ?? input.nameEs?.trim() ?? "";
  if (!nameEs) throw new TRPCError({ code: "BAD_REQUEST", message: "Falta la descripción del artículo" });

  // Merge with an identical line already in the cart (same product, reference and notes)
  const existing = await d
    .select()
    .from(orderItems)
    .where(
      and(
        eq(orderItems.orderId, order.id),
        product ? eq(orderItems.productId, product.id) : and(eq(orderItems.code, code), eq(orderItems.nameEs, nameEs)),
        eq(orderItems.reference, reference),
        eq(orderItems.notes, notes)
      )
    );
  if (existing[0]) {
    await d
      .update(orderItems)
      .set({ quantity: existing[0].quantity + qty })
      .where(eq(orderItems.id, existing[0].id));
  } else {
    await d.insert(orderItems).values({
      orderId: order.id,
      productId: product?.id ?? null,
      code,
      nameEs,
      nameEn: product?.nameEn ?? input.nameEn?.trim() ?? "",
      system: product?.system ?? input.system?.trim() ?? "",
      size: product?.size ?? input.size?.trim() ?? "",
      unit: product?.unit ?? input.unit ?? "pcs",
      imageKey: product?.imageKey ?? "",
      description: product?.description ?? null,
      quantity: qty,
      unitPrice: product?.priceList ?? "0",
      reference,
      notes,
    });
  }
  await recomputeOrderTotal(order.id);
  return getOrderWithItems(order.id);
}

export async function updateOrderItem(
  itemId: number,
  patch: { quantity?: number; reference?: string; notes?: string; unitPrice?: string }
) {
  const d = await db();
  const r = await d.select().from(orderItems).where(eq(orderItems.id, itemId)).limit(1);
  if (!r[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Renglón no encontrado" });
  await assertOpen(r[0].orderId);
  const set: Record<string, unknown> = {};
  if (patch.quantity !== undefined) set.quantity = Math.max(1, Math.round(patch.quantity));
  if (patch.reference !== undefined) set.reference = patch.reference.trim();
  if (patch.notes !== undefined) set.notes = patch.notes.trim();
  if (patch.unitPrice !== undefined) set.unitPrice = patch.unitPrice;
  await d.update(orderItems).set(set).where(eq(orderItems.id, itemId));
  await recomputeOrderTotal(r[0].orderId);
  return getOrderWithItems(r[0].orderId);
}

export async function removeOrderItem(itemId: number) {
  const d = await db();
  const r = await d.select().from(orderItems).where(eq(orderItems.id, itemId)).limit(1);
  if (!r[0]) return { ok: true };
  await assertOpen(r[0].orderId);
  await d.delete(orderItems).where(eq(orderItems.id, itemId));
  await recomputeOrderTotal(r[0].orderId);
  return { ok: true };
}

export async function clearOrder(orderId: number) {
  const d = await db();
  await assertOpen(orderId);
  await d.delete(orderItems).where(eq(orderItems.orderId, orderId));
  await recomputeOrderTotal(orderId);
  return getOrderWithItems(orderId);
}

export async function updateOrderMeta(orderId: number, patch: { notes?: string; showPrices?: boolean; showImages?: boolean; weekLabel?: string }) {
  const d = await db();
  const o = await d.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
  const set: Record<string, unknown> = {};
  if (patch.notes !== undefined) set.notes = patch.notes;
  if (patch.showPrices !== undefined) set.showPrices = patch.showPrices;
  if (patch.showImages !== undefined) set.showImages = patch.showImages;
  if (patch.weekLabel !== undefined) set.weekLabel = patch.weekLabel;
  if (Object.keys(set).length) await d.update(orders).set(set).where(eq(orders.id, orderId));
  return getOrderWithItems(orderId);
}

export async function closeOrder(orderId: number) {
  const d = await db();
  const o = await assertOpen(orderId);
  const items = await d.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  if (items.length === 0)
    throw new TRPCError({ code: "BAD_REQUEST", message: "El pedido está vacío. Agrega artículos antes de cerrarlo." });
  await recomputeOrderTotal(orderId);
  await d.update(orders).set({ status: "cerrado", closedAt: new Date() }).where(eq(orders.id, orderId));
  return getOrderWithItems(o.id);
}

export async function setOrderStatus(orderId: number, status: "cerrado" | "enviado" | "recibido" | "abierto") {
  const d = await db();
  const o = await getOrderWithItems(orderId);
  if (status === "abierto") {
    const open = await d.select().from(orders).where(eq(orders.status, "abierto")).limit(1);
    if (open[0] && open[0].id !== orderId)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Ya existe un pedido en curso. Ciérralo antes de reabrir otro." });
    await d.update(orders).set({ status: "abierto", closedAt: null, receivedAt: null }).where(eq(orders.id, orderId));
  } else if (status === "recibido") {
    if (o.receivedAt) throw new TRPCError({ code: "BAD_REQUEST", message: "Este pedido ya fue recibido y cargado al inventario" });
    await receiveOrderIntoInventory(orderId);
    await d.update(orders).set({ status: "recibido", receivedAt: new Date() }).where(eq(orders.id, orderId));
  } else {
    const set: Record<string, unknown> = { status };
    if (status === "cerrado" && !o.closedAt) set.closedAt = new Date();
    await d.update(orders).set(set).where(eq(orders.id, orderId));
  }
  return getOrderWithItems(orderId);
}

export async function listOrders(input: { status?: string; q?: string; page?: number; pageSize?: number }) {
  const d = await db();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, input.pageSize ?? 20));
  const conds = [];
  if (input.status && input.status !== "all") conds.push(eq(orders.status, input.status as never));
  if (input.q?.trim()) conds.push(like(orders.orderNumber, `%${input.q.trim()}%`));
  const where = conds.length ? and(...conds) : undefined;
  const rows = await d
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      weekLabel: orders.weekLabel,
      status: orders.status,
      total: orders.total,
      createdAt: orders.createdAt,
      closedAt: orders.closedAt,
      receivedAt: orders.receivedAt,
      lineCount: sql<number>`(select count(*) from order_items oi where oi.orderId = ${orders.id})`,
      units: sql<number>`(select coalesce(sum(oi.quantity),0) from order_items oi where oi.orderId = ${orders.id})`,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await d.select({ total: count() }).from(orders).where(where);
  return { items: rows.map(r => ({ ...r, lineCount: Number(r.lineCount), units: Number(r.units) })), total: Number(total), page, pageSize };
}

export async function duplicateOrder(sourceId: number) {
  const src = await getOrderWithItems(sourceId);
  const target = await getOpenOrder();
  const d = await db();
  for (const it of src.items) {
    await d.insert(orderItems).values({
      orderId: target.id,
      productId: it.productId,
      code: it.code,
      nameEs: it.nameEs,
      nameEn: it.nameEn,
      system: it.system,
      size: it.size,
      unit: it.unit,
      imageKey: it.imageKey,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      reference: it.reference,
      notes: it.notes,
    });
  }
  await recomputeOrderTotal(target.id);
  return getOrderWithItems(target.id);
}

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

export async function inventoryForProduct(productId: number) {
  const d = await db();
  const r = await d.select().from(inventory).where(eq(inventory.productId, productId)).limit(1);
  return r[0];
}

async function ensureInventoryRow(productId: number) {
  const d = await db();
  let row = await inventoryForProduct(productId);
  if (!row) {
    await d.insert(inventory).values({ productId, quantity: 0, minStock: 0 });
    row = await inventoryForProduct(productId);
  }
  return row!;
}

async function applyMovement(input: {
  productId: number;
  type: "entrada" | "salida" | "ajuste";
  delta: number;
  reason: string;
  reference?: string;
  orderId?: number | null;
}) {
  const d = await db();
  const row = await ensureInventoryRow(input.productId);
  const next = row.quantity + input.delta;
  if (next < 0)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Stock insuficiente: existen ${row.quantity} unidades y se intenta sacar ${Math.abs(input.delta)}`,
    });
  await d.update(inventory).set({ quantity: next }).where(eq(inventory.productId, input.productId));
  await d.insert(inventoryMovements).values({
    productId: input.productId,
    type: input.type,
    quantity: input.delta,
    balanceAfter: next,
    reason: input.reason,
    reference: input.reference ?? "",
    orderId: input.orderId ?? null,
  });
  return next;
}

export async function listInventory(input: { q?: string; filter?: "all" | "low" | "out" | "tracked"; category?: string; page?: number; pageSize?: number }) {
  const d = await db();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(200, Math.max(10, input.pageSize ?? 50));
  const conds = [eq(products.active, true)];
  const q = (input.q ?? "").trim();
  if (q) conds.push(productSearchCond(q));
  if (input.category && input.category !== "all") conds.push(eq(products.category, input.category));
  const qty = sql<number>`coalesce(${inventory.quantity}, 0)`;
  const minQ = sql<number>`coalesce(${inventory.minStock}, 0)`;
  if (input.filter === "low") conds.push(sql`${minQ} > 0 and ${qty} > 0 and ${qty} < ${minQ}`);
  if (input.filter === "out") conds.push(sql`${minQ} > 0 and ${qty} = 0`);
  if (input.filter === "tracked") conds.push(sql`(${minQ} > 0 or ${qty} > 0)`);
  const where = and(...conds);
  const items = await d
    .select({
      productId: products.id,
      code: products.code,
      nameEs: products.nameEs,
      nameEn: products.nameEn,
      system: products.system,
      category: products.category,
      size: products.size,
      unit: products.unit,
      imageKey: products.imageKey,
      priceList: products.priceList,
      quantity: qty,
      minStock: minQ,
      location: sql<string>`coalesce(${inventory.location}, '')`,
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(where)
    .orderBy(asc(products.system), asc(products.nameEs), asc(products.code))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await d
    .select({ total: count() })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(where);
  return {
    items: items.map(i => ({ ...i, quantity: Number(i.quantity), minStock: Number(i.minStock) })),
    total: Number(total),
    page,
    pageSize,
  };
}

export async function inventorySummary() {
  const d = await db();
  const qty = sql<number>`coalesce(${inventory.quantity}, 0)`;
  const minQ = sql<number>`coalesce(${inventory.minStock}, 0)`;
  const rows = await d
    .select({
      tracked: sql<number>`sum(case when ${minQ} > 0 or ${qty} > 0 then 1 else 0 end)`,
      units: sql<number>`sum(${qty})`,
      low: sql<number>`sum(case when ${minQ} > 0 and ${qty} > 0 and ${qty} < ${minQ} then 1 else 0 end)`,
      out: sql<number>`sum(case when ${minQ} > 0 and ${qty} = 0 then 1 else 0 end)`,
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(eq(products.active, true));
  const r = rows[0] as unknown as Record<string, number | null>;
  return {
    tracked: Number(r.tracked ?? 0),
    units: Number(r.units ?? 0),
    low: Number(r.low ?? 0),
    out: Number(r.out ?? 0),
  };
}

export async function inventoryLow(limit = 8) {
  const d = await db();
  const qty = sql<number>`coalesce(${inventory.quantity}, 0)`;
  const minQ = sql<number>`coalesce(${inventory.minStock}, 0)`;
  const rows = await d
    .select({
      productId: products.id,
      code: products.code,
      nameEs: products.nameEs,
      size: products.size,
      unit: products.unit,
      imageKey: products.imageKey,
      priceList: products.priceList,
      quantity: qty,
      minStock: minQ,
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(and(eq(products.active, true), sql`${minQ} > 0 and ${qty} < ${minQ}`))
    .orderBy(sql`(${qty} - ${minQ}) asc`)
    .limit(limit);
  return rows.map(r => ({ ...r, quantity: Number(r.quantity), minStock: Number(r.minStock) }));
}

export async function receiveOrderIntoInventory(orderId: number) {
  const order = await getOrderWithItems(orderId);
  let n = 0;
  for (const it of order.items) {
    if (!it.productId) continue;
    await applyMovement({
      productId: it.productId,
      type: "entrada",
      delta: it.quantity,
      reason: `Recepción pedido ${order.orderNumber}`,
      reference: it.reference,
      orderId: order.id,
    });
    n++;
  }
  return n;
}

export async function inventoryEntry(input: { productId: number; quantity: number; reason?: string; reference?: string }) {
  const q = Math.round(input.quantity);
  if (q <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La cantidad debe ser mayor a cero" });
  const balance = await applyMovement({
    productId: input.productId,
    type: "entrada",
    delta: q,
    reason: input.reason?.trim() || "Entrada manual",
    reference: input.reference,
  });
  return { balance };
}

export async function inventoryExit(input: { productId: number; quantity: number; reason?: string; reference?: string }) {
  const q = Math.round(input.quantity);
  if (q <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La cantidad debe ser mayor a cero" });
  const balance = await applyMovement({
    productId: input.productId,
    type: "salida",
    delta: -q,
    reason: input.reason?.trim() || "Consumo en cirugía",
    reference: input.reference,
  });
  return { balance };
}

export async function inventoryAdjust(input: { productId: number; quantity: number; reason?: string }) {
  const row = await ensureInventoryRow(input.productId);
  const target = Math.round(input.quantity);
  if (target < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "El stock no puede ser negativo" });
  const delta = target - row.quantity;
  const balance = await applyMovement({
    productId: input.productId,
    type: "ajuste",
    delta,
    reason: input.reason?.trim() || "Ajuste de inventario físico",
  });
  return { balance };
}

export async function setMinStock(productId: number, minStock: number, location?: string) {
  const d = await db();
  await ensureInventoryRow(productId);
  const set: Record<string, unknown> = { minStock: Math.max(0, Math.round(minStock)) };
  if (location !== undefined) set.location = location.trim();
  await d.update(inventory).set(set).where(eq(inventory.productId, productId));
  return inventoryForProduct(productId);
}

export async function listMovements(input: { productId?: number; limit?: number }) {
  const d = await db();
  const limit = Math.min(500, input.limit ?? 100);
  const rows = await d
    .select({
      id: inventoryMovements.id,
      productId: inventoryMovements.productId,
      type: inventoryMovements.type,
      quantity: inventoryMovements.quantity,
      balanceAfter: inventoryMovements.balanceAfter,
      reason: inventoryMovements.reason,
      reference: inventoryMovements.reference,
      orderId: inventoryMovements.orderId,
      createdAt: inventoryMovements.createdAt,
      code: products.code,
      nameEs: products.nameEs,
      size: products.size,
      imageKey: products.imageKey,
    })
    .from(inventoryMovements)
    .leftJoin(products, eq(products.id, inventoryMovements.productId))
    .where(input.productId ? eq(inventoryMovements.productId, input.productId) : undefined)
    .orderBy(desc(inventoryMovements.id))
    .limit(limit);
  return rows;
}

/** Products below their minimum stock, with the deficit needed to refill. */
export async function restockSuggestions() {
  const rows = await inventoryLow(500);
  return rows.map(r => ({ ...r, deficit: r.minStock - r.quantity }));
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export async function dashboardSummary() {
  const d = await db();
  const inv = await inventorySummary();
  const open = await getOrderWithItems((await getOpenOrder()).id);
  const [{ closedCount }] = await d
    .select({ closedCount: count() })
    .from(orders)
    .where(sql`${orders.status} in ('cerrado','enviado')`);
  const [{ productCount }] = await d.select({ productCount: count() }).from(products).where(eq(products.active, true));
  return {
    openOrder: {
      id: open.id,
      orderNumber: open.orderNumber,
      weekLabel: open.weekLabel,
      lineCount: open.items.length,
      units: open.items.reduce((s, i) => s + i.quantity, 0),
      total: open.items.reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0),
    },
    pendingOrders: Number(closedCount),
    products: Number(productCount),
    inventory: inv,
  };
}
