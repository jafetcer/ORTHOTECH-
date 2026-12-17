import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { parsePieces } from "@/components/SetPieces";
import { effectivePrice, fmtDate, fmtMoney, num, STATUS_LABELS, unitLabel } from "./format";

export type PdfOrder = {
  id: number;
  orderNumber: string;
  weekLabel: string;
  status: string;
  notes: string | null;
  total: string;
  createdAt: Date;
  closedAt: Date | null;
  items: Array<{
    id: number;
    code: string;
    nameEs: string;
    nameEn: string;
    system: string;
    size: string;
    unit: string;
    imageKey?: string;
    description?: string | null;
    quantity: number;
    unitPrice: string;
    reference: string;
    notes: string;
  }>;
};

export type PdfSettings = {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  supplierName: string;
  supplierContact: string;
  discountPct: string;
  currency: string;
  logoDataUrl: string | null;
};

export type PdfOptions = {
  showPrices: boolean;
  /** true => use effective price after supplier discount; false => list price */
  applyDiscount: boolean;
  /** true => incluye la foto del producto (extraída de la lista de precios) en cada renglón */
  showImages?: boolean;
  fileName?: string;
};

const NAVY: [number, number, number] = [27, 42, 68];
const STEEL: [number, number, number] = [43, 127, 142];
const INK: [number, number, number] = [22, 32, 47];
const MUTED: [number, number, number] = [100, 114, 138];
const LINE: [number, number, number] = [214, 221, 230];

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function productImageData(key: string) {
  try {
    const img = await loadImage(`/img/jpg/${key}.jpg`);
    const maxW = 150, maxH = 110;
    const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * s));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * s));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/jpeg", 0.82), w: canvas.width, h: canvas.height };
  } catch {
    return null;
  }
}

async function logoData(settings: PdfSettings) {
  try {
    const src = settings.logoDataUrl || "/orthotech-logo-sm.png";
    const img = await loadImage(src);
    const canvas = document.createElement("canvas");
    const maxW = 600;
    const ratio = img.naturalHeight / img.naturalWidth;
    canvas.width = Math.min(maxW, img.naturalWidth);
    canvas.height = Math.round(canvas.width * ratio);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/png"), ratio: canvas.height / canvas.width };
  } catch {
    return null;
  }
}

