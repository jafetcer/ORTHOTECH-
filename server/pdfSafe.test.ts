import { describe, expect, it } from "vitest";
import { pdfSafe } from "../client/src/lib/quotePdf";

describe("pdfSafe (fuentes estándar del PDF)", () => {
  it("normaliza símbolos de diámetro cirílicos/griegos del catálogo", () => {
    expect(pdfSafe("Ф8x360")).toBe("Ø8x360");
    expect(pdfSafe("Φ7x180")).toBe("Ø7x180");
    expect(pdfSafe("φ6x100")).toBe("Ø6x100");
    expect(pdfSafe("（4 mm）")).toBe("(4 mm)");
  });
  it("conserva acentos y signos propios del español y quita lo que la fuente no puede dibujar", () => {
    expect(pdfSafe("Dirección: Calle 45A — Mérida 50 % + IVA")).toBe("Dirección: Calle 45A - Mérida 50 % + IVA");
    expect(pdfSafe("标")).toBe("");
    expect(pdfSafe(null)).toBe("");
  });
});
