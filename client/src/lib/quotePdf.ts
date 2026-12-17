import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

/* Paleta tomada de la cotización en Excel del usuario */
const NAVY: [number, number, number] = [11, 37, 69];
const BLUE: [number, number, number] = [31, 111, 178];
const STEEL: [number, number, number] = [43, 127, 142];
const INK: [number, number, number] = [22, 32, 47];
const MUTED: [number, number, number] = [100, 114, 138];
const LINE: [number, number, number] = [170, 184, 204];
const ROW_A: [number, number, number] = [244, 247, 251];
const TOTAL_BOX: [number, number, number] = [220, 233, 247];

export type QuoteBranding = {
  companyName: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  salesAdvisor: string;
  logoDataUrl: string | null;
};

export type QuotePdfItem = {
  id?: number;
  code: string;
  nameEs: string;
  size: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: string;
  lineTax: string;
  lineTotal: string;
  description?: string | null;
};

export type QuotePdfData = {
  quote: {
    quoteNumber: number;
    status: string;
    quoteDate: string;
    validUntil: string;
    currency: string;
    taxPct: string;
    depositPct: string;
    subtotal: string;
    taxAmount: string;
    total: string;
    paidAmount: string;
    requisition: string;
    notes?: string | null;
  };
  client: { clientNumber: number; name: string; email: string; address: string; city: string; phone: string } | null;
  items: QuotePdfItem[];
  payments: Array<{ id: number; paymentDate: string; amount: number; method: string; reference: string }>;
  depositAmount: number;
  terms: string[];
  branding: QuoteBranding;
};

export const QUOTE_STATUS_TEXT: Record<string, string> = {
  borrador: "BORRADOR",
  enviada: "ENVIADA",
  autorizada: "AUTORIZADA",
  rechazada: "RECHAZADA",
  cancelada: "CANCELADA",
};

/**
 * Las fuentes estándar del PDF (Helvetica/WinAnsi) solo cubren Latin-1. El catálogo trae
 * símbolos de diámetro Ф/Φ/φ (cirílico/griego) y paréntesis de ancho completo que rompen
 * el espaciado y el ajuste de línea. Se normalizan al renderizar (sin tocar el catálogo).
 */
export function pdfSafe(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/[ФфΦφϕᴓ∅]/g, "Ø")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[［【]/g, "[").replace(/[］】]/g, "]")
    .replace(/[–—]/g, "-")
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^\u0000-\u00FF\u20AC]/g, "");
}

const n = (v: number | string | null | undefined) => {
  const x = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(x) ? x : 0;
};

