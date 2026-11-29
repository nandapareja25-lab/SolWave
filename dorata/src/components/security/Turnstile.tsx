"use client";

import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC; s.async = true; s.defer = true;
    s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error("turnstile")); };
    document.head.appendChild(s);
  });
  return loading;
}

export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

/**
 * Verificación anti-robots de Cloudflare (gratis, casi siempre invisible).
 * Solo aparece si NEXT_PUBLIC_TURNSTILE_SITE_KEY está configurada; agrega el campo "cf-turnstile-response"
 * al formulario y avisa el token por onToken (para formularios que envían JSON).
 */
export function Turnstile({ onToken, theme = "light" }: { onToken?: (token: string | null) => void; theme?: "light" | "dark" }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  const siteKey = turnstileSiteKey();
  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let id: string | null = null; let alive = true;
    loadScript().then(() => {
      if (!alive || !ref.current || !window.turnstile) return;
      id = window.turnstile.render(ref.current, {
        sitekey: siteKey, theme, size: "flexible", language: "es",
        callback: (t: string) => cb.current?.(t),
        "expired-callback": () => cb.current?.(null),
        "error-callback": () => cb.current?.(null),
      });
    }).catch(() => cb.current?.(null));
    return () => { alive = false; if (id && window.turnstile) window.turnstile.remove(id); };
  }, [siteKey, theme]);
  if (!siteKey) return null;
  return <div ref={ref} className="min-h-[65px]" />;
}
