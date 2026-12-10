"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CONSENT_CHANGED_EVENT, analyticsAllowed, forgetAnalytics, forgetLive, track, trackAnonProduct, trackAnonView } from "./analytics";

/**
 * Conteo anónimo de páginas (sin cookies ni identificadores, apagado con GPC/DNT) y, solo con consentimiento de
 * analítica, la visita detallada.
 * Un "latido" cada 60 s mientras la pestaña está visible mantiene la visita activa (visitantes en este momento).
 */
export function AnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    trackAnonView(pathname);
    track([{ type: "page_view", path: pathname }]);
  }, [pathname]);

  useEffect(() => {
    const beat = () => { if (document.visibilityState === "visible") track([{ type: "heartbeat" }]); };
    const id = setInterval(beat, 60_000);
    const onConsent = () => {
      // El conteo en vivo ya registró esta página: solo la visita detallada (si ahora hay permiso).
      if (analyticsAllowed()) track([{ type: "page_view", path: location.pathname }], { live: false });
      else { forgetAnalytics(); forgetLive(); }
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    return () => { clearInterval(id); window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent); };
  }, []);

  return null;
}

/** Marca que se vio la ficha de un producto (para "productos más vistos"). */
export function TrackProductView({ productId }: { productId: string }) {
  useEffect(() => {
    trackAnonProduct(productId);
    track([{ type: "product_view", path: location.pathname, productId }]);
  }, [productId]);
  return null;
}
