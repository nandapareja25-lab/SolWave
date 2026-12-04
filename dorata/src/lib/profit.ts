/**
 * Ganancia por pieza (pura, sin acceso a datos). Todo en centavos de dólar.
 *
 * Seis cifras, separadas a propósito:
 *  1. Costo original de adquisición: lo que pagaste al proveedor por la pieza (o la suma de las piezas de un conjunto).
 *  2. Costo total: adquisición + gastos de traerla + empaque de esa pieza.
 *  3. Ganancia bruta: precio − costo total.
 *  4. Ganancia estimada: bruta − comisión del pago − publicidad − reserva de garantía − otros gastos %.
 *  5. Ganancia real después de la venta: sale de los pedidos cobrados (ver `realProfit`).
 *  6. Margen: ganancia estimada ÷ precio.
 *
 * Regla de oro: un dato PENDIENTE nunca vale 0. Si falta el empaque, la publicidad o la reserva, la cifra
 * se marca "provisional" y se presenta como tope ("hasta US$X"): la ganancia real será igual o menor.
 */
export type Pending = "price" | "cost" | "packaging" | "ads" | "warranty";

export const PENDING_LABEL: Record<Pending, string> = {
  price: "precio de venta",
  cost: "costo en dólares",
  packaging: "costo del empaque",
  ads: "porcentaje de publicidad",
  warranty: "reserva de garantía",
};

export type ProfitInput = {
  priceCents: number | null;          // precio vigente, o el propuesto si aún no tiene
  acquisitionCents: number | null;    // pagado al proveedor (null = sin costo en dólares)
  importCents: number;                // gastos de traerla ya repartidos en la compra
  packagingCents: number | null;      // null = sin tipo de empaque o con un insumo sin costo
  feePct: number;
  feeFixedCents: number;
  otherPct: number;                   // merma u otros gastos que crecen con la venta
  adsPct: number | null;              // null = sin definir
  warrantyPct: number | null;         // null = sin definir
};

export type ProfitView = {
  acquisitionCents: number | null;
  totalCostCents: number | null;
  grossCents: number | null;
  estimatedCents: number | null;
  marginPct: number | null;
  deductions: { feeCents: number; adsCents: number | null; warrantyCents: number | null; otherCents: number } | null;
  /** Lo que falta. Si hay algo, las cifras afectadas son un tope, no un valor final. */
  pending: Pending[];
  provisional: boolean;
  /** true = el costo total no incluye el empaque (falta), así que el costo real es mayor. */
  costIsFloor: boolean;
  /** true = la ganancia bruta/estimada es un tope ("hasta"). */
  profitIsCeiling: boolean;
};

const pctOf = (cents: number, pct: number) => Math.round((cents * pct) / 100);

export function profitView(i: ProfitInput): ProfitView {
  const pending: Pending[] = [];
  if (i.priceCents == null || i.priceCents <= 0) pending.push("price");
  if (i.acquisitionCents == null) pending.push("cost");
  if (i.packagingCents == null) pending.push("packaging");
  if (i.adsPct == null) pending.push("ads");
  if (i.warrantyPct == null) pending.push("warranty");

  const price = i.priceCents != null && i.priceCents > 0 ? i.priceCents : null;
  const totalCost = i.acquisitionCents == null ? null : i.acquisitionCents + i.importCents + (i.packagingCents ?? 0);
  const gross = price != null && totalCost != null ? price - totalCost : null;
  let deductions: ProfitView["deductions"] = null, estimated: number | null = null, margin: number | null = null;
  if (price != null && gross != null) {
    deductions = {
      feeCents: pctOf(price, i.feePct) + i.feeFixedCents,
      adsCents: i.adsPct == null ? null : pctOf(price, i.adsPct),
      warrantyCents: i.warrantyPct == null ? null : pctOf(price, i.warrantyPct),
      otherCents: pctOf(price, i.otherPct),
    };
    estimated = gross - deductions.feeCents - (deductions.adsCents ?? 0) - (deductions.warrantyCents ?? 0) - deductions.otherCents;
    margin = Math.round((estimated / price) * 1000) / 10;
  }
  const packagingMissing = i.packagingCents == null;
  return {
    acquisitionCents: i.acquisitionCents, totalCostCents: totalCost, grossCents: gross, estimatedCents: estimated, marginPct: margin,
    deductions, pending, provisional: pending.length > 0,
    costIsFloor: packagingMissing && totalCost != null,
    profitIsCeiling: packagingMissing || i.adsPct == null || i.warrantyPct == null,
  };
}

/** Ganancia estimada si se vende con el descuento de lanzamiento (mismas reglas, precio rebajado). */
export function withDiscount(i: ProfitInput, discountPct: number | null): ProfitView | null {
  if (discountPct == null || discountPct <= 0 || i.priceCents == null || i.priceCents <= 0) return null;
  return profitView({ ...i, priceCents: Math.round(i.priceCents * (1 - discountPct / 100)) });
}

/** Costo de un tipo de empaque: suma de sus insumos. null si algún insumo aún no tiene costo (nunca 0). */
export function packagingCost(items: { unitCostUsd: number | null; quantity: number }[]): number | null {
  if (!items.length) return null;
  let total = 0;
  for (const it of items) {
    if (it.unitCostUsd == null) return null;
    total += it.unitCostUsd * 100 * it.quantity;
  }
  return Math.round(total);
}

/** Ganancia real de lo ya vendido: ingreso cobrado − costo congelado de cada pieza vendida. */
export function realProfit(sold: { lineTotalCents: number; unitCostCents: number | null; quantity: number }[]): {
  units: number; revenueCents: number; costCents: number | null; profitCents: number | null;
} {
  let units = 0, revenue = 0, cost = 0, missing = false;
  for (const s of sold) {
    units += s.quantity; revenue += s.lineTotalCents;
    if (s.unitCostCents == null) missing = true; else cost += s.unitCostCents * s.quantity;
  }
  return { units, revenueCents: revenue, costCents: missing ? null : cost, profitCents: missing || !units ? null : revenue - cost };
}
