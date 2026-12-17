import { cn } from "@/lib/utils";

export const QSTATUS_LABEL: Record<string, string> = {
  borrador: "Borrador",
  enviada: "Enviada",
  autorizada: "Autorizada",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
};

export const QSTATUS_STYLE: Record<string, string> = {
  borrador: "bg-[#eef1f5] text-[#2b3d5e] border-[#d5dbe3]",
  enviada: "bg-[#f6ecd9] text-[#8a5a12] border-[#ecd6a9]",
  autorizada: "bg-[#e5f2e8] text-[#22643a] border-[#bfe0c9]",
  rechazada: "bg-[#fbeae8] text-[#9b2c1f] border-[#f0c2bc]",
  cancelada: "bg-muted text-muted-foreground border-border",
};

export const PAY_LABEL: Record<string, string> = { sin_pago: "Sin pago", parcial: "Pago parcial", pagada: "Pagada" };
export const PAY_STYLE: Record<string, string> = {
  sin_pago: "bg-muted text-muted-foreground border-border",
  parcial: "bg-[#f6ecd9] text-[#8a5a12] border-[#ecd6a9]",
  pagada: "bg-steel-soft text-[#1b5f6b] border-[#b9dde2]",
};

export function QuoteStatusBadge({ status }: { status: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", QSTATUS_STYLE[status] ?? QSTATUS_STYLE.borrador)}>
      {QSTATUS_LABEL[status] ?? status}
    </span>
  );
}

export function PaymentBadge({ status, paid }: { status: string; paid: number }) {
  if (!paid && status === "sin_pago") return <span className="inline-flex items-center rounded-full border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">Sin pago</span>;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", PAY_STYLE[status] ?? PAY_STYLE.sin_pago)}>
      {PAY_LABEL[status] ?? status}
    </span>
  );
}

const nf = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const n = (v: number | string | null | undefined) => {
  const x = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
/** Monto con símbolo según la moneda de la cotización. */
export function qMoney(v: number | string | null | undefined, currency = "MXN") {
  return `${currency === "USD" ? "US$" : "$"}${nf.format(n(v))}`;
}

export function todayDmy() {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export function addDaysDmy(dmy: string, days: number) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy);
  if (!m) return "";
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]) + days);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export const isValidDmy = (s: string) => /^(\d{2})\/(\d{2})\/(\d{4})$/.test(s);
