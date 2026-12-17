import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, like, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "./db";
import {
  clients,
  quoteItems,
  quotePayments,
  quotes,
  settings,
  type QuoteStatus,
} from "../drizzle/schema";

/* ------------------------------------------------------------------ */
/* Utilidades de cálculo (puras y probadas)                            */
/* ------------------------------------------------------------------ */

export const PAYMENT_STATUS_LABELS = {
  sin_pago: "Sin pago",
  parcial: "Pago parcial",
  pagada: "Pagada",
} as const;
export type PaymentStatus = keyof typeof PAYMENT_STATUS_LABELS;

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  borrador: "Borrador",
  enviada: "Enviada",
  autorizada: "Autorizada",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const num = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Subtotal, impuesto y total de un renglón (redondeo a centavos). */
export function computeLine(quantity: number, unitPrice: number | string, taxPct: number | string) {
  const sub = r2(Math.max(0, quantity) * Math.max(0, num(unitPrice)));
  const tax = r2((sub * Math.max(0, num(taxPct))) / 100);
  return { subtotal: sub, tax, total: r2(sub + tax) };
}

/** Totales de la cotización a partir de sus renglones. */
export function computeQuoteTotals(
  items: Array<{ quantity: number; unitPrice: number | string }>,
  taxPct: number | string
) {
  let subtotal = 0;
  let taxAmount = 0;
  const lines = items.map(it => {
    const l = computeLine(it.quantity, it.unitPrice, taxPct);
    subtotal = r2(subtotal + l.subtotal);
    taxAmount = r2(taxAmount + l.tax);
    return l;
  });
  return { lines, subtotal, taxAmount, total: r2(subtotal + taxAmount) };
}

/** Estado de cobro derivado de lo pagado vs el total. */
export function paymentStatusOf(total: number | string, paid: number | string): PaymentStatus {
  const t = num(total);
  const p = r2(num(paid));
  if (p <= 0) return "sin_pago";
  if (t > 0 && p >= r2(t) - 0.001) return "pagada";
  return "parcial";
}

export const balanceOf = (total: number | string, paid: number | string) => r2(Math.max(0, num(total) - num(paid)));
export const depositOf = (total: number | string, depositPct: number | string) =>
  r2((num(total) * Math.max(0, Math.min(100, num(depositPct)))) / 100);

/** dd/mm/aaaa válido (y fecha real). */
export function isValidDmy(s: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || "");
  if (!m) return false;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return d.getFullYear() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[1]);
}

