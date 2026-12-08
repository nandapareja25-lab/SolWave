import { z } from "zod";
import { classifySource, isBot, parseDevice } from "@/lib/attribution";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callPublicRpc, supabasePublicConfig } from "@/server/supabase/rpc";
import { cfLocation } from "@/server/analytics/geo";
import { safeCampaign, safePath } from "@/lib/privacy-params";

/**
 * Registro de visitas (analítica propia, en Supabase). El navegador SOLO llama aquí si la persona aceptó la
 * analítica; además, si el navegador envía "no rastrear" (GPC / DNT) no se guarda nada.
 * Se guarda: tipo de dispositivo, navegador, país/estado/ciudad (de Cloudflare), origen y el identificador aleatorio
 * de visitante (maxlo_vid, solo con permiso). Nunca IP ni texto del navegador.
 */
const path = z.string().max(300).regex(/^\/[^\s]*$/);
const body = z.object({
  sid: z.string().uuid().nullable(),
  vid: z.string().uuid().nullable().optional(),
  events: z.array(z.object({
    type: z.enum(["page_view", "product_view", "add_to_cart", "remove_from_cart", "checkout_started", "heartbeat"]),
    path: path.optional(),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(50).optional(),
  })).max(20),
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

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  // Respeto de señales del navegador: Global Privacy Control y Do Not Track
  if (req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1") return json(200, { sid: null });
  const ua = req.headers.get("user-agent");
  if (isBot(ua)) return json(200, { sid: null });
  if (!(await allowRequest("track", req))) return json(429, { error: "too_many" });

  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!supabasePublicConfig()) return json(200, { sid: null });

  const d = parsed.data;
  const own = (() => { try { return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname; } catch { return null; } })();
  const src = classifySource({ referrer: d.meta?.referrer, utmSource: d.meta?.utmSource, utmMedium: d.meta?.utmMedium, ownHost: own, googleAdClick: d.meta?.gad === "1", merchantListing: d.meta?.gml === "1" });
  const dev = parseDevice(ua);
  const loc = await cfLocation(req);

  try {
    const sid = await callPublicRpc<string>("track_activity", { p: {
      session_id: d.sid,
      visitor_id: d.vid ?? null,
      meta: { landing_path: safePath(d.meta?.landing), source: src.source, medium: src.medium, campaign: safeCampaign(d.meta?.utmCampaign),
        referrer_domain: src.referrerDomain, device: dev.device, browser: dev.browser, country: loc.country, region: loc.region, city: loc.city },
      events: d.events.map((e) => ({ type: e.type, path: safePath(e.path), product_id: e.productId ?? null, variant_id: e.variantId ?? null, quantity: e.quantity ?? null })),
    } });
    return json(200, { sid });
  } catch (e) {
    console.error("track_failed", e instanceof Error ? e.message : "unknown");
    return json(200, { sid: d.sid }); // la analítica nunca rompe la tienda
  }
}
