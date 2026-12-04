import "server-only";
import { cookies } from "next/headers";
import { callSecretRpc } from "@/server/supabase/rpc";
import { fetchStoreMode, PREVIEW_COOKIE, previewCookieValue } from "@/server/store-mode";
import { stripeConfigured, stripeTestMode, type TaxMode } from "@/server/stripe";

/**
 * ¿Se puede pagar en este momento?
 *  - Venta activa + Stripe verificado (can_sell), o
 *  - vista previa del dueño (cookie secreta) con Stripe en MODO PRUEBA: para hacer compras de prueba
 *    sin abrir la tienda. Con claves reales la vista previa nunca cobra.
 */
export async function checkoutAccess(): Promise<{ allowed: boolean; preview: boolean }> {
  if (!stripeConfigured()) return { allowed: false, preview: false };
  const mode = await fetchStoreMode();
  if (mode.canSell) return { allowed: true, preview: false };
  const expected = await previewCookieValue();
  const jar = await cookies();
  const preview = !!expected && jar.get(PREVIEW_COOKIE)?.value === expected && stripeTestMode();
  return { allowed: preview, preview };
}

export async function taxMode(): Promise<TaxMode> {
  try { return await callSecretRpc<TaxMode>("system_tax_mode", {}); } catch { return "undecided"; }
}
