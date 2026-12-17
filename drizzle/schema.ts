import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * Core user table backing auth flow.
 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  teamRole: varchar("teamRole", { length: 64 }),
  role: varchar("role", { length: 16 }).default("user").notNull(),
  /** bcrypt hash para el login propio (Vercel/Supabase). */
  passwordHash: varchar("passwordHash", { length: 200 }),
  /** true = debe crear su propia contraseña antes de usar la app (primer acceso o restablecimiento). */
  mustChangePassword: boolean("mustChangePassword").default(false).notNull(),
  /** false = acceso bloqueado (no puede iniciar sesión ni usar sesiones abiertas). */
  active: boolean("active").default(true).notNull(),
  /** Se incrementa al cambiar/restablecer contraseña: invalida sesiones abiertas. */
  sessionVersion: integer("sessionVersion").default(0).notNull(),
  /** Quién dio de alta al usuario (id de users). */
  createdBy: integer("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Catalog of products (implants, instruments, boxes) extracted from supplier price lists. */
export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 64 }).notNull(),
    nameEn: varchar("nameEn", { length: 255 }).notNull(),
    nameEs: varchar("nameEs", { length: 255 }).notNull(),
    system: varchar("system", { length: 160 }).notNull(),
    category: varchar("category", { length: 32 }).notNull(),
    size: varchar("size", { length: 160 }).default("").notNull(),
    unit: varchar("unit", { length: 16 }).default("pcs").notNull(),
    priceList: numeric("priceList", { precision: 12, scale: 2 }).default("0").notNull(),
    sourceFile: varchar("sourceFile", { length: 200 }).default("").notNull(),
    searchText: varchar("searchText", { length: 1000 }).default("").notNull(),
    /** Clave del archivo de imagen (public/img/<key>.webp y .jpg) extraída de la lista de precios. */
    imageKey: varchar("imageKey", { length: 32 }).default("").notNull(),
    /** Instrumental consolidado: piezas incluidas, una por línea "qty × nombre (CÓDIGO)". */
    description: text("description"),
    /** Número de piezas del instrumental (suma de cantidades); 0 para artículos sueltos. */
    pieceCount: integer("pieceCount").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  t => ({
    codeIdx: uniqueIndex("products_code_idx").on(t.code),
    nameIdx: index("products_name_idx").on(t.nameEs),
    catIdx: index("products_cat_idx").on(t.category),
  })
);
export type Product = typeof products.$inferSelect;

