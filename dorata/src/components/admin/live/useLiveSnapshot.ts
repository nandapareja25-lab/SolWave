"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/server/supabase/browser";

export type LivePlace = { country: string | null; region: string | null; city: string | null; lat: number | null; lon: number | null; n: number };
export type LiveFeedItem = {
  id: number; at: string; kind: "page_view" | "product_view" | "add_to_cart" | "remove_from_cart" | "checkout_started" | "purchase";
  lid: string | null; path: string | null; quantity: number | null; value_cents: number | null; source: string | null; medium: string | null;
  device: string | null; country: string | null; region: string | null; city: string | null; product: string | null; variant: string | null;
  order_number: number | null; online: boolean; last_seen: string | null;
};
export type LiveSnapshot = {
  now: string; online: number; active_carts: number; active_carts_value_cents: number; checking_out: number; browsing: number; left_30m: number; purchased_10m: number;
  today: { visitors: number; page_views: number; product_views: number; adds: number; removes: number; checkouts: number; purchases: number;
    sales_cents: number; v_viewed: number; v_added: number; v_checkout: number; v_purchased: number };
  places: LivePlace[]; sources: { source: string; medium: string; n: number }[]; devices: { device: string; n: number }[];
  viewing: { product_id: string; name: string; n: number }[]; feed: LiveFeedItem[];
};

/**
 * Foto en vivo (RPC live_snapshot, solo admin) que se actualiza sola: Supabase Realtime avisa cada actividad nueva
 * (se agrupan en 1 s) y, además, se repite cada 15 s para que salgan quienes llevan 5 min sin actividad.
 */
export function useLiveSnapshot() {
  const [data, setData] = useState<LiveSnapshot | null>(null);
  const [error, setError] = useState<"forbidden" | "failed" | null>(null);
  const [connected, setConnected] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data: d, error: e } = await supabaseBrowser().rpc("live_snapshot");
      if (e) setError(/FORBIDDEN/.test(e.message) ? "forbidden" : "failed");
      else { setData(d as LiveSnapshot); setError(null); setUpdatedAt(new Date()); }
    } catch { setError("failed"); }
    finally { busy.current = false; }
  }, []);

  useEffect(() => {
    void load();
    const sb = supabaseBrowser();
    const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(() => void load(), 1000); };
    const channel = sb.channel("live-view")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_events" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "live_visitors" }, soon)
      .subscribe((status: string) => setConnected(status === "SUBSCRIBED"));
    const poll = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 15_000);
    const onVis = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearTimeout(timer.current); clearInterval(poll); document.removeEventListener("visibilitychange", onVis); void sb.removeChannel(channel); };
  }, [load]);

  return { data, error, connected, updatedAt, reload: load };
}

const DEVICE: Record<string, string> = { mobile: "Celular", tablet: "Tablet", desktop: "Computador", other: "Otro", otro: "Otro" };
export const deviceLabel = (d: string | null) => DEVICE[d ?? "other"] ?? "Otro";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["es"], { type: "region" }) : null;
export function countryName(c: string | null): string {
  if (!c) return "Ubicación desconocida";
  try { return regionNames?.of(c) ?? c; } catch { return c; }
}
export function placeLabel(p: { city: string | null; region: string | null; country: string | null }): string {
  if (!p.country) return "Ubicación desconocida";
  const parts = [p.city, p.region].filter(Boolean);
  return p.country === "US" ? (parts.length ? `${parts.join(", ")}, EE. UU.` : "Estados Unidos") : [...parts, countryName(p.country)].join(", ");
}
