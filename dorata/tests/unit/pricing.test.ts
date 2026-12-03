import { describe, expect, it } from "vitest";
import { parseDollarsToCents, positionIn, priceTiers, profitAt, rawPriceFor, roundUp, summarizeMarket, type PricingParams } from "@/lib/pricing";

const base: PricingParams = {
  packagingCents: 100, feePct: 2.9, feeFixedCents: 30, variablePct: 0, rounding: "x.99",
  margins: { minimum: 30, competitive: 45, recommended: 55, premium: 65 },
};

describe("redondeo hacia arriba", () => {
  it("x.99 nunca baja el precio", () => {
    expect(roundUp(2134, "x.99")).toBe(2199);
    expect(roundUp(2199, "x.99")).toBe(2199);
    expect(roundUp(2200, "x.99")).toBe(2299);
    expect(roundUp(2101.2, "x.00")).toBe(2200);
    expect(roundUp(2196, "x.95")).toBe(2295);
    expect(roundUp(2194.5, "x.95")).toBe(2195);
    expect(roundUp(2194.5, "none")).toBe(2195);
  });
});

describe("precio por margen", () => {
  it("cumple el margen pedido después de comisión y empaque", () => {
    const raw = rawPriceFor(1120, 55, base)!;
    // (1120 + 100 + 30) / (1 − 0.55 − 0.029) = 1250 / 0.421
    expect(raw).toBeCloseTo(2969.12, 1);
    const p = profitAt(Math.ceil(raw), 1120, base);
    expect(p.marginPct).toBeGreaterThanOrEqual(55);
  });
  it("es imposible si margen + comisiones llegan al 100%", () => {
    expect(rawPriceFor(1000, 97.1, base)).toBeNull();
  });
  it("calcula los 4 niveles en orden y el margen real nunca queda debajo del pedido", () => {
    const t = priceTiers(1120, base);
    expect(t.map((x) => x.key)).toEqual(["minimum", "competitive", "recommended", "premium"]);
    expect(t.map((x) => x.priceCents)).toEqual([1899, 2499, 2999, 3899]);
    for (const x of t) expect(x.marginPct).toBeGreaterThanOrEqual(x.marginTarget);
    const prices = t.map((x) => x.priceCents);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
  });
  it("sin márgenes definidos solo muestra el precio para no perder", () => {
    const t = priceTiers(1000, { ...base, margins: { minimum: null, competitive: null, recommended: null, premium: null } });
    expect(t).toHaveLength(1);
    expect(t[0]?.key).toBe("minimum");
    expect(t[0]?.profitCents).toBeGreaterThanOrEqual(0);
  });
});

describe("mercado", () => {
  const today = new Date("2026-12-03T12:00:00Z");
  const refs = [
    { priceCents: 4500, observedAt: "2026-12-01", comparable: true },
    { priceCents: 8500, observedAt: "2026-11-20", comparable: true },
    { priceCents: 6000, observedAt: "2026-11-10", comparable: true },
    { priceCents: 90000, observedAt: "2026-12-01", comparable: false },  // oro sólido: no cuenta
    { priceCents: 1000, observedAt: "2025-01-01", comparable: true },    // vieja: no cuenta
  ];
  it("usa solo referencias comparables y recientes", () => {
    const m = summarizeMarket(refs, today, 180, 3);
    expect(m).toEqual({ count: 3, lowCents: 4500, medianCents: 6000, highCents: 8500, backed: true });
    expect(positionIn(4000, m)).toBe("below");
    expect(positionIn(5999, m)).toBe("within");
    expect(positionIn(9000, m)).toBe("above");
  });
  it("con pocas referencias no está respaldado por el mercado", () => {
    expect(summarizeMarket(refs.slice(0, 2), today, 180, 3).backed).toBe(false);
    expect(summarizeMarket([], today, 180, 3)).toMatchObject({ count: 0, backed: false });
  });
});

describe("lectura de montos", () => {
  it("acepta punto, coma y signo", () => {
    expect(parseDollarsToCents("29.99")).toBe(2999);
    expect(parseDollarsToCents("$29,9")).toBe(2990);
    expect(parseDollarsToCents("30")).toBe(3000);
    expect(parseDollarsToCents("abc")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
  });
});
