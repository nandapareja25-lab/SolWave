import { describe, expect, it } from "vitest";
import { RECEIPT_PATH, monthRange } from "@/lib/expenses";

describe("monthRange", () => {
  it("navega entre meses cruzando el año", () => {
    expect(monthRange("2026-12", "2026-12-04")).toEqual({ key: "2026-12", start: "2026-12-01", end: "2027-01-01", prev: "2026-11", next: "2027-01" });
    expect(monthRange("2027-01", "2026-12-04").prev).toBe("2026-12");
  });
  it("valores raros vuelven al mes actual", () => {
    expect(monthRange("2026-13", "2026-12-04").key).toBe("2026-12");
    expect(monthRange("x", "2026-12-04").key).toBe("2026-12");
    expect(monthRange(undefined, "2026-12-04").key).toBe("2026-12");
  });
});

describe("RECEIPT_PATH", () => {
  it("solo acepta la ruta que genera el formulario", () => {
    expect(RECEIPT_PATH.test("2026-12/0b5f0f0e-6c1e-4c7e-9c51-2f1d1a2b3c4d.pdf")).toBe(true);
    expect(RECEIPT_PATH.test("../otro/archivo.pdf")).toBe(false);
    expect(RECEIPT_PATH.test("2026-12/0b5f0f0e-6c1e-4c7e-9c51-2f1d1a2b3c4d.exe")).toBe(false);
  });
});
