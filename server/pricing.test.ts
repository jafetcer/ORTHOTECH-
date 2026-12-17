import { describe, expect, it } from "vitest";
import { effectivePrice, fmtMoney, num, unitLabel } from "../client/src/lib/format";

describe("precio efectivo con descuento de proveedor", () => {
  it("aplica el descuento y redondea a centavos", () => {
    expect(effectivePrice("25.00", 0)).toBe(25);
    expect(effectivePrice("25.00", 30)).toBe(17.5);
    expect(effectivePrice("3.00", 33)).toBe(2.01);
    expect(effectivePrice("1.00", 0.5)).toBe(1); // 0.995 redondea a 1.00
    expect(effectivePrice("19.99", 15)).toBe(16.99); // 16.9915
  });
  it("limita el descuento entre 0 y 90 %", () => {
    expect(effectivePrice("100", -10)).toBe(100);
    expect(effectivePrice("100", 200)).toBe(10);
    expect(effectivePrice("100", "12.5")).toBe(87.5);
  });
  it("tolera valores vacíos o inválidos", () => {
    expect(effectivePrice("", 10)).toBe(0);
    expect(num(null)).toBe(0);
    expect(fmtMoney("12.5")).toBe("$12.50");
  });
  it("etiqueta unidades", () => {
    expect(unitLabel("set")).toBe("juego");
    expect(unitLabel(null)).toBe("pza");
    expect(unitLabel("box")).toBe("caja");
  });
});
