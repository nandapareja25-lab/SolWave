"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CONSENT_CHANGED_EVENT, analyticsAllowed, forgetAnalytics, track } from "./analytics";

/**
 * Cuenta visitas y páginas vistas (solo con consentimiento de analítica, sin GPC/DNT).
 * Un "latido" cada 60 s mientras la pestaña está visible mantiene la visita activa (visitantes en este momento).
 */
export function AnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    track([{ type: "page_view", path: pathname }]);
  }, [pathname]);

  useEffect(() => {
    const beat = () => { if (document.visibilityState === "visible") track([{ type: "heartbeat" }]); };
    const id = setInterval(beat, 60_000);
    const onConsent = () => { if (analyticsAllowed()) track([{ type: "page_view", path: location.pathname }]); else forgetAnalytics(); };
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    return () => { clearInterval(id); window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent); };
  }, []);

  return null;
}

/** Marca que se vio la ficha de un producto (para "productos más vistos"). */
export function TrackProductView({ productId }: { productId: string }) {
  useEffect(() => {
    track([{ type: "product_view", path: location.pathname, productId }]);
  }, [productId]);
  return null;
}
