import { describe, expect, it } from "vitest";
import { buildSearchText, normalizeText, tokenVariants, tokenizeQuery } from "./lib/normalize";

describe("normalizeText / tokenizeQuery", () => {
  it("unifica separadores de medida, coma decimal y unidades", () => {
    expect(tokenizeQuery("TORNILLO CORTICAL 3,5X20MM")).toEqual(["tornillo", "cortical", "3.5", "20"]);
    expect(tokenizeQuery("screw 3.5 * 24 mm")).toEqual(["screw", "3.5", "24"]);
    expect(tokenizeQuery("Placa   en T  3.5×20")).toEqual(["placa", "en", "t", "3.5", "20"]);
    expect(tokenizeQuery("doblador Φ3.5")).toEqual(["doblador", "3.5"]);
  });

  it("quita acentos y convierte sinónimos ES/EN", () => {
    expect(normalizeText("Esponjosa Ø6.5")).toContain("esponjosa");
    const v = tokenVariants("tornillo");
    expect(v).toContain("screw");
    expect(tokenVariants("agujeros")).toContain("orificios");
    expect(tokenVariants("spongiosa")).toContain("esponjosa");
    expect(tokenVariants("cancellous")).toContain("esponjosa");
    expect(tokenVariants("screws")).toContain("tornillo");
  });

  it("el texto indexable contiene nombre ES y EN", () => {
    const t = buildSearchText(["RSP3524", "Tornillo cortical de 3.5mm", "Cortical Screw 3.5", "3.5*24mm"]);
    expect(t).toContain("cortical screw");
    expect(t).toContain("3.5 x 24");
  });
});