/** Physical stock per product. */
export const inventory = pgTable("inventory", {
  id: serial("id").primaryKey(),
  productId: integer("productId").notNull().unique(),
  quantity: integer("quantity").default(0).notNull(),
  minStock: integer("minStock").default(0).notNull(),
  location: varchar("location", { length: 120 }).default("").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type InventoryRow = typeof inventory.$inferSelect;

/** Movements of stock (entries, consumptions, adjustments). */
export const inventoryMovements = pgTable("inventory_movements", {
  id: serial("id").primaryKey(),
  productId: integer("productId").notNull(),
  type: varchar("type", { length: 16 }).notNull(),
  quantity: integer("quantity").notNull(),
  balanceAfter: integer("balanceAfter").notNull(),
  reason: varchar("reason", { length: 255 }).default("").notNull(),
  reference: varchar("reference", { length: 160 }).default("").notNull(),
  orderId: integer("orderId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type InventoryMovement = typeof inventoryMovements.$inferSelect;

/** Orders. The single "open" order acts as the weekly cart. */
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: varchar("orderNumber", { length: 32 }).notNull().unique(),
  weekLabel: varchar("weekLabel", { length: 32 }).default("").notNull(),
  status: varchar("status", { length: 16 }).default("abierto").notNull(),
  notes: text("notes"),
  showPrices: boolean("showPrices").default(false).notNull(),
  showImages: boolean("showImages").default(true).notNull(),
  total: numeric("total", { precision: 14, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  closedAt: timestamp("closedAt"),
  receivedAt: timestamp("receivedAt"),
});
export type Order = typeof orders.$inferSelect;

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("orderId").notNull(),
    productId: integer("productId"),
    code: varchar("code", { length: 64 }).default("").notNull(),
    nameEs: varchar("nameEs", { length: 255 }).notNull(),
    nameEn: varchar("nameEn", { length: 255 }).default("").notNull(),
    system: varchar("system", { length: 160 }).default("").notNull(),
    size: varchar("size", { length: 160 }).default("").notNull(),
    unit: varchar("unit", { length: 16 }).default("pcs").notNull(),
    imageKey: varchar("imageKey", { length: 32 }).default("").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unitPrice", { precision: 12, scale: 2 }).default("0").notNull(),
    reference: varchar("reference", { length: 160 }).default("").notNull(),
    notes: varchar("notes", { length: 255 }).default("").notNull(),
    /** Copia de las piezas del instrumental al momento de agregarlo al pedido. */
    description: text("description"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => ({ orderIdx: index("order_items_order_idx").on(t.orderId) })
);
export type OrderItem = typeof orderItems.$inferSelect;

/** Singleton settings row (id = 1): brand + supplier + defaults. */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  companyName: varchar("companyName", { length: 160 }).default("ORTHOTECH MEDICAL SOLUTIONS").notNull(),
  tagline: varchar("tagline", { length: 200 }).default("").notNull(),
  address: varchar("address", { length: 255 }).default("").notNull(),
  phone: varchar("phone", { length: 80 }).default("").notNull(),
  email: varchar("email", { length: 160 }).default("").notNull(),
  supplierName: varchar("supplierName", { length: 200 }).default("").notNull(),
  supplierContact: varchar("supplierContact", { length: 255 }).default("").notNull(),
  discountPct: numeric("discountPct", { precision: 5, scale: 2 }).default("0").notNull(),
  defaultShowPrices: boolean("defaultShowPrices").default(false).notNull(),
  currency: varchar("currency", { length: 8 }).default("USD").notNull(),
  logoDataUrl: text("logoDataUrl"),
  catalogSeededAt: timestamp("catalogSeededAt"),
  /* --- Cotizaciones / contacto (agregado 2026-12: no afecta pedidos ni catálogo) --- */
  salesAdvisor: varchar("salesAdvisor", { length: 160 }).default("Jafet Jacek Cervantes Flores").notNull(),
  website: varchar("website", { length: 160 }).default("").notNull(),
  /** Correo que aparece en cotizaciones y como contacto (pedidos PDF siguen usando email). */
  quoteEmail: varchar("quoteEmail", { length: 160 }).default("admin.orthotech@gmail.com").notNull(),
  /** % de IVA aplicado a cada cotización (por defecto 16). */
  quoteTaxPct: numeric("quoteTaxPct", { precision: 5, scale: 2 }).default("16").notNull(),
  /** Moneda en que se cotiza (USD o MXN). */
  quoteCurrency: varchar("quoteCurrency", { length: 8 }).default("MXN").notNull(),
  /** % de pago inicial que se pide antes de entregar (50). */
  quoteDepositPct: numeric("quoteDepositPct", { precision: 5, scale: 2 }).default("50").notNull(),
  /** Tipo de cambio USD → MXN para prellenar precios de cotización (editable en Configuración). */
  quoteUsdMxnRate: numeric("quoteUsdMxnRate", { precision: 8, scale: 4 }).default("19.9").notNull(),
  quoteValidityDays: integer("quoteValidityDays").default(15).notNull(),
  quoteTerms: text("quoteTerms"),
  /** Siguiente número de cotización / cliente (se consumen y avanzan solos). */
  quoteNextNumber: integer("quoteNextNumber").default(270).notNull(),
  clientNextNumber: integer("clientNextNumber").default(104).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Settings = typeof settings.$inferSelect;


/* ------------------------------------------------------------------ */
/* Cotizaciones y clientes                                             */
/* ------------------------------------------------------------------ */

export const clients = pgTable(
  "clients",
  {
    id: serial("id").primaryKey(),
    clientNumber: integer("clientNumber").notNull().unique(),
    name: varchar("name", { length: 200 }).notNull(),
    contactName: varchar("contactName", { length: 160 }).default("").notNull(),
    email: varchar("email", { length: 160 }).default("").notNull(),
    phone: varchar("phone", { length: 80 }).default("").notNull(),
    address: varchar("address", { length: 255 }).default("").notNull(),
    city: varchar("city", { length: 120 }).default("").notNull(),
    rfc: varchar("rfc", { length: 20 }).default("").notNull(),
    notes: text("notes"),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  t => ({ nameIdx: index("clients_name_idx").on(t.name) })
);
export type Client = typeof clients.$inferSelect;

export const QUOTE_STATUSES = ["borrador", "enviada", "autorizada", "rechazada", "cancelada"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const quotes = pgTable(
  "quotes",
  {
    id: serial("id").primaryKey(),
    quoteNumber: integer("quoteNumber").notNull().unique(),
    clientId: integer("clientId").notNull(),
    status: varchar("status", { length: 16 }).$type<QuoteStatus>().default("borrador").notNull(),
    quoteDate: varchar("quoteDate", { length: 10 }).notNull(), // dd/mm/aaaa
    validUntil: varchar("validUntil", { length: 10 }).default("").notNull(),
    currency: varchar("currency", { length: 8 }).default("MXN").notNull(),
    taxPct: numeric("taxPct", { precision: 5, scale: 2 }).default("16").notNull(),
    depositPct: numeric("depositPct", { precision: 5, scale: 2 }).default("50").notNull(),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).default("0").notNull(),
    taxAmount: numeric("taxAmount", { precision: 14, scale: 2 }).default("0").notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).default("0").notNull(),
    /** Pagado acumulado (se mantiene al registrar / eliminar pagos). */
    paidAmount: numeric("paidAmount", { precision: 14, scale: 2 }).default("0").notNull(),
    requisition: varchar("requisition", { length: 120 }).default("").notNull(),
    terms: text("terms"),
    notes: text("notes"),
    authorizedAt: timestamp("authorizedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  t => ({ clientIdx: index("quotes_client_idx").on(t.clientId), statusIdx: index("quotes_status_idx").on(t.status) })
);
export type Quote = typeof quotes.$inferSelect;

export const quoteItems = pgTable(
  "quote_items",
  {
    id: serial("id").primaryKey(),
    quoteId: integer("quoteId").notNull(),
    productId: integer("productId"),
    code: varchar("code", { length: 64 }).default("").notNull(),
    nameEs: varchar("nameEs", { length: 255 }).notNull(),
    nameEn: varchar("nameEn", { length: 255 }).default("").notNull(),
    system: varchar("system", { length: 160 }).default("").notNull(),
    size: varchar("size", { length: 160 }).default("").notNull(),
    unit: varchar("unit", { length: 16 }).default("pcs").notNull(),
    imageKey: varchar("imageKey", { length: 32 }).default("").notNull(),
    description: text("description"),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unitPrice", { precision: 12, scale: 2 }).default("0").notNull(),
    lineSubtotal: numeric("lineSubtotal", { precision: 14, scale: 2 }).default("0").notNull(),
    lineTax: numeric("lineTax", { precision: 14, scale: 2 }).default("0").notNull(),
    lineTotal: numeric("lineTotal", { precision: 14, scale: 2 }).default("0").notNull(),
    sortOrder: integer("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => ({ quoteIdx: index("quote_items_quote_idx").on(t.quoteId) })
);
export type QuoteItem = typeof quoteItems.$inferSelect;

export const quotePayments = pgTable(
  "quote_payments",
  {
    id: serial("id").primaryKey(),
    quoteId: integer("quoteId").notNull(),
    clientId: integer("clientId").notNull(),
    paymentDate: varchar("paymentDate", { length: 10 }).notNull(), // dd/mm/aaaa
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    method: varchar("method", { length: 40 }).default("transferencia").notNull(),
    reference: varchar("reference", { length: 120 }).default("").notNull(),
    notes: varchar("notes", { length: 255 }).default("").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => ({ quoteIdx: index("quote_payments_quote_idx").on(t.quoteId), clientIdx: index("quote_payments_client_idx").on(t.clientId) })
);
export type QuotePayment = typeof quotePayments.$inferSelect;
