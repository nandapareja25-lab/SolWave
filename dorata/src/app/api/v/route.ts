import { z } from "zod";
import { classifySource, isBot, parseDevice } from "@/lib/attribution";
import { json, sameOrigin } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callSecretRpc } from "@/server/supabase/rpc";
import { cfLocation } from "@/server/analytics/geo";
import { safeCampaign, safePath } from "@/lib/privacy-params";

/**
 * Conteo anónimo y agregado de visitas (sin cookies). No recibe ni guarda identificadores, IP ni nada del navegador:
 * solo suma +1 al total de la hora para la combinación (página, fuente, campaña, tipo de dispositivo, ubicación aproximada).
 * Se apaga con Global Privacy Control / Do Not Track. Descrito en la Política de Cookies (v1.2 ES / 1.1 EN).
 */
const path = z.string().max(200).regex(/^\/[^\s?#]*$/);
const body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("entry"),
    path,
    locale: z.enum(["es", "en"]),
    referrer: z.string().max(500).optional(),
    utmSource: z.string().max(60).optional(),
    utmMedium: z.string().max(60).optional(),
    utmCampaign: z.string().max(80).optional(),
    googleAdClick: z.boolean().optional(),
    merchantListing: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("view"), path, locale: z.enum(["es", "en"]) }),
  z.object({ kind: z.literal("product"), productId: z.string().uuid() }),
  z.object({ kind: z.enum(["reach_product", "reach_cart", "reach_checkout"]) }),
]);

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "forbidden" });
  if (req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1") return json(200, {});
  const ua = req.headers.get("user-agent");
  if (isBot(ua)) return json(200, {});
  if (!(await allowRequest("anon", req))) return json(429, { error: "too_many" });

  let parsed;
  try { parsed = body.safeParse(await req.json()); } catch { return json(400, { error: "invalid" }); }
  if (!parsed.success) return json(400, { error: "invalid" });
  const d = parsed.data;

  let p: Record<string, unknown>;
  if (d.kind === "entry") {
    const own = (() => { try { return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname; } catch { return null; } })();
    const src = classifySource({ referrer: d.referrer, utmSource: d.utmSource, utmMedium: d.utmMedium, ownHost: own, googleAdClick: d.googleAdClick, merchantListing: d.merchantListing });
    const loc = await cfLocation(req);
    p = { kind: "entry", path: safePath(d.path), locale: d.locale, source: src.source, medium: src.medium,
      campaign: safeCampaign(d.utmCampaign), device: parseDevice(ua).device, ...loc };
  } else if (d.kind === "view") {
    p = { kind: "view", path: safePath(d.path), locale: d.locale };
  } else if (d.kind === "product") {
    p = { kind: "product", product_id: d.productId };
  } else {
    p = { kind: d.kind };
  }

  try {
    await callSecretRpc<null>("track_anon", { p });
  } catch (e) {
    console.error("anon_track_failed", e instanceof Error ? e.message : "unknown");
  }
  return json(200, {}); // el conteo nunca interrumpe la tienda
}
