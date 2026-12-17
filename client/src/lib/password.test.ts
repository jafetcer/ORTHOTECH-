import { describe, expect, it } from "vitest";
import { generatePassword, PASSWORD_RULE } from "./password";

describe("contraseñas temporales", () => {
  it("cumple la política y no repite", () => {
    const set = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(14);
      expect(PASSWORD_RULE.test(p)).toBe(true);
      set.add(p);
    }
    expect(set.size).toBe(200);
  });
});