export async function buildOrderPdf(order: PdfOrder, settings: PdfSettings, opts: PdfOptions) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;
  const logo = await logoData(settings);

  // Header band
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageW, 100, "F");
  doc.setFillColor(...STEEL);
  doc.rect(0, 100, pageW, 3, "F");

  let textLeft = margin;
  if (logo) {
    const h = 54;
    const w = Math.min(110, h / logo.ratio);
    // white rounded plate behind logo
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 16, w + 20, h + 20, 6, 6, "F");
    doc.addImage(logo.dataUrl, "PNG", margin + 10, 26, w, h);
    textLeft = margin + w + 36;
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(settings.companyName || "ORTHOTECH MEDICAL SOLUTIONS", textLeft, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(205, 218, 238);
  if (settings.tagline) doc.text(settings.tagline, textLeft, 54);
  const contact = [settings.address, settings.phone, settings.email].filter(Boolean).join("  ·  ");
  if (contact) doc.text(contact, textLeft, 68, { maxWidth: pageW - textLeft - margin });

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("SOLICITUD DE PEDIDO", pageW - margin, 40, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`No. ${order.orderNumber}`, pageW - margin, 56, { align: "right" });
  doc.text(order.weekLabel || "", pageW - margin, 69, { align: "right" });

  // Info blocks
  let y = 128;
  doc.setTextColor(...MUTED);
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.text("PROVEEDOR", margin, y);
  doc.text("DATOS DEL PEDIDO", pageW / 2, y);
  y += 13;
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(settings.supplierName || "—", margin, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  if (settings.supplierContact) doc.text(settings.supplierContact, margin, y + 12, { maxWidth: pageW / 2 - margin - 10 });

  const info = [
    `Fecha de emisión: ${fmtDate(order.createdAt)}`,
    `Estado: ${STATUS_LABELS[order.status] ?? order.status}`,
    `Renglones: ${order.items.length}   ·   Unidades: ${order.items.reduce((s, i) => s + i.quantity, 0)}`,
  ];
  doc.setTextColor(...INK);
  info.forEach((t, i) => doc.text(t, pageW / 2, y + i * 12));

  y += 52;

  if (order.notes) {
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("NOTAS", margin, y);
    y += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    const lines = doc.splitTextToSize(order.notes, pageW - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 11 + 6;
  }

  const showPrices = opts.showPrices;
  // Fotos de producto: sólo se cargan las referencias usadas en este pedido
  const imgMap = new Map<string, { dataUrl: string; w: number; h: number }>();
  const showImages = opts.showImages !== false && order.items.some(it => it.imageKey);
  if (showImages) {
    const keys = Array.from(new Set(order.items.map(it => it.imageKey).filter((k): k is string => !!k)));
    const loaded = await Promise.all(keys.map(k => productImageData(k)));
    keys.forEach((k, i) => {
      const v = loaded[i];
      if (v) imgMap.set(k, v);
    });
  }
  const priceOf = (p: string) => (opts.applyDiscount ? effectivePrice(p, settings.discountPct) : num(p));

  const photo = showImages ? ["Foto"] : [];
  const head = showPrices
    ? [[...photo, "#", "Código", "Descripción", "Tamaño / medida", "Uds.", "P. unit. (USD)", "Importe (USD)", "Referencia / notas"]]
    : [[...photo, "#", "Código", "Descripción", "Tamaño / medida", "Uds.", "Referencia / notas"]];
  const body = order.items.map((it, i) => {
    const ref = [it.reference, it.notes].filter(Boolean).join(" · ");
    const u = it.unit !== "pcs" ? ` (${unitLabel(it.unit)})` : "";
    const setNote = it.description ? `\nIncluye ${parsePieces(it.description).reduce((s2, p) => s2 + p.qty, 0)} piezas (detalle al final)` : "";
    const base = [showImages ? "" : null, String(i + 1), it.code || "—", it.nameEs + u + setNote, it.size || "—", String(it.quantity)].filter(v => v !== null) as string[];
    return showPrices ? [...base, priceOf(it.unitPrice).toFixed(2), (priceOf(it.unitPrice) * it.quantity).toFixed(2), ref] : [...base, ref];
  });

  const o = showImages ? 1 : 0;
  const columnStyles: Record<number, object> = showPrices
    ? {
        ...(showImages ? ({ 0: { cellWidth: 78, halign: "center" } } as Record<number, object>) : ({} as Record<number, object>)),
        [0 + o]: { cellWidth: 24, halign: "center" },
        [1 + o]: { cellWidth: showImages ? 70 : 80, font: "courier" },
        [3 + o]: { cellWidth: showImages ? 80 : 92 },
        [4 + o]: { cellWidth: 34, halign: "center" },
        [5 + o]: { cellWidth: 62, halign: "right" },
        [6 + o]: { cellWidth: 66, halign: "right" },
      }
    : {
        ...(showImages ? ({ 0: { cellWidth: 78, halign: "center" } } as Record<number, object>) : ({} as Record<number, object>)),
        [0 + o]: { cellWidth: 24, halign: "center" },
        [1 + o]: { cellWidth: showImages ? 84 : 88, font: "courier" },
        [3 + o]: { cellWidth: showImages ? 86 : 100 },
        [4 + o]: { cellWidth: 36, halign: "center" },
      };

  autoTable(doc, {
    startY: y,
    head,
    body,
    margin: { left: margin, right: margin, top: 40, bottom: 60 },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8, cellPadding: 5, textColor: INK, lineColor: LINE, lineWidth: 0.5, overflow: "linebreak", ...(showImages ? { minCellHeight: 48 } : {}) },
    headStyles: { fillColor: STEEL, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5, halign: "left" },
    alternateRowStyles: { fillColor: [247, 249, 251] },
    columnStyles,
    didParseCell: data => {
      if (data.section === "body" && data.column.index === (showPrices ? 5 : 4) + o) data.cell.styles.halign = "center";
    },
    didDrawCell: data => {
      if (!showImages || data.section !== "body" || data.column.index !== 0) return;
      const it = order.items[data.row.index];
      const img = it?.imageKey ? imgMap.get(it.imageKey) : undefined;
      const { x, y, width, height } = data.cell;
      if (!img) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.5);
        doc.setTextColor(...MUTED);
        doc.text("Sin foto", x + width / 2, y + height / 2 + 2, { align: "center" });
        return;
      }
      const pad = 2.5;
      const s = Math.min((width - pad * 2) / img.w, (height - pad * 2) / img.h);
      const w = img.w * s, h = img.h * s;
      doc.addImage(img.dataUrl, "JPEG", x + (width - w) / 2, y + (height - h) / 2, w, h);
    },
  });

  // Detalle de instrumentales: piezas incluidas en cada set del pedido (2 columnas, 6.8 pt)
  type WithLast0 = jsPDF & { lastAutoTable?: { finalY: number } };
  const setLines = order.items.filter(it => it.description && parsePieces(it.description).length);
  let detailEnd = 0;
  if (setLines.length) {
    const pageH0 = doc.internal.pageSize.getHeight();
    const bottom0 = pageH0 - 66;
    const colW = (pageW - margin * 2) / 2 - 14;
    const lineH = 8.6;
    let sy = ((doc as WithLast0).lastAutoTable?.finalY ?? y) + 28;
    if (sy + 40 > bottom0) {
      doc.addPage();
      sy = 50;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY);
    doc.text("DETALLE DE INSTRUMENTALES", margin, sy);
    doc.setDrawColor(...STEEL);
    doc.setLineWidth(1);
    doc.line(margin, sy + 4, margin + 150, sy + 4);
    doc.setLineWidth(0.5);
    sy += 18;
    for (const it of setLines) {
      const pieces = parsePieces(it.description!);
      const total = pieces.reduce((s2, p) => s2 + p.qty, 0);
      const head = `${it.code || "—"}  ·  ${it.nameEs}  × ${it.quantity}   (${total} piezas, ${pieces.length} referencias)`;
      const headLines = doc.splitTextToSize(head, pageW - margin * 2) as string[];
      if (sy + headLines.length * 11 + lineH * 4 > bottom0) {
        doc.addPage();
        sy = 50;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(headLines, margin, sy);
      sy += headLines.length * 11 + 3;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(...MUTED);
      const lines = pieces.map(pc => doc.splitTextToSize(`${pc.qty} × ${pc.name}${pc.code ? `  (${pc.code})` : ""}`, colW) as string[]);
      let col = 0;
      let used = 0; // filas usadas en la columna actual
      let top = sy;
      const colTop = [sy, sy];
      const colRows = [0, 0];
      for (const ls of lines) {
        const rowsPerCol = Math.max(1, Math.floor((bottom0 - top) / lineH));
        if (used + ls.length > rowsPerCol && used > 0) {
          col++;
          used = 0;
          if (col > 1) {
            // nueva página: se repite el encabezado del set como continuación
            doc.addPage();
            sy = 50;
            top = sy + 10;
            colTop[0] = colTop[1] = top;
            colRows[0] = colRows[1] = 0;
            col = 0;
            doc.setFont("helvetica", "italic");
            doc.setFontSize(7);
            doc.setTextColor(...MUTED);
            doc.text(`${it.code || it.nameEs} (continuación)`, margin, sy);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(6.8);
          }
        }
        doc.text(ls, margin + col * (colW + 28), colTop[col] + used * lineH);
        used += ls.length;
        colRows[col] = used;
      }
      const blockRows = col > 1 ? Math.max(...colRows) : Math.max(colRows[0], colRows[1]);
      sy = (col >= 1 ? top : sy) + Math.max(blockRows, 1) * lineH + 14;
      detailEnd = Math.max(detailEnd, sy);
    }
  }

  // Totals
  type WithLast = jsPDF & { lastAutoTable?: { finalY: number } };
  let endY = Math.max(((doc as WithLast).lastAutoTable?.finalY ?? y) + 14, detailEnd + 14);
  if (showPrices) {
    const gross = order.items.reduce((s, it) => s + num(it.unitPrice) * it.quantity, 0);
    const net = order.items.reduce((s, it) => s + priceOf(it.unitPrice) * it.quantity, 0);
    const rows: Array<[string, string, boolean]> = opts.applyDiscount && num(settings.discountPct) > 0
      ? [
          ["Subtotal (precio de lista)", fmtMoney(gross), false],
          [`Descuento proveedor (${num(settings.discountPct)}%)`, `-${fmtMoney(gross - net)}`, false],
          ["Total neto", fmtMoney(net), true],
        ]
      : [["Total", fmtMoney(net), true]];
    const boxW = 230;
    const x = pageW - margin - boxW;
    const h = rows.length * 16 + 12;
    if (endY + h > doc.internal.pageSize.getHeight() - 60) {
      doc.addPage();
      endY = 50;
    }
    doc.setDrawColor(...LINE);
    doc.setFillColor(247, 249, 251);
    doc.roundedRect(x, endY, boxW, h, 4, 4, "FD");
    rows.forEach(([label, value, bold], i) => {
      const ry = endY + 18 + i * 16;
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(bold ? 10 : 8.5);
      doc.setTextColor(...(bold ? NAVY : MUTED));
      doc.text(label, x + 12, ry);
      doc.setTextColor(...INK);
      doc.text(value, x + boxW - 12, ry, { align: "right" });
    });
    endY += h + 10;
  }

  // Signature lines
  const pageH = doc.internal.pageSize.getHeight();
  if (endY + 70 > pageH - 60) {
    doc.addPage();
    endY = 60;
  }
  doc.setDrawColor(...LINE);
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const half = (pageW - margin * 2 - 40) / 2;
  doc.line(margin, endY + 34, margin + half, endY + 34);
  doc.line(margin + half + 40, endY + 34, pageW - margin, endY + 34);
  doc.text("Elaboró · Orthotech Medical Solutions", margin, endY + 46);
  doc.text("Recibió · Proveedor", margin + half + 40, endY + 46);

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE);
    doc.line(margin, pageH - 42, pageW - margin, pageH - 42);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(`${settings.companyName || "Orthotech"}  ·  Pedido ${order.orderNumber}  ·  ${new Date().toLocaleString("es-MX")}`, margin, pageH - 28);
    doc.text(`Página ${p} de ${pages}`, pageW - margin, pageH - 28, { align: "right" });
  }

  return doc;
}

export async function exportOrderPdf(order: PdfOrder, settings: PdfSettings, opts: PdfOptions) {
  const doc = await buildOrderPdf(order, settings, opts);
  const name = opts.fileName || `Pedido-${order.orderNumber}${opts.showPrices ? "-con-precios" : ""}.pdf`;
  doc.save(name);
  return name;
}

export async function previewOrderPdf(order: PdfOrder, settings: PdfSettings, opts: PdfOptions) {
  const doc = await buildOrderPdf(order, settings, opts);
  const url = doc.output("bloburl");
  window.open(url as unknown as string, "_blank");
}
