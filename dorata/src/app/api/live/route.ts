import { z } from "zod";
import { classifySource, isBot, parseDevice } from "@/lib/attribution";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callSecretRpc, supabasePublicConfig } from "@/server/supabase/rpc";
import { cfApproxPoint, cfLocation } from "@/server/analytics/geo";
import { safeCampaign, safePath } from "@/lib/privacy-params";
import { supabaseServer } from "@/server/supabase/ssr";

/**
 * Conteo en vivo (panel «En vivo» del admin). Recibe un identificador TEMPORAL y aleatorio (se renueva tras 30 min sin
 * actividad) para no duplicar a quien recarga o abre varias pestañas. Se guarda: página, producto, cantidad, origen,
 * tipo de dispositivo y ubicación aproximada (ciudad, ~11 km). Nunca IP, texto del navegador ni datos personales.
 * Se marcan como PRUEBA (no cuentan): visitas con la sesión del panel abierta y las abiertas con ?maxlo_test=1.
 * Se descarta: GPC / Do Not Track, robots, y visitas desde la UE / EEE / Reino Unido / Suiza sin permiso de estadísticas.
 * Los datos se borran a los 7 días.
 */
const CONSENT_REQUIRED = new Set(["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE","IS","LI","NO","GB","CH"]);
const path = z.string().max(300).regex(/^\/[^\s]*$/);
const body = z.object({
  lid: z.string().uuid(),
  cartId: z.string().uuid().nullable().optional(),
  consent: z.boolean().optional(),
  test: z.boolean().optional(),
  locale: z.enum(["es", "en"]).optional(),
  events: z.array(z.object({
    type: z.enum(["page_view", "product_view", "add_to_cart", "remove_from_cart", "checkout_started", "heartbeat"]),
    path: path.optional(),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(50).optional(),
  })).min(1).max(10),
  meta: z.object({
    landing: path.optional(),
    referrer: z.string().max(500).optional(),
    utmSource: z.string().max(60).optional(),
    utmMedium: z.string().max(60).optional(),
    utmCampaign: z.string().max(80).optional(),
    gad: z.literal("1").optional(),
    gml: z.literal("1").optional(),
  }).optional(),
});

/** Visitas del equipo: si el navegador tiene la sesión del panel abierta (dueña o staff), la visita se marca como prueba. */
async function isTeamVisit(req: Request): Promise<boolean> {
  if (!/(?:^|;\s*)sb-[^=]*auth-token/.test(req.headers.get("cookie") ?? "")) return false;
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return false;
    const { data: role } = await sb.rpc("my_admin_role");
    return Boolean(role);
  } catch { return false; }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1") return json(200, { ok: false });
  const ua = req.headers.get("user-agent");
  if (isBot(ua)) return json(200, { ok: false });
  if (!(await allowRequest("live", req))) return json(429, { error: "too_many" });

  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!supabasePublicConfig()) return json(200, { ok: false });

  const d = parsed.data;
  const loc = await cfLocation(req);
  if (loc.country && CONSENT_REQUIRED.has(loc.country) && d.consent !== true) return json(200, { ok: false });

  const own = (() => { try { return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname; } catch { return null; } })();
  const src = classifySource({ referrer: d.meta?.referrer, utmSource: d.meta?.utmSource, utmMedium: d.meta?.utmMedium, ownHost: own, googleAdClick: d.meta?.gad === "1", merchantListing: d.meta?.gml === "1" });
  const dev = parseDevice(ua);
  const pt = loc.country ? await cfApproxPoint() : { lat: null, lon: null };
  const meta = { source: src.source, medium: src.medium, campaign: safeCampaign(d.meta?.utmCampaign), device: dev.device,
    country: loc.country, region: loc.region, city: loc.city, lat: pt.lat, lon: pt.lon, locale: d.locale ?? null };

  const test = d.test === true || (await isTeamVisit(req));
  try {
    for (const e of d.events) {
      await callSecretRpc("live_track", { p: {
        lid: d.lid, kind: e.type, test, cart_id: d.cartId ?? null, path: safePath(e.path) ?? null,
        product_id: e.productId ?? null, variant_id: e.variantId ?? null, quantity: e.quantity ?? null, meta,
      } });
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error("live_failed", e instanceof Error ? e.message : "unknown");
    return json(200, { ok: false }); // el conteo en vivo nunca rompe la tienda
  }
}