export function todayDmy(base = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(base.getDate())}/${p(base.getMonth() + 1)}/${base.getFullYear()}`;
}

export function addDaysDmy(dmy: string, days: number) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy);
  if (!m) return "";
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]) + days);
  return todayDmy(d);
}

export const DEFAULT_TERMS = [
  "El pago del {deposit}% será debitado antes de la entrega de bienes.",
  "Enviar la cotización firmada al correo electrónico indicado anteriormente.",
  "Pago inicial ({deposit}%): {depositAmount}",
].join("\n");

/** Reemplaza variables {deposit} y {depositAmount} en los términos por defecto. */
export function renderTerms(terms: string | null | undefined, depositPct: number | string, depositAmount: number) {
  const raw = terms && terms.trim() ? terms : DEFAULT_TERMS;
  const fmt = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return raw.split("\n").map(l => l.replaceAll("{deposit}", String(num(depositPct))).replaceAll("{depositAmount}", `$${fmt.format(depositAmount)}`));
}

/* ------------------------------------------------------------------ */
/* BD                                                                   */
/* ------------------------------------------------------------------ */

async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de datos no disponible" });
  return d;
}

async function getSettingsRow() {
  const d = await db();
  const rows = await d.select().from(settings).where(eq(settings.id, 1)).limit(1);
  return rows[0];
}

const bad = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
const notFound = (what: string) => new TRPCError({ code: "NOT_FOUND", message: `${what} no encontrado` });

/* ------------------------------------------------------------------ */
/* Clientes                                                             */
/* ------------------------------------------------------------------ */

export type ClientInput = {
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  rfc?: string;
  notes?: string | null;
  active?: boolean;
};

export async function listClients(input: { q?: string; page?: number; pageSize?: number }) {
  const d = await db();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(200, Math.max(5, input.pageSize ?? 50));
  const q = (input.q || "").trim();
  const conds: SQL[] = [];
  if (q) {
    const term = `%${q}%`;
    const c = or(like(clients.name, term), like(clients.email, term), like(clients.city, term), like(clients.contactName, term));
    if (c) conds.push(c);
    if (/^\d{1,6}$/.test(q)) conds.push(eq(clients.clientNumber, Number(q)));
  }
  const where = conds.length === 1 ? conds[0] : conds.length > 1 ? or(...conds) : undefined;
  const [rows, cnt] = await Promise.all([
    d.select().from(clients).where(where).orderBy(asc(clients.clientNumber)).limit(pageSize).offset((page - 1) * pageSize),
    d.select({ n: sql<number>`count(*)` }).from(clients).where(where),
  ]);
  // saldos por cliente
  const ids = rows.map(r => r.id);
  const stats = ids.length
    ? await d
        .select({
          clientId: quotes.clientId,
          quoted: sql<string>`COALESCE(SUM(CASE WHEN ${quotes.status} IN ('autorizada') THEN ${quotes.total} ELSE 0 END),0)`,
          paid: sql<string>`COALESCE(SUM(${quotes.paidAmount}),0)`,
          open: sql<number>`SUM(CASE WHEN ${quotes.status} IN ('borrador','enviada') THEN 1 ELSE 0 END)`,
          authorized: sql<number>`SUM(CASE WHEN ${quotes.status} = 'autorizada' THEN 1 ELSE 0 END)`,
          total: sql<number>`COUNT(*)`,
        })
        .from(quotes)
        .where(inArray(quotes.clientId, ids))
        .groupBy(quotes.clientId)
    : [];
  const by = new Map(stats.map(s => [s.clientId, s]));
  return {
    items: rows.map(r => {
      const s = by.get(r.id);
      return {
        ...r,
        quoted: num(s?.quoted),
        paid: num(s?.paid),
        balance: balanceOf(num(s?.quoted), num(s?.paid)),
        openCount: Number(s?.open ?? 0),
        authorizedCount: Number(s?.authorized ?? 0),
        quoteCount: Number(s?.total ?? 0),
      };
    }),
    total: Number(cnt[0]?.n ?? 0),
    page,
    pageSize,
  };
}

export async function getClient(id: number) {
  const d = await db();
  const rows = await d.select().from(clients).where(eq(clients.id, id)).limit(1);
  if (!rows[0]) throw notFound("Cliente");
  return rows[0];
}

async function nextClientNumber(tx: { select: any; update: any }) {
  const s = await tx.select().from(settings).where(eq(settings.id, 1)).limit(1);
  const cfg = Number(s[0]?.clientNextNumber ?? 1);
  const mx = await tx.select({ n: sql<number>`COALESCE(MAX(${clients.clientNumber}),0)` }).from(clients);
  const n = Math.max(cfg, Number(mx[0]?.n ?? 0) + 1);
  await tx.update(settings).set({ clientNextNumber: n + 1 }).where(eq(settings.id, 1));
  return n;
}

export async function createClient(input: ClientInput) {
  if (!input.name.trim()) throw bad("El nombre del cliente es obligatorio");
  const d = await db();
  // El select de verificación va DESPUÉS del commit: dentro de la transacción
  // otra conexión no vería el registro aún no confirmado.
  const id = await d.transaction(async tx => {
    const clientNumber = await nextClientNumber(tx as any);
    const res = await tx.insert(clients).values({
      clientNumber,
      name: input.name.trim(),
      contactName: input.contactName?.trim() ?? "",
      email: input.email?.trim() ?? "",
      phone: input.phone?.trim() ?? "",
      address: input.address?.trim() ?? "",
      city: input.city?.trim() ?? "",
      rfc: input.rfc?.trim().toUpperCase() ?? "",
      notes: input.notes ?? null,
    }).returning({ id: clients.id });
    return Number(res[0]?.id);
  });
  return getClient(id);
}

export async function updateClient(id: number, input: Partial<ClientInput>) {
  await getClient(id);
  const d = await db();
  const patch: Record<string, unknown> = {};
  for (const k of ["name", "contactName", "email", "phone", "address", "city", "notes"] as const) {
    if (input[k] !== undefined) patch[k] = typeof input[k] === "string" ? (input[k] as string).trim() : input[k];
  }
  if (input.rfc !== undefined) patch.rfc = input.rfc.trim().toUpperCase();
  if (input.active !== undefined) patch.active = input.active;
  if (patch.name === "") throw bad("El nombre del cliente es obligatorio");
  await d.update(clients).set(patch).where(eq(clients.id, id));
  return getClient(id);
}

/** Elimina un cliente solo si no tiene cotizaciones (se conserva el histórico). */
export async function deleteClient(id: number) {
  const d = await db();
  const used = await d.select({ n: sql<number>`count(*)` }).from(quotes).where(eq(quotes.clientId, id));
  if (Number(used[0]?.n ?? 0) > 0) throw bad("No se puede eliminar: el cliente tiene cotizaciones registradas. Puede desactivarlo.");
  await d.delete(clients).where(eq(clients.id, id));
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Cotizaciones                                                         */
/* ------------------------------------------------------------------ */

export type QuoteItemInput = {
  productId?: number | null;
  code?: string;
  nameEs: string;
  nameEn?: string;
  system?: string;
  size?: string;
  unit?: string;
  imageKey?: string;
  description?: string | null;
  quantity: number;
  unitPrice: number | string;
};

export type QuoteHeaderInput = {
  clientId: number;
  quoteDate: string;
  validUntil?: string;
  currency?: string;
  taxPct?: number | string;
  depositPct?: number | string;
  requisition?: string;
  terms?: string | null;
  notes?: string | null;
  items: QuoteItemInput[];
};

const lineSub = (taxPct: number | string, items: QuoteItemInput[]) =>
  items.map((it, i) => {
    const l = computeLine(it.quantity, it.unitPrice, taxPct);
    return {
      productId: it.productId ?? null,
      code: (it.code ?? "").trim(),
      nameEs: it.nameEs.trim(),
      nameEn: (it.nameEn ?? "").trim(),
      system: (it.system ?? "").trim(),
      size: (it.size ?? "").trim(),
      unit: (it.unit ?? "pcs").trim() || "pcs",
      imageKey: (it.imageKey ?? "").slice(0, 32),
      description: it.description ?? null,
      quantity: it.quantity,
      unitPrice: r2(num(it.unitPrice)).toFixed(2),
      lineSubtotal: l.subtotal.toFixed(2),
      lineTax: l.tax.toFixed(2),
      lineTotal: l.total.toFixed(2),
      sortOrder: i,
    };
  });

async function nextQuoteNumber(tx: any) {
  const s = await tx.select().from(settings).where(eq(settings.id, 1)).limit(1);
  const cfg = Number(s[0]?.quoteNextNumber ?? 1);
  const mx = await tx.select({ n: sql<number>`COALESCE(MAX(${quotes.quoteNumber}),0)` }).from(quotes);
  const n = Math.max(cfg, Number(mx[0]?.n ?? 0) + 1);
  await tx.update(settings).set({ quoteNextNumber: n + 1 }).where(eq(settings.id, 1));
  return n;
}

export async function createQuote(input: QuoteHeaderInput) {
  await getClient(input.clientId);
  const cfg = await getSettingsRow();
  if (!isValidDmy(input.quoteDate)) throw bad("La fecha de cotización debe tener formato dd/mm/aaaa");
  if (input.validUntil && !isValidDmy(input.validUntil)) throw bad("La fecha de validez debe tener formato dd/mm/aaaa");
  const taxPct = num(input.taxPct ?? cfg?.quoteTaxPct ?? 16);
  if (taxPct < 0 || taxPct > 100) throw bad("El IVA debe estar entre 0 y 100 %");
  const depositPct = num(input.depositPct ?? cfg?.quoteDepositPct ?? 50);
  const { subtotal, taxAmount, total } = computeQuoteTotals(input.items, taxPct);
  const d = await db();
  const id = await d.transaction(async tx => {
    const quoteNumber = await nextQuoteNumber(tx);
    const res = await tx.insert(quotes).values({
      quoteNumber,
      clientId: input.clientId,
      status: "borrador",
      quoteDate: input.quoteDate,
      validUntil: input.validUntil || addDaysDmy(input.quoteDate, Number(cfg?.quoteValidityDays ?? 15)),
      currency: (input.currency || cfg?.quoteCurrency || "MXN").toUpperCase().slice(0, 8),
      taxPct: taxPct.toFixed(2),
      depositPct: depositPct.toFixed(2),
      subtotal: subtotal.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      total: total.toFixed(2),
      paidAmount: "0.00",
      requisition: (input.requisition ?? "").trim(),
      terms: input.terms ?? null,
      notes: input.notes ?? null,
    }).returning({ id: quotes.id });
    const qid = Number(res[0]?.id);
    const lines = lineSub(taxPct, input.items);
    if (lines.length) await tx.insert(quoteItems).values(lines.map(l => ({ ...l, quoteId: qid })));
    return qid;
  });
  return getQuote(id);
}

export async function updateQuote(id: number, input: QuoteHeaderInput) {
  const cur = await getQuote(id);
  if (cur.quote.status === "cancelada") throw bad("Una cotización cancelada no se puede editar");
  if (cur.payments.length > 0 && cur.quote.status !== "autorizada") throw bad("La cotización tiene pagos registrados y no se puede editar");
  await getClient(input.clientId);
  if (!isValidDmy(input.quoteDate)) throw bad("La fecha de cotización debe tener formato dd/mm/aaaa");
  if (input.validUntil && !isValidDmy(input.validUntil)) throw bad("La fecha de validez debe tener formato dd/mm/aaaa");
  const taxPct = num(input.taxPct ?? cur.quote.taxPct);
  if (taxPct < 0 || taxPct > 100) throw bad("El IVA debe estar entre 0 y 100 %");
  const { subtotal, taxAmount, total } = computeQuoteTotals(input.items, taxPct);
  const paid = num(cur.quote.paidAmount);
  if (paid > 0 && total < paid - 0.005) throw bad("El nuevo total no puede ser menor a lo ya pagado por el cliente");
  const d = await db();
  await d.transaction(async tx => {
    await tx
      .update(quotes)
      .set({
        clientId: input.clientId,
        quoteDate: input.quoteDate,
        validUntil: input.validUntil ?? "",
        currency: (input.currency || cur.quote.currency).toUpperCase().slice(0, 8),
        taxPct: taxPct.toFixed(2),
        depositPct: num(input.depositPct ?? cur.quote.depositPct).toFixed(2),
        subtotal: subtotal.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        total: total.toFixed(2),
        requisition: (input.requisition ?? "").trim(),
        terms: input.terms ?? null,
        notes: input.notes ?? null,
      })
      .where(eq(quotes.id, id));
    await tx.delete(quoteItems).where(eq(quoteItems.quoteId, id));
    const lines = lineSub(taxPct, input.items);
    if (lines.length) await tx.insert(quoteItems).values(lines.map(l => ({ ...l, quoteId: id })));
    await tx.update(quotePayments).set({ clientId: input.clientId }).where(eq(quotePayments.quoteId, id));
  });
  return getQuote(id);
}

const TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  borrador: ["enviada", "autorizada", "rechazada", "cancelada"],
  enviada: ["autorizada", "rechazada", "cancelada"],
  autorizada: ["cancelada"],
  rechazada: ["enviada", "autorizada", "cancelada"],
  cancelada: ["borrador"],
};

export async function setQuoteStatus(id: number, status: QuoteStatus) {
  const cur = await getQuote(id);
  if (cur.quote.status === status) return cur.quote;
  if (!TRANSITIONS[cur.quote.status].includes(status))
    throw bad(`No se puede pasar de "${QUOTE_STATUS_LABELS[cur.quote.status]}" a "${QUOTE_STATUS_LABELS[status]}"`);
  const paid = num(cur.quote.paidAmount);
  if (paid > 0 && status !== "autorizada") throw bad("La cotización tiene pagos registrados: no se puede cancelar, rechazar ni regresar a borrador");
  const d = await db();
  await d
    .update(quotes)
    .set({ status, authorizedAt: status === "autorizada" ? (cur.quote.authorizedAt ?? new Date()) : null })
    .where(eq(quotes.id, id));
  return getQuote(id);
}

export async function deleteQuote(id: number) {
  const cur = await getQuote(id);
  if (cur.quote.status !== "borrador") throw bad("Solo se pueden eliminar cotizaciones en borrador (las demás se cancelan para conservar el histórico)");
  const d = await db();
  await d.transaction(async tx => {
    await tx.delete(quoteItems).where(eq(quoteItems.quoteId, id));
    await tx.delete(quotes).where(eq(quotes.id, id));
  });
  return { ok: true };
}

export async function duplicateQuote(id: number) {
  const cur = await getQuote(id);
  return createQuote({
    clientId: cur.quote.clientId,
    quoteDate: todayDmy(),
    currency: cur.quote.currency,
    taxPct: num(cur.quote.taxPct),
    depositPct: num(cur.quote.depositPct),
    requisition: cur.quote.requisition,
    terms: cur.quote.terms,
    notes: cur.quote.notes,
    items: cur.items.map(it => ({ ...it, unitPrice: num(it.unitPrice) })),
  });
}

async function recomputePaid(quoteId: number) {
  const d = await db();
  const r = await d.select({ s: sql<string>`COALESCE(SUM(${quotePayments.amount}),0)` }).from(quotePayments).where(eq(quotePayments.quoteId, quoteId));
  const paid = r2(num(r[0]?.s));
  await d.update(quotes).set({ paidAmount: paid.toFixed(2) }).where(eq(quotes.id, quoteId));
  return paid;
}

export async function addPayment(input: { quoteId: number; paymentDate: string; amount: number | string; method?: string; reference?: string; notes?: string }) {
  const cur = await getQuote(input.quoteId);
  if (cur.quote.status !== "autorizada") throw bad("Solo se pueden registrar pagos de cotizaciones autorizadas");
  if (!isValidDmy(input.paymentDate)) throw bad("La fecha del pago debe tener formato dd/mm/aaaa");
  const amount = r2(num(input.amount));
  if (amount <= 0) throw bad("El monto del pago debe ser mayor a cero");
  const saldo = balanceOf(cur.quote.total, cur.quote.paidAmount);
  if (amount > saldo + 0.005) throw bad(`El pago excede el saldo pendiente (${saldo.toFixed(2)})`);
  const d = await db();
  await d.insert(quotePayments).values({
    quoteId: cur.quote.id,
    clientId: cur.quote.clientId,
    paymentDate: input.paymentDate,
    amount: amount.toFixed(2),
    method: (input.method || "transferencia").slice(0, 40),
    reference: (input.reference ?? "").slice(0, 120),
    notes: (input.notes ?? "").slice(0, 255),
  });
  await recomputePaid(cur.quote.id);
  return getQuote(cur.quote.id);
}

export async function deletePayment(id: number) {
  const d = await db();
  const rows = await d.select().from(quotePayments).where(eq(quotePayments.id, id)).limit(1);
  if (!rows[0]) throw notFound("Pago");
  await d.delete(quotePayments).where(eq(quotePayments.id, id));
  await recomputePaid(rows[0].quoteId);
  return getQuote(rows[0].quoteId);
}

/* ------------------------------------------------------------------ */
/* Consultas                                                            */
/* ------------------------------------------------------------------ */

export type QuoteFilters = {
  q?: string;
  status?: string; // borrador|enviada|autorizada|rechazada|cancelada|abiertas|vigentes|pago:sin_pago|pago:parcial|pago:pagada
  clientId?: number;
  page?: number;
  pageSize?: number;
};

function quoteFilterCond(f?: string): SQL | undefined {
  if (!f) return undefined;
  if (f.startsWith("pago:")) {
    const p = f.slice(5);
    const total = quotes.total;
    const paid = quotes.paidAmount;
    if (p === "sin_pago") return and(inArray(quotes.status, ["autorizada"]), sql`${paid} <= 0`) as SQL;
    if (p === "pagada") return and(inArray(quotes.status, ["autorizada"]), sql`${paid} >= ${total} - 0.005`) as SQL;
    if (p === "parcial") return and(inArray(quotes.status, ["autorizada"]), sql`${paid} > 0 AND ${paid} < ${total} - 0.005`) as SQL;
    return undefined;
  }
  if (f === "abiertas") return inArray(quotes.status, ["borrador", "enviada"]);
  if (f === "vigentes") return inArray(quotes.status, ["borrador", "enviada", "autorizada"]);
  return eq(quotes.status, f as QuoteStatus);
}

export function decorateQuote(q: { total: string; paidAmount: string; depositPct: string; status: QuoteStatus }) {
  const total = num(q.total);
  const paid = num(q.paidAmount);
  return {
    total,
    paid,
    balance: balanceOf(total, paid),
    deposit: depositOf(total, q.depositPct),
    paymentStatus: q.status === "autorizada" ? paymentStatusOf(total, paid) : ("sin_pago" as PaymentStatus),
    statusLabel: QUOTE_STATUS_LABELS[q.status],
  };
}

export async function listQuotes(input: QuoteFilters) {
  const d = await db();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(200, Math.max(10, input.pageSize ?? 25));
  const conds: (SQL | undefined)[] = [quoteFilterCond(input.status), input.clientId ? eq(quotes.clientId, input.clientId) : undefined];
  const q = (input.q || "").trim();
  if (q) {
    const term = `%${q}%`;
    conds.push(or(like(clients.name, term), like(quotes.requisition, term), like(quotes.notes, term)));
    if (/^\d{1,6}$/.test(q.replace(/^#/, ""))) conds.push(eq(quotes.quoteNumber, Number(q.replace(/^#/, ""))));
  }
  const clean = conds.filter(Boolean) as SQL[];
  const where = clean.length === 1 ? clean[0] : clean.length > 1 ? or(...clean) : undefined;
  const [rows, cnt, sums] = await Promise.all([
    d
      .select({ quote: quotes, clientName: clients.name, clientNumber: clients.clientNumber })
      .from(quotes)
      .leftJoin(clients, eq(clients.id, quotes.clientId))
      .where(where)
      .orderBy(desc(quotes.quoteNumber))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    d.select({ n: sql<number>`count(*)` }).from(quotes).leftJoin(clients, eq(clients.id, quotes.clientId)).where(where),
    d
      .select({
        quoted: sql<string>`COALESCE(SUM(CASE WHEN ${quotes.status} IN ('autorizada') THEN ${quotes.total} ELSE 0 END),0)`,
        paid: sql<string>`COALESCE(SUM(${quotes.paidAmount}),0)`,
        drafts: sql<number>`SUM(CASE WHEN ${quotes.status} IN ('borrador','enviada') THEN 1 ELSE 0 END)`,
        authorized: sql<number>`SUM(CASE WHEN ${quotes.status} = 'autorizada' THEN 1 ELSE 0 END)`,
      })
      .from(quotes),
  ]);
  return {
    items: rows.map(r => ({ ...r.quote, clientName: r.clientName ?? "", clientNumber: r.clientNumber ?? 0, ...decorateQuote(r.quote) })),
    total: Number(cnt[0]?.n ?? 0),
    page,
    pageSize,
    summary: {
      quoted: num(sums[0]?.quoted),
      paid: num(sums[0]?.paid),
      balance: balanceOf(num(sums[0]?.quoted), num(sums[0]?.paid)),
      openCount: Number(sums[0]?.drafts ?? 0),
      authorizedCount: Number(sums[0]?.authorized ?? 0),
    },
  };
}

export async function getQuote(id: number) {
  const d = await db();
  const rows = await d.select({ quote: quotes, client: clients }).from(quotes).leftJoin(clients, eq(clients.id, quotes.clientId)).where(eq(quotes.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw notFound("Cotización");
  const [items, payments] = await Promise.all([
    d.select().from(quoteItems).where(eq(quoteItems.quoteId, id)).orderBy(asc(quoteItems.sortOrder), asc(quoteItems.id)),
    d.select().from(quotePayments).where(eq(quotePayments.quoteId, id)).orderBy(asc(quotePayments.id)),
  ]);
  return { quote: row.quote, client: row.client, items, payments, ...decorateQuote(row.quote) };
}

/* ------------------------------------------------------------------ */
/* Estado de cuenta por cliente                                         */
/* ------------------------------------------------------------------ */

export async function accountStatement(clientId: number) {
  const client = await getClient(clientId);
  const d = await db();
  const [qs, pays] = await Promise.all([
    d.select().from(quotes).where(eq(quotes.clientId, clientId)).orderBy(asc(quotes.quoteNumber)),
    d.select().from(quotePayments).where(eq(quotePayments.clientId, clientId)).orderBy(asc(quotePayments.id)),
  ]);
  const rows = qs.map(q => {
    const dec = decorateQuote(q);
    const counted = q.status === "autorizada";
    return {
      ...q,
      ...dec,
      /** Solo cotizaciones autorizadas generan compromiso de pago. */
      committed: counted ? dec.total : 0,
      committedPaid: counted ? dec.paid : 0,
      committedBalance: counted ? dec.balance : 0,
    };
  });
  const active = rows.filter(r => r.status !== "cancelada" && r.status !== "rechazada");
  const committed = rows.filter(r => r.status === "autorizada");
  const totals = {
    quoted: r2(committed.reduce((s, r) => s + r.total, 0)), // autorizado (facturable)
    paid: r2(committed.reduce((s, r) => s + r.paid, 0)),
    balance: r2(committed.reduce((s, r) => s + r.balance, 0)),
    pendingAuthorization: r2(active.filter(r => r.status === "borrador" || r.status === "enviada").reduce((s, r) => s + r.total, 0)),
    rejected: r2(rows.filter(r => r.status === "rechazada").reduce((s, r) => s + r.total, 0)),
    cancelled: r2(rows.filter(r => r.status === "cancelada").reduce((s, r) => s + r.total, 0)),
    tax: r2(committed.reduce((s, r) => s + num(r.taxAmount), 0)),
    count: rows.length,
    authorizedCount: committed.length,
    paidCount: committed.filter(r => r.paymentStatus === "pagada").length,
    openCount: active.filter(r => r.status === "borrador" || r.status === "enviada").length,
  };
  return {
    client,
    generatedAt: todayDmy(),
    quotes: rows.map(r => ({
      id: r.id,
      quoteNumber: r.quoteNumber,
      status: r.status,
      statusLabel: r.statusLabel,
      quoteDate: r.quoteDate,
      validUntil: r.validUntil,
      currency: r.currency,
      subtotal: r.subtotal,
      taxAmount: r.taxAmount,
      total: r.total,
      paid: r.paid,
      balance: r.balance,
      paymentStatus: r.paymentStatus,
      requisition: r.requisition,
      authorizedAt: r.authorizedAt,
      committed: r.committed,
      committedPaid: r.committedPaid,
      committedBalance: r.committedBalance,
    })),
    payments: pays.map(p => ({ ...p, amount: num(p.amount), quoteNumber: qs.find(q => q.id === p.quoteId)?.quoteNumber ?? null })),
    totals,
  };
}

/** Datos para el encabezado/pie de la cotización en PDF. */
export async function quotePdfData(id: number) {
  const q = await getQuote(id);
  const s = await getSettingsRow();
  const depositAmount = depositOf(q.quote.total, q.quote.depositPct);
  return {
    quote: q.quote,
    client: q.client,
    items: q.items.map(it => ({ ...it, quantity: it.quantity, unitPrice: num(it.unitPrice) })),
    payments: q.payments.map(p => ({ ...p, amount: num(p.amount) })),
    depositAmount,
    terms: renderTerms(q.quote.terms, q.quote.depositPct, depositAmount),
    branding: {
      companyName: s?.companyName ?? "ORTHOTECH MEDICAL SOLUTIONS",
      address: s?.address ?? "",
      city: "Mérida",
      phone: s?.phone ?? "",
      email: s?.quoteEmail || s?.email || "",
      website: s?.website ?? "",
      salesAdvisor: s?.salesAdvisor ?? "",
      logoDataUrl: s?.logoDataUrl ?? null,
    },
  };
}

/** Próximo número de cotización que se asignará (para mostrar en la UI). */
export async function nextQuotePreview() {
  const d = await db();
  const s = await getSettingsRow();
  const mx = await d.select({ n: sql<number>`COALESCE(MAX(${quotes.quoteNumber}),0)` }).from(quotes);
  return Math.max(Number(s?.quoteNextNumber ?? 1), Number(mx[0]?.n ?? 0) + 1);
}
