import { formatUSD } from "@/lib/money";

/** Motivos por los que un código no aplica (mismos textos que el pago), en el idioma de la tienda. */
const ES: Record<string, string> = {
  DISCOUNT_INVALID: "Ese código no existe, ya venció o todavía no está activo.",
  DISCOUNT_EXHAUSTED: "Ese código ya alcanzó su límite de usos.",
  DISCOUNT_MIN_SUBTOTAL: "Tu compra todavía no alcanza el mínimo para ese código.",
  DISCOUNT_NEEDS_EMAIL: "Para usar ese código escribe tu correo y vuelve a tocar «Aplicar».",
  DISCOUNT_FIRST_ORDER: "Ese código es solo para la primera compra o ya lo usaste con este correo.",
  DISCOUNT_NOT_APPLICABLE: "Ese código no aplica a las piezas de tu carrito.",
  TOO_MANY: "Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo.",
};
const EN: Record<string, string> = {
  DISCOUNT_INVALID: "That code doesn’t exist, has expired or isn’t active yet.",
  DISCOUNT_EXHAUSTED: "That code has reached its usage limit.",
  DISCOUNT_MIN_SUBTOTAL: "Your order doesn’t reach the minimum for that code yet.",
  DISCOUNT_NEEDS_EMAIL: "To use that code, enter your email and tap “Apply” again.",
  DISCOUNT_FIRST_ORDER: "That code is for first orders only, or you’ve already used it with this email.",
  DISCOUNT_NOT_APPLICABLE: "That code doesn’t apply to the pieces in your bag.",
  TOO_MANY: "Too many attempts in a row. Wait a minute and try again.",
};

export function discountMessage(reason: string, detail: string | null, locale: "es" | "en"): string {
  const t = locale === "en" ? EN : ES;
  const base = t[reason] ?? t.DISCOUNT_INVALID!;
  const min = reason === "DISCOUNT_MIN_SUBTOTAL" && detail && /^\d+$/.test(detail) ? formatUSD(Number(detail)) : null;
  return min ? `${base} (${locale === "en" ? "minimum" : "mínimo"} ${min})` : base;
}