function money(v: number | string, currency: string) {
  const sym = currency === "USD" ? "US$" : "$";
  return `${sym}${n(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function logoData(logoDataUrl: string | null) {
  try {
    const img = await loadImage(logoDataUrl || "/orthotech-logo-sm.png");
    const c = document.createElement("canvas");
    c.width = Math.min(600, img.naturalWidth);
    c.height = Math.round(c.width * (img.naturalHeight / img.naturalWidth));
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/png");
    // Versión gris (conserva transparencia) para la marca de agua.
    const g = document.createElement("canvas");
    g.width = c.width;
    g.height = c.height;
    const gx = g.getContext("2d")!;
    gx.drawImage(img, 0, 0, g.width, g.height);
    const px = gx.getImageData(0, 0, g.width, g.height);
    const d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = Math.min(255, Math.round(lum * 0.35 + 110)); // gris medio-oscuro uniforme
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    gx.putImageData(px, 0, 0);
    return { dataUrl, gray: g.toDataURL("image/png"), ratio: c.height / c.width };
  } catch {
    return null;
  }
}

type Logo = { dataUrl: string; gray?: string; ratio: number };

/** Marca de agua grande y centrada del logo Orthotech en todas las páginas. */
function drawWatermark(doc: jsPDF, logo: Logo | null | undefined) {
  if (!logo?.gray) return;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const w = pageW * 0.58;
  const h = w * logo.ratio;
  const x = (pageW - w) / 2;
  const y = 120 + (pageH - 34 - 120 - h) / 2;
  const pages = doc.getNumberOfPages();
  const current = doc.getCurrentPageInfo().pageNumber;
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setGState(new (doc as any).GState({ opacity: 0.085 }));
    doc.addImage(logo.gray, "PNG", x, y, w, h, "wm", "NONE");
    doc.setGState(new (doc as any).GState({ opacity: 1 }));
  }
  doc.setPage(current);
}

function save(doc: jsPDF, fileName: string) {
  doc.save(fileName);
}

/** Encabezado y pie comunes a todas las páginas de un documento Orthotech. */
function drawPageChrome(doc: jsPDF, b: QuoteBranding, title: string, subtitle: string, logo?: { dataUrl: string; ratio: number } | null) {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageW, 58, "F");
  doc.setFillColor(...STEEL);
  doc.rect(0, 58, pageW, 3, "F");
  let x = margin;
  if (logo) {
    const h = 30;
    const w = Math.min(90, h / logo.ratio);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 12, w + 12, 36, 4, 4, "F");
    doc.addImage(logo.dataUrl, "PNG", margin + 6, 15, w, h);
    x = margin + w + 22;
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(pdfSafe(b.companyName || "ORTHOTECH MEDICAL SOLUTIONS").toUpperCase(), x, 27);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(205, 218, 238);
  doc.text([b.phone, b.email].filter(Boolean).join("  ·  "), x, 42);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, pageW - margin, 27, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(subtitle, pageW - margin, 42, { align: "right" });
}

function drawFooter(doc: jsPDF, b: QuoteBranding, message: string) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  const y = pageH - 46;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.5);
  doc.line(margin, y - 8, pageW - margin, y - 8);
  doc.setTextColor(...MUTED);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(message, margin, y + 4, { maxWidth: pageW - margin * 2 - 60 });
  const pages = doc.getNumberOfPages();
  doc.text(`Página ${doc.getCurrentPageInfo().pageNumber} de ${pages}`, pageW - margin, y + 4, { align: "right" });
}

/* ------------------------------------------------------------------ */
/* COTIZACIÓN                                                           */
/* ------------------------------------------------------------------ */

export async function buildQuotePdf(data: QuotePdfData) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;
  const innerW = pageW - margin * 2;
  const q = data.quote;
  const b = data.branding;
  const cur = q.currency || "MXN";
  const logo = await logoData(b.logoDataUrl);

  /* --- Encabezado tipo Excel --- */
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, 88, "F");
  doc.setFillColor(...STEEL);
  doc.rect(0, 88, pageW, 2, "F");

  let x = margin;
  if (logo) {
    const h = 46;
    const w = Math.min(100, h / logo.ratio);
    doc.addImage(logo.dataUrl, "PNG", margin, 18, w, h);
    x = margin + w + 14;
  }
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(pdfSafe(b.companyName || "OrthoTech Medical Solutions"), x, 40);
  doc.setTextColor(...INK);
  doc.setFontSize(20);
  doc.text("COTIZACIÓN", pageW - margin, 38, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`No. ${q.quoteNumber}`, pageW - margin, 54, { align: "right" });

  /* --- Empresa (izquierda) + datos (derecha) --- */
  let y = 108;
  const label = (t: string, xx: number, yy: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(t.toUpperCase(), xx, yy);
  };
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const valueLines = (t: string, maxW: number) => {
    const text = pdfSafe(t) || "—";
    return doc.splitTextToSize(text, maxW) as string[];
  };
  const leftW = innerW * 0.52;
  const rows: Array<[string, string]> = [
    ["Dirección", b.address],
    ["Ciudad", b.city],
    ["Sitio web", b.website],
    ["Teléfono", b.phone],
    ["E-mail", b.email],
    ["Asesor de venta", b.salesAdvisor],
  ];
  let ly = y;
  for (const [k, v] of rows) {
    const lines = valueLines(v, leftW - 96);
    label(k, margin, ly);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(lines, margin + 92, ly, { lineHeightFactor: 1.25 });
    ly += Math.max(1, lines.length) * 11.5 + 3.5; // la siguiente fila baja según las líneas usadas
  }
  const rx = margin + innerW * 0.58;
  const rw = innerW - innerW * 0.58;
  const rlabel = rx;
  const rval = pageW - margin;
  const field = (k: string, v: string, yy: number) => {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(rlabel, yy + 4, rval, yy + 4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(k, rlabel, yy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(v) || "—", rval, yy, { align: "right" });
  };
  field("FECHA", q.quoteDate, y);
  field("COTIZACIÓN #", String(q.quoteNumber), y + 18);
  field("CLIENTE ID", String(data.client?.clientNumber ?? "—"), y + 36);
  field("VÁLIDO HASTA", q.validUntil, y + 54);
  field("ESTADO", QUOTE_STATUS_TEXT[q.status] ?? q.status.toUpperCase(), y + 72);

  y = Math.max(ly, y + 72 + 14) + 8;

  /* --- Cliente (banda navy) --- */
  doc.setFillColor(...NAVY);
  doc.rect(margin, y, innerW, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("CLIENTE", margin + 6, y + 11);
  y += 16;
  const c = data.client;
  const cols = [
    { k: "Nombre", v: c?.name ?? "", w: 0.26 },
    { k: "Email", v: c?.email ?? "", w: 0.26 },
    { k: "Dirección", v: c?.address ?? "", w: 0.2 },
    { k: "Ciudad", v: c?.city ?? "", w: 0.14 },
    { k: "Teléfono", v: c?.phone ?? "", w: 0.14 },
  ];
  let cx = margin;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const wrapped = cols.map(col => doc.splitTextToSize(pdfSafe(col.v) || "—", innerW * col.w - 8) as string[]);
  const maxLines = Math.max(...wrapped.map(l => l.length), 1);
  const rowH = 14 + maxLines * 10;
  cols.forEach((col, i) => {
    const w = innerW * col.w;
    doc.rect(cx, y, w, rowH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(col.k.toUpperCase(), cx + 4, y + 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    doc.text(wrapped[i], cx + 4, y + 20, { lineHeightFactor: 1.2 });
    cx += w;
  });
  y += rowH + 12;

  /* --- Tabla --- */
  const desc = (it: QuotePdfItem) => {
    const unit = it.unit && !/^(pcs|pieza|pz)$/i.test(it.unit) ? `  ·  ${it.unit}` : "";
    const base = it.size ? `${it.nameEs} · ${it.size}${unit}` : `${it.nameEs}${unit}`;
    return pdfSafe(base);
  };
  const body = data.items.map(it => [
    pdfSafe(it.code),
    desc(it),
    String(it.quantity),
    money(it.unitPrice, cur),
    money(it.lineSubtotal, cur),
    money(it.lineTax, cur),
    money(it.lineTotal, cur),
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 84, bottom: 70 },
    head: [["CODIGO", "DESCRIPCIÓN", "CANT.", "PRECIO", "SUB-TOTAL", "IMPUESTO", "TOTAL"]],
    body: body.length ? body : [["", "Sin renglones", "", "", "", "", ""]],
    theme: "grid",
    showHead: "everyPage",
    styles: { font: "helvetica", fontSize: 8, textColor: INK, lineColor: LINE, lineWidth: 0.5, cellPadding: 5, valign: "middle", overflow: "linebreak" },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5, halign: "center" },
    alternateRowStyles: { fillColor: ROW_A },
    // La descripción no lleva ancho fijo: toma el espacio restante y baja de renglón si hace falta.
    columnStyles: {
      0: { cellWidth: 60, fontStyle: "bold", fontSize: 7.5 },
      1: { halign: "left" },
      2: { cellWidth: 34, halign: "center" },
      3: { cellWidth: 68, halign: "right", fontSize: 7.5 },
      4: { cellWidth: 68, halign: "right", fontSize: 7.5 },
      5: { cellWidth: 62, halign: "right", fontSize: 7.5 },
      6: { cellWidth: 70, halign: "right", fontStyle: "bold", fontSize: 7.5 },
    },
    didDrawPage: p => {
      if ((p.pageNumber ?? 1) > 1) drawPageChrome(doc, b, "COTIZACIÓN", `No. ${q.quoteNumber}  ·  ${pdfSafe(c?.name ?? "")}`, logo);
    },
  });
  let ty = (doc as any).lastAutoTable.finalY as number;

  if (q.requisition) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Requi: ${pdfSafe(q.requisition)}`, margin + 4, ty + 12);
  }

  /* --- Totales --- */
  const sub = n(q.subtotal);
  const tax = n(q.taxAmount);
  const total = n(q.total);
  const paid = n(q.paidAmount);
  const boxW = 250;
  const bx = pageW - margin - boxW;
  const totals = [
    ["Subtotal", money(sub, cur), false],
    [`Total Impuesto (${n(q.taxPct)} %)`, money(tax, cur), false],
    ["TOTAL", money(total, cur), true],
  ] as const;
  let by = ty + 8;
  for (const [k, v, strong] of totals) {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.rect(bx, by, boxW, 18, strong ? "F" : "S");
    if (strong) {
      doc.setFillColor(...TOTAL_BOX);
      doc.rect(bx, by, boxW, 18, "F");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(k, bx + 6, by + 12);
    doc.text(v, pageW - margin - 6, by + 12, { align: "right" });
    by += 18;
  }
  let y2 = by + 10;

  if (paid > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`Pagado: ${money(paid, cur)}   ·   Saldo: ${money(Math.max(0, total - paid), cur)}`, pageW - margin, y2, { align: "right" });
    y2 += 14;
  }

  /* --- Términos y condiciones --- */
  doc.setFillColor(...NAVY);
  doc.rect(margin, y2, innerW, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("TÉRMINOS Y CONDICIONES", margin + 6, y2 + 11);
  y2 += 24;
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  data.terms.forEach((t, i) => {
    const lines = doc.splitTextToSize(`${i + 1}.  ${pdfSafe(t)}`, innerW - 12);
    doc.text(lines, margin + 6, y2);
    y2 += lines.length * 12 + 3;
  });

  /* --- Aceptación --- */
  y2 += 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("ACEPTACIÓN DEL CLIENTE (FIRMAR A CONTINUACIÓN)", margin, y2);
  y2 += 16;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.5);
  doc.line(margin, y2 + 22, margin + innerW * 0.36, y2 + 22);
  doc.line(margin + innerW * 0.46, y2 + 22, margin + innerW * 0.7, y2 + 22);
  doc.line(margin + innerW * 0.78, y2 + 22, pageW - margin, y2 + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("Firma y sello del cliente", margin, y2 + 33);
  doc.text("Nombre del cliente", margin + innerW * 0.46, y2 + 33);
  doc.text("Fecha", margin + innerW * 0.78, y2 + 33);

  /* --- Pie --- */
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    drawFooter(doc, b, "Si usted tiene alguna pregunta sobre esta cotización, por favor, póngase en contacto con nosotros.");
  }
  const lastH = doc.internal.pageSize.getHeight();
  doc.setPage(pages);
  doc.setFillColor(...NAVY);
  doc.rect(0, lastH - 34, pageW, 34, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(`OrthoTech Solutions  |  Teléfono: ${b.phone || "—"}  |  E-mail: ${b.email || "—"}`, pageW / 2, lastH - 19, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("¡Gracias por hacer negocios con nosotros!", pageW / 2, lastH - 8, { align: "center" });

  // Marca de agua: logo grande al centro de cada hoja, por debajo del sello de estado.
  drawWatermark(doc, logo);
  if (q.status === "cancelada" || q.status === "rechazada") {
    doc.setPage(pages);
    doc.setTextColor(200, 40, 40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(70);
    doc.text(QUOTE_STATUS_TEXT[q.status], pageW / 2, lastH / 2, { align: "center", angle: 30 });
  }

  save(doc, `Cotizacion-${q.quoteNumber}-${(c?.name ?? "cliente").replace(/[^\w]+/g, "_").slice(0, 30)}.pdf`);
  return doc;
}

/* ------------------------------------------------------------------ */
/* ESTADO DE CUENTA                                                     */
/* ------------------------------------------------------------------ */

export type StatementData = {
  client: { clientNumber: number; name: string; contactName: string; email: string; phone: string; address: string; city: string; rfc: string };
  generatedAt: string;
  quotes: Array<{
    id: number;
    quoteNumber: number;
    status: string;
    statusLabel: string;
    quoteDate: string;
    validUntil: string;
    currency: string;
    subtotal: string;
    taxAmount: string;
    total: string;
    paid: number;
    balance: number;
    paymentStatus: "sin_pago" | "parcial" | "pagada";
    requisition: string;
  }>;
  payments: Array<{ id: number; paymentDate: string; amount: number; method: string; reference: string; quoteNumber: number | null }>;
  totals: { quoted: number; paid: number; balance: number; pendingAuthorization: number; rejected: number; cancelled: number; count: number; authorizedCount: number };
};

const PAY_LABEL = { sin_pago: "Sin pago", parcial: "Pago parcial", pagada: "Pagada" } as const;

export async function buildStatementPdf(data: StatementData, branding: QuoteBranding, currency = "MXN") {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;
  const c = data.client;
  const logo = await logoData(branding.logoDataUrl);
  drawPageChrome(doc, branding, "ESTADO DE CUENTA", `Cliente ${c.clientNumber}  ·  ${data.generatedAt}`, logo);

  autoTable(doc, {
    startY: 78,
    margin: { left: margin, right: margin, bottom: 70 },
    head: [[{ content: "CLIENTE", colSpan: 1 }, { content: `${c.name}   ·   ID ${c.clientNumber}`, colSpan: 3 }]],
    body: [
      ["Email", pdfSafe(c.email) || "—", "Teléfono", pdfSafe(c.phone) || "—"],
      ["Dirección", pdfSafe(c.address) || "—", "Ciudad", pdfSafe(c.city) || "—"],
      ["RFC", c.rfc || "—", "", ""],
    ],
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.5, textColor: INK, lineColor: LINE, lineWidth: 0.5, cellPadding: 4 },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 9 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 60, textColor: MUTED, fontSize: 7.5 }, 1: { cellWidth: "auto" }, 2: { fontStyle: "bold", cellWidth: 60, textColor: MUTED, fontSize: 7.5 }, 3: { cellWidth: 120 } },
    didDrawPage: p => {
      if ((p.pageNumber ?? 1) > 1) drawPageChrome(doc, branding, "ESTADO DE CUENTA", c.name, logo);
    },
  });
  let y = ((doc as any).lastAutoTable.finalY as number) + 14;

  doc.setFillColor(...NAVY);
  doc.rect(margin, y, pageW - margin * 2, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("COTIZACIONES", margin + 6, y + 11);
  y += 16;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 70 },
    head: [["#", "FECHA", "ESTADO", "TOTAL", "PAGADO", "SALDO", "COBRO"]],
    body: data.quotes.map(r => [
      String(r.quoteNumber),
      r.quoteDate,
      r.statusLabel,
      money(r.total, r.currency),
      money(r.paid, r.currency),
      money(r.balance, r.currency),
      PAY_LABEL[r.paymentStatus],
    ]),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8, textColor: INK, lineColor: LINE, lineWidth: 0.5, cellPadding: 4 },
    headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
    alternateRowStyles: { fillColor: ROW_A },
    columnStyles: { 0: { halign: "center", cellWidth: 40, fontStyle: "bold" }, 1: { halign: "center" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right", fontStyle: "bold" }, 6: { halign: "center" } },
  });
  y = ((doc as any).lastAutoTable.finalY as number) + 14;

  doc.setFillColor(...NAVY);
  doc.rect(margin, y, pageW - margin * 2, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("PAGOS RECIBIDOS", margin + 6, y + 11);
  y += 16;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 70 },
    head: [["FECHA", "COTIZACIÓN", "MÉTODO", "REFERENCIA", "MONTO"]],
    body: data.payments.map(p => [p.paymentDate, p.quoteNumber ? `#${p.quoteNumber}` : "—", p.method, p.reference || "—", money(p.amount, currency)]),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8, textColor: INK, lineColor: LINE, lineWidth: 0.5, cellPadding: 4 },
    headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
    alternateRowStyles: { fillColor: ROW_A },
    columnStyles: { 0: { halign: "center" }, 1: { halign: "center", fontStyle: "bold" }, 4: { halign: "right", fontStyle: "bold" } },
  });
  y = ((doc as any).lastAutoTable.finalY as number) + 14;

  const t = data.totals;
  const rows: Array<[string, string]> = [
    ["Autorizado", money(t.quoted, currency)],
    ["Pagado", money(t.paid, currency)],
    ["SALDO POR COBRAR", money(t.balance, currency)],
    ["En proceso (borrador / enviada)", money(t.pendingAuthorization, currency)],
    ["Rechazadas", money(t.rejected, currency)],
    ["Canceladas", money(t.cancelled, currency)],
  ];
  autoTable(doc, {
    startY: y,
    margin: { left: pageW / 2, right: margin, bottom: 70 },
    body: rows,
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.5, textColor: INK, lineColor: LINE, lineWidth: 0.5, cellPadding: 5 },
    columnStyles: { 0: { cellWidth: "auto" }, 1: { halign: "right", cellWidth: 90 } },
    didParseCell: h => {
      if (h.row.index === 2 && h.section === "body") {
        h.cell.styles.fillColor = TOTAL_BOX;
        h.cell.styles.fontStyle = "bold";
      }
    },
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    drawFooter(doc, branding, "Documento informativo generado desde el sistema Orthotech. Si usted tiene alguna pregunta, por favor, póngase en contacto con nosotros.");
  }
  save(doc, `Estado-de-cuenta-${c.clientNumber}-${c.name.replace(/[^\w]+/g, "_").slice(0, 30)}.pdf`);
  return doc;
}
