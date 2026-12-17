export const CATEGORY_LABELS: Record<string, string> = {
  plate: "Placas",
  screw: "Tornillos",
  nail: "Clavos",
  pin_wire: "Agujas y clavos K",
  instrument: "Instrumental",
  sterilization_box: "Cajas de esterilización",
  implant_other: "Otros productos",
};

export const UNIT_LABELS: Record<string, string> = {
  pcs: "pza",
  set: "juego",
  box: "caja",
  kit: "kit",
};

export const STATUS_LABELS: Record<string, string> = {
  abierto: "En curso",
  cerrado: "Cerrado",
  enviado: "Enviado",
  recibido: "Recibido",
};

export const STATUS_STYLES: Record<string, string> = {
  abierto: "bg-steel-soft text-[#1b5f6b] border-[#b9dde2]",
  cerrado: "bg-[#eef1f5] text-[#2b3d5e] border-[#d5dbe3]",
  enviado: "bg-[#f6ecd9] text-[#8a5a12] border-[#ecd6a9]",
  recibido: "bg-[#e5f2e8] text-[#22643a] border-[#bfe0c9]",
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function fmtMoney(n: number | string | null | undefined) {
  const v = typeof n === "string" ? Number(n) : (n ?? 0);
  return usd.format(Number.isFinite(v) ? v : 0);
}

export function num(n: number | string | null | undefined) {
  const v = typeof n === "string" ? Number(n) : (n ?? 0);
  return Number.isFinite(v) ? v : 0;
}

/** Price charged to the buyer after the supplier discount. */
export function effectivePrice(priceList: number | string, discountPct: number | string) {
  const p = num(priceList);
  const d = Math.min(90, Math.max(0, num(discountPct)));
  return Math.round(p * (1 - d / 100) * 100) / 100;
}

export function fmtDate(d: Date | string | null | undefined, withTime = false) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function unitLabel(u: string | null | undefined) {
  return UNIT_LABELS[u ?? "pcs"] ?? u ?? "pza";
}

/** Description with size appended for display in one line. */
export function productLabel(name: string, size?: string | null) {
  return size ? `${name} · ${size}` : name;
}

/** Price label: products without a printed price show "Sin precio" instead of $0.00. */
export function priceLabel(priceList: number | string) {
  return num(priceList) > 0 ? fmtMoney(priceList) : "Sin precio";
}
