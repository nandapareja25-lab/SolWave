import { describe, expect, it } from "vitest";
import { packagingCost, profitView, realProfit, withDiscount, type ProfitInput } from "@/lib/profit";

const base: ProfitInput = {
  priceCents: 8999, acquisitionCents: 1618, importCents: 0, packagingCents: 250,
  feePct: 2.9, feeFixedCents: 30, otherPct: 0, warrantyPct: 5,
};

describe("profitView", () => {
  it("separa las 6 cifras con todos los datos", () => {
    const v = profitView(base);
    expect(v.acquisitionCents).toBe(1618);
    expect(v.totalCostCents).toBe(1868);           // 16.18 + 2.50 de empaque
    expect(v.grossCents).toBe(7131);               // 89.99 − 18.68
    // comisión 2.9 % (261) + 30 = 291 · garantía 450 · la publicidad es gasto real, no un %
    expect(v.deductions).toEqual({ feeCents: 291, warrantyCents: 450, otherCents: 0 });
    expect(v.estimatedCents).toBe(7131 - 291 - 450);
    expect(v.marginPct).toBe(71.0);
    expect(v.provisional).toBe(false);
    expect(v.profitIsCeiling).toBe(false);
  });

  it("un dato pendiente nunca cuenta como 0: marca provisional y tope", () => {
    const v = profitView({ ...base, packagingCents: null, warrantyPct: null });
    expect(v.pending).toEqual(["packaging", "warranty"]);
    expect(v.provisional).toBe(true);
    expect(v.costIsFloor).toBe(true);
    expect(v.profitIsCeiling).toBe(true);
    expect(v.deductions?.warrantyCents).toBeNull();
    expect(v.totalCostCents).toBe(1618);
  });

  it("sin costo o sin precio no inventa ganancia", () => {
    expect(profitView({ ...base, acquisitionCents: null }).grossCents).toBeNull();
    const p = profitView({ ...base, priceCents: null });
    expect(p.estimatedCents).toBeNull();
    expect(p.pending).toContain("price");
  });

  it("descuento de lanzamiento recalcula con el precio rebajado", () => {
    const d = withDiscount(base, 10)!;
    expect(d.grossCents).toBe(Math.round(8999 * 0.9) - 1868);
    expect(withDiscount(base, null)).toBeNull();
  });
});

describe("packagingCost", () => {
  it("suma insumos y devuelve null si alguno no tiene costo", () => {
    expect(packagingCost([{ unitCostUsd: 1.2, quantity: 1 }, { unitCostUsd: 0.05, quantity: 2 }])).toBe(130);
    expect(packagingCost([{ unitCostUsd: 1.2, quantity: 1 }, { unitCostUsd: null, quantity: 1 }])).toBeNull();
    expect(packagingCost([])).toBeNull();
  });
});

describe("realProfit", () => {
  it("usa el costo congelado de cada venta", () => {
    expect(realProfit([{ lineTotalCents: 8999, unitCostCents: 1618, quantity: 1 }])).toEqual({ units: 1, revenueCents: 8999, costCents: 1618, profitCents: 7381 });
    expect(realProfit([]).profitCents).toBeNull();
    expect(realProfit([{ lineTotalCents: 100, unitCostCents: null, quantity: 1 }]).profitCents).toBeNull();
  });
});
