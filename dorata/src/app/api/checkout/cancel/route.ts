import { NextResponse } from "next/server";
import { z } from "zod";
import { callSecretRpc } from "@/server/supabase/rpc";
import { expireSession } from "@/server/stripe";

/**
 * La clienta volvió atrás desde Stripe: se cierra esa página de pago (ya no se puede pagar) y se
 * libera el stock reservado. Vuelve a la tienda con el carrito abierto, intacto.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL(url.searchParams.get("l") === "en" ? "/en?carrito=1" : "/?carrito=1", process.env.NEXT_PUBLIC_SITE_URL ?? url.origin);
  const id = z.string().uuid().safeParse(url.searchParams.get("c"));
  if (!id.success) return NextResponse.redirect(back);
  try {
    const session = await callSecretRpc<string | null>("checkout_session_of", { p_checkout: id.data });
    if (session) {
      await expireSession(session); // primero Stripe: así no hay pago después de liberar el stock
      await callSecretRpc("checkout_abandon", { p_checkout: id.data, p_status: "expired" });
    }
  } catch (e) {
    console.error("checkout_cancel_failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    // Si algo falla, la reserva vence sola y Stripe avisa al expirar.
  }
  return NextResponse.redirect(back);
}
