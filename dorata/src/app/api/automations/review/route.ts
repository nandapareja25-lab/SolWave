import { NextResponse } from "next/server";
import { allowRequest } from "@/server/security/rate-limit";
import { callPublicRpcCoded } from "@/server/supabase/rpc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Botón "Dejar mi reseña": anota el clic y lleva al enlace de reseñas configurado en el panel. */
export async function GET(req: Request) {
  const home = new URL("/", req.url);
  if (!(await allowRequest("lookup", req))) return NextResponse.redirect(home);
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!UUID.test(t)) return NextResponse.redirect(home);
  try {
    const url = await callPublicRpcCoded<string | null>("public_automation_review_click", { p_token: t });
    return NextResponse.redirect(url && /^https:\/\//.test(url) ? url : home.toString());
  } catch {
    return NextResponse.redirect(home);
  }
}
