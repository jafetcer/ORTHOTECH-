import { describe, expect, it } from "vitest";
import {
  addDaysDmy,
  balanceOf,
  computeLine,
  computeQuoteTotals,
  DEFAULT_TERMS,
  depositOf,
  isValidDmy,
  num,
  paymentStatusOf,
  renderTerms,
  todayDmy,
} from "./quotes";

describe("cotizaciones: cálculo de renglones", () => {
  it("reproduce el ejemplo del Excel (placa radio distal ×3, $3,964.00, IVA 16 %)", () => {
    const l = computeLine(3, 3964, 16);
    expect(l.subtotal).toBe(11892);
    expect(l.tax).toBe(1902.72);
    expect(l.total).toBe(13794.72);
    expect(depositOf(l.total, 50)).toBe(6897.36);
  });

  it("redondea a centavos sin errores de punto flotante", () => {
    const l = computeLine(3, 0.1, 16);
    expect(l.subtotal).toBe(0.3);
    expect(l.tax).toBe(0.05);
    expect(l.total).toBe(0.35);
    const l2 = computeLine(1, 123.45, 16);
    expect(l2.tax).toBe(19.75);
    expect(l2.total).toBe(143.2);
  });

  it("acepta precio en texto (decimal de MySQL) y cantidades grandes", () => {
    const l = computeLine(1000, "1234.56", "16.00");
    expect(l.subtotal).toBe(1234560);
    expect(l.tax).toBe(197529.6);
    expect(l.total).toBe(1432089.6);
  });

  it("IVA 0 % no agrega impuesto", () => {
    expect(computeLine(2, 500, 0)).toEqual({ subtotal: 1000, tax: 0, total: 1000 });
  });

  it("suma de totales = suma de renglones redondeados (sin descuadres)", () => {
    const items = [
      { quantity: 3, unitPrice: 3964 },
      { quantity: 7, unitPrice: 0.33 },
      { quantity: 1, unitPrice: 99.99 },
      { quantity: 12, unitPrice: 210.5 },
    ];
    const t = computeQuoteTotals(items, 16);
    expect(t.lines.length).toBe(4);
    const sumSub = t.lines.reduce((s, l) => s + l.subtotal, 0);
    const sumTax = t.lines.reduce((s, l) => s + l.tax, 0);
    expect(Math.round(sumSub * 100) / 100).toBe(t.subtotal);
    expect(Math.round(sumTax * 100) / 100).toBe(t.taxAmount);
    expect(t.total).toBe(Math.round((t.subtotal + t.taxAmount) * 100) / 100);
  });

  it("cotización vacía da totales en cero", () => {
    expect(computeQuoteTotals([], 16)).toEqual({ lines: [], subtotal: 0, taxAmount: 0, total: 0 });
  });

  it("valores inválidos no rompen (se tratan como 0)", () => {
    expect(num("abc")).toBe(0);
    expect(num(undefined)).toBe(0);
    expect(computeLine(1, "x", 16)).toEqual({ subtotal: 0, tax: 0, total: 0 });
  });
});

describe("cotizaciones: estado de cobro y saldo", () => {
  it("sin pagos", () => expect(paymentStatusOf(13794.72, 0)).toBe("sin_pago"));
  it("pago parcial", () => expect(paymentStatusOf(13794.72, 6897.36)).toBe("parcial"));
  it("pagada exacta", () => expect(paymentStatusOf(13794.72, 13794.72)).toBe("pagada"));
  it("pagada con tolerancia de centavos", () => expect(paymentStatusOf(100, "99.999")).toBe("pagada"));
  it("saldo", () => {
    expect(balanceOf(13794.72, 6897.36)).toBe(6897.36);
    expect(balanceOf(100, 150)).toBe(0);
  });
  it("anticipo por porcentaje", () => {
    expect(depositOf(1000, 50)).toBe(500);
    expect(depositOf(1000, 150)).toBe(1000);
    expect(depositOf(1000, -5)).toBe(0);
  });
});

describe("cotizaciones: fechas", () => {
  it("valida dd/mm/aaaa", () => {
    expect(isValidDmy("03/12/2026")).toBe(true);
    expect(isValidDmy("31/02/2026")).toBe(false);
    expect(isValidDmy("2026-12-03")).toBe(false);
    expect(isValidDmy("")).toBe(false);
  });
  it("suma días cruzando año", () => {
    expect(addDaysDmy("28/12/2026", 7)).toBe("04/01/2027");
    expect(addDaysDmy("03/12/2026", 15)).toBe("18/12/2026");
  });
  it("fecha de hoy en formato dmy", () => {
    expect(todayDmy(new Date(2026, 11, 3))).toBe("03/12/2026");
  });
});

describe("cotizaciones: términos", () => {
  it("reemplaza variables del pago inicial", () => {
    const t = renderTerms(null, 50, 6897.36);
    expect(t.length).toBe(3);
    expect(t[0]).toContain("50%");
    expect(t[2]).toContain("$6,897.36");
  });
  it("usa términos personalizados sin variables", () => {
    expect(renderTerms("Entrega en 48 h", 50, 0)).toEqual(["Entrega en 48 h"]);
  });
  it("plantilla por defecto tiene 3 términos", () => {
    expect(DEFAULT_TERMS.split("\n").length).toBe(3);
  });
});
