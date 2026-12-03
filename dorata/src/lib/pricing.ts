/**
 * Calculadora de precios (pura, sin acceso a datos). Todo en centavos de dólar.
 *
 * Margen = lo que te queda de cada venta después de pagar la pieza, el empaque y la comisión del pago,
 * como % del precio de venta. Para un margen m:
 *   precio = (costo + empaque + comisión fija) / (1 − m − comisión % − gastos variables %)
 * Luego se redondea HACIA ARRIBA al final elegido (x.99, x.95, x.00), así el margen nunca queda por debajo.
 */
export type Rounding = "none" | "x.99" | "x.00" | "x.95";
export type TierKey = "minimum" | "competitive" | "recommended" | "premium";

export type PricingParams = {
  packagingCents: number;   // empaque por venta (estuche, bolsa)
  feePct: number;           // comisión % de la pasarela de pago
  feeFixedCents: number;    // comisión fija por cobro
  variablePct: number;      // otros gastos que crecen con la venta (publicidad, etc.)
  rounding: Rounding;
  margins: { minimum: number | null; competitive: number | null; recommended: number | null; premium: number | null };
};

export type MarketRef = { priceCents: number; observedAt: string; comparable: boolean };
export type MarketSummary = { count: number; lowCents: number | null; medianCents: number | null; highCents: number | null; backed: boolean };
export type Position = "below" | "within" | "above" | null;

export type Tier = { key: TierKey; label: string; marginTarget: number; priceCents: number; profitCents: number; marginPct: number; position: Position };

export const TIER_LABEL: Record<TierKey, string> = {
  minimum: "Mínimo", competitive: "Competitivo", recommended: "Recomendado", premium: "Premium",
};

export function roundUp(rawCents: number, rounding: Rounding): number {
  const c = Math.ceil(rawCents - 1e-9);
  switch (rounding) {
    case "none": return c;
    case "x.00": return Math.ceil(c / 100) * 100;
    case "x.99": return Math.ceil((c + 1) / 100) * 100 - 1;
    case "x.95": return Math.ceil((c + 5) / 100) * 100 - 5;
  }
}

/** Precio sin redondear para un margen (en %). null si es imposible (margen + comisiones ≥ 100%). */
export function rawPriceFor(costCents: number, marginPct: number, p: PricingParams): number | null {
  const denom = 1 - marginPct / 100 - p.feePct / 100 - p.variablePct / 100;
  if (denom <= 0.0001) return null;
  return (costCents + p.packagingCents + p.feeFixedCents) / denom;
}

/** Lo que te queda de una venta a este precio, en centavos y en % del precio. */
export function profitAt(priceCents: number, costCents: number, p: PricingParams): { profitCents: number; marginPct: number } {
  const fees = priceCents * (p.feePct / 100) + p.feeFixedCents + priceCents * (p.variablePct / 100);
  const profit = priceCents - costCents - p.packagingCents - fees;
  return { profitCents: Math.round(profit), marginPct: priceCents > 0 ? Math.round((profit / priceCents) * 1000) / 10 : 0 };
}

export function summarizeMarket(refs: MarketRef[], today: Date, freshnessDays: number, minRefs: number): MarketSummary {
  const limit = today.getTime() - freshnessDays * 86_400_000;
  const prices = refs.filter((r) => r.comparable && new Date(r.observedAt).getTime() >= limit).map((r) => r.priceCents).sort((a, b) => a - b);
  if (!prices.length) return { count: 0, lowCents: null, medianCents: null, highCents: null, backed: false };
  const at = (i: number) => prices[i] ?? 0;
  const mid = Math.floor(prices.length / 2);
  const median = prices.length % 2 ? at(mid) : Math.round((at(mid - 1) + at(mid)) / 2);
  return { count: prices.length, lowCents: at(0), medianCents: median, highCents: at(prices.length - 1), backed: prices.length >= minRefs };
}

export function positionIn(priceCents: number, m: MarketSummary): Position {
  if (m.lowCents == null || m.highCents == null) return null;
  return priceCents < m.lowCents ? "below" : priceCents > m.highCents ? "above" : "within";
}

/**
 * Los precios por nivel. El "mínimo" usa tu margen mínimo; si no lo definiste, es el precio sin ganar ni perder.
 * Los demás niveles solo aparecen cuando definiste su margen (no se inventan).
 */
export function priceTiers(costCents: number, p: PricingParams, market?: MarketSummary): Tier[] {
  const out: Tier[] = [];
  const add = (key: TierKey, margin: number | null) => {
    if (margin == null) return;
    const raw = rawPriceFor(costCents, margin, p);
    if (raw == null) return;
    const price = roundUp(raw, p.rounding);
    const { profitCents, marginPct } = profitAt(price, costCents, p);
    out.push({ key, label: TIER_LABEL[key], marginTarget: margin, priceCents: price, profitCents, marginPct, position: market ? positionIn(price, market) : null });
  };
  add("minimum", p.margins.minimum ?? 0);
  add("competitive", p.margins.competitive);
  add("recommended", p.margins.recommended);
  add("premium", p.margins.premium);
  return out;
}

/** Convierte "29.99", "29,99" o "$29.99" a centavos. */
export function parseDollarsToCents(s: string): number | null {
  const t = s.replace(/[$\s]/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
