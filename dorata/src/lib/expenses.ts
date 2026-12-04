/** Métodos de pago de un gasto (mismos valores que la base). */
export const PAYMENT_METHODS = ["cash", "transfer", "debit_card", "credit_card", "wallet", "paypal", "other"] as const;
export const PAYMENT_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  cash: "Efectivo", transfer: "Transferencia", debit_card: "Tarjeta débito", credit_card: "Tarjeta crédito",
  wallet: "Nequi / Daviplata", paypal: "PayPal", other: "Otro",
};

/** Comprobantes: carpeta por año-mes + nombre aleatorio. Solo se aceptan rutas con esta forma. */
export const RECEIPT_PATH = /^\d{4}-\d{2}\/[0-9a-f-]{36}\.(webp|jpg|jpeg|png|pdf)$/;
export const RECEIPT_TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

/** "2026-12" → { start: "2026-12-01", end: "2027-01-01" }; valores raros → mes de `today`. */
export function monthRange(m: string | undefined, today: string): { key: string; start: string; end: string; prev: string; next: string } {
  const key = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : today.slice(0, 7);
  const y = Number(key.slice(0, 4)), mo = Number(key.slice(5, 7));
  const fmt = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}`;
  const next = mo === 12 ? fmt(y + 1, 1) : fmt(y, mo + 1);
  const prev = mo === 1 ? fmt(y - 1, 12) : fmt(y, mo - 1);
  return { key, start: `${key}-01`, end: `${next}-01`, prev, next };
}

/** Valor escrito por una persona: "68.000" (pesos) o "45,50" / "45.50" (dólares) → número; "" → null; inválido → NaN. Igual que el servidor. */
export function parseAmount(raw: string, cop: boolean): number | null {
  let t = raw.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  t = cop ? t.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".") : t.replace(",", ".");
  return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

/** Tasas fuera de este rango se aceptan, pero se pide confirmarlas (suele ser un cero de más o de menos). */
export const FX_USUAL = { min: 2500, max: 6000 } as const;
