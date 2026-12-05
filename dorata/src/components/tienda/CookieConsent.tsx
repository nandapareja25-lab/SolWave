"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { CONSENT_CHANGED_EVENT } from "./analytics";
import { Link } from "@/i18n/navigation";
import {
  applyGpc, categoriesFor, CONSENT_COOKIE, CONSENT_MAX_AGE_SECONDS, needsPrompt, parseConsent, serializeConsent,
  type ConsentAction, type ConsentCategories,
} from "@/lib/consent";

export type TrackingIntegration = { provider: "google_analytics" | "meta_pixel" | "tiktok_pixel" | "other"; public_id: string; category: "analytics" | "marketing" | "personalization" };
export type CookieLabels = Record<
  "title" | "body" | "policy" | "acceptAll" | "rejectAll" | "configure" | "close" | "current" | "save" | "saved" | "essential" | "essentialBody" |
  "analytics" | "analyticsBody" | "marketing" | "marketingBody" | "personalization" | "personalizationBody" | "gpc", string>;

export const OPEN_PRIVACY_EVENT = "dorata:open-privacy";

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? m[1]! : null;
}

/** Carga scripts de terceros SOLO para categorías aceptadas. Nada se carga antes del consentimiento. */
function loadIntegrations(list: TrackingIntegration[], c: ConsentCategories) {
  for (const it of list) {
    if (!c[it.category]) continue;
    const id = `trk-${it.provider}`;
    if (document.getElementById(id)) continue;
    const s = document.createElement("script");
    s.id = id;
    s.async = true;
    if (it.provider === "google_analytics") {
      const w = window as unknown as { dataLayer: unknown[]; gtag: (...a: unknown[]) => void };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
      w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
      w.gtag("consent", "update", { analytics_storage: c.analytics ? "granted" : "denied", ad_storage: c.marketing ? "granted" : "denied", ad_user_data: c.marketing ? "granted" : "denied", ad_personalization: c.marketing ? "granted" : "denied" });
      w.gtag("js", new Date());
      w.gtag("config", it.public_id, { anonymize_ip: true });
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(it.public_id)}`;
    } else if (it.provider === "meta_pixel") {
      s.text = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(it.public_id)});fbq('track','PageView');`;
    } else if (it.provider === "tiktok_pixel") {
      s.text = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var n="https://analytics.tiktok.com/i18n/pixel/events.js";var a=d.createElement("script");a.type="text/javascript";a.async=!0;a.src=n+"?sdkid="+e+"&lib="+t;var s=d.getElementsByTagName("script")[0];s.parentNode.insertBefore(a,s)};ttq.load(${JSON.stringify(it.public_id)});ttq.page()}(window,document,"ttq");`;
    } else {
      continue; // "other": se integra caso por caso
    }
    document.head.appendChild(s);
  }
}

export function CookieConsent({ labels, policyVersion, integrations, policyHref = "/cookies" }: { labels: CookieLabels; policyVersion: string; integrations: TrackingIntegration[]; /** null mientras la política de cookies no esté publicada. */ policyHref?: string | null }) {
  const [visible, setVisible] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [gpc, setGpc] = useState(false);
  const [hasPrior, setHasPrior] = useState(false);
  const [prefs, setPrefs] = useState<ConsentCategories>({ analytics: false, marketing: false, personalization: false });

  useEffect(() => {
    const signal = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
    setGpc(signal);
    const current = parseConsent(readCookie(CONSENT_COOKIE));
    if (current) setPrefs(applyGpc({ analytics: current.a, marketing: current.m, personalization: current.p }, signal));
    if (needsPrompt(current, policyVersion)) setVisible(true);
    else if (current) {
      const cats = applyGpc({ analytics: current.a, marketing: current.m, personalization: current.p }, signal);
      setPrefs(cats);
      loadIntegrations(integrations, cats);
    }
    const reopen = () => {
      const now = parseConsent(readCookie(CONSENT_COOKIE));
      setHasPrior(!!now);
      if (now) setPrefs(applyGpc({ analytics: now.a, marketing: now.m, personalization: now.p }, signal));
      setSaved(false); setExpanded(true); setVisible(true);
    };
    window.addEventListener(OPEN_PRIVACY_EVENT, reopen);
    return () => window.removeEventListener(OPEN_PRIVACY_EVENT, reopen);
  }, [policyVersion, integrations]);

  const persist = useCallback((action: ConsentAction, chosen: ConsentCategories) => {
    const cats = applyGpc(chosen, gpc);
    const prev = parseConsent(readCookie(CONSENT_COOKIE));
    const id = prev?.id ?? crypto.randomUUID();
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CONSENT_COOKIE}=${serializeConsent({ v: policyVersion, id, a: cats.analytics, m: cats.marketing, p: cats.personalization, t: Date.now() })}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
    const finalAction: ConsentAction = gpc && action === "accept_all" ? "custom" : action;
    void fetch("/api/consent", {
      method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject_id: id, action: finalAction, ...cats, gpc, policy_version: policyVersion }),
    }).catch(() => { /* el registro es best-effort; la preferencia ya quedó guardada en el navegador */ });
    setPrefs(cats);
    loadIntegrations(integrations, cats);
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT)); // la analítica propia empieza o se detiene al instante
    // Si retiró un permiso, los scripts ya cargados solo se van recargando la página.
    if (prev && ((prev.a && !cats.analytics) || (prev.m && !cats.marketing))) setTimeout(() => location.reload(), 900);
    setSaved(true);
    setTimeout(() => { setVisible(false); setExpanded(false); }, 900);
  }, [gpc, policyVersion, integrations]);

  // Mientras el aviso está abierto, la página reserva su alto abajo: así nunca tapa el final de un formulario.
  useEffect(() => {
    const el = boxRef.current;
    if (!visible || !el) return;
    const apply = () => { document.body.style.paddingBottom = `${el.offsetHeight}px`; };
    apply();
    const ro = new ResizeObserver(apply); ro.observe(el);
    return () => { ro.disconnect(); document.body.style.paddingBottom = ""; };
  }, [visible, expanded]);

  if (!visible) return null;

  // La X cierra sin aceptar nada opcional: si nunca había elegido, queda "solo esenciales"; si ya había elegido, se respeta su selección.
  const close = () => { if (hasPrior) { setVisible(false); setExpanded(false); } else persist("reject_all", categoriesFor("reject_all")); };
  const choice = "press h-11 rounded-full border border-ink bg-surface text-[14px] font-semibold text-ink hover:bg-pink-soft";

  return (
    <div ref={boxRef} role="dialog" aria-modal="false" aria-labelledby="cookie-title" aria-describedby="cookie-body"
      onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      className="slide-up fixed inset-x-3 bottom-3 z-50 max-h-[80dvh] overflow-y-auto rounded-[20px] border border-line bg-surface px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_10px_32px_-14px_rgba(17,17,17,.28)] md:inset-x-auto md:bottom-5 md:right-5 md:w-[400px]">
      <div className="flex items-start justify-between gap-2">
        <h2 id="cookie-title" className="flex items-center gap-2 pt-2 font-display text-[17px] font-semibold leading-tight">
          <span aria-hidden="true" className="size-2 rounded-full bg-pink" />{labels.title}
        </h2>
        <button type="button" onClick={close} aria-label={labels.close} className="press -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-pink-soft hover:text-ink">
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      <p id="cookie-body" className="mt-0.5 text-[13px] leading-[1.5] text-ink-2">
        {labels.body}{" "}
        {policyHref && <Link href={policyHref} className="whitespace-nowrap text-ink underline decoration-pink decoration-2 underline-offset-[3px]">{labels.policy}</Link>}
      </p>
      {gpc && <p className="mt-2 rounded-[12px] bg-pink-soft px-3 py-2 text-[13px] text-ink-2">{labels.gpc}</p>}
      {expanded && (
        <div className="mt-3 rounded-[16px] bg-pink-soft/60 px-3">
          {hasPrior && <p className="pt-3 text-[12px] text-ink-2">{labels.current}</p>}
          <div className="flex items-center gap-3 border-b border-line py-3">
            <div className="flex-1"><p className="text-[14px] font-semibold">{labels.essential}</p><p className="text-[13px] leading-[1.4] text-ink-2">{labels.essentialBody}</p></div>
            <span role="switch" aria-checked="true" aria-disabled="true" aria-label={labels.essential} className="relative h-[26px] w-11 shrink-0 rounded-full bg-ink opacity-60"><span aria-hidden="true" className="absolute left-[3px] top-[3px] size-5 translate-x-[18px] rounded-full bg-surface" /></span>
          </div>
          <Toggle k="analytics" label={labels.analytics} body={labels.analyticsBody} prefs={prefs} setPrefs={setPrefs} locked={false} />
          <Toggle k="marketing" label={labels.marketing} body={labels.marketingBody} prefs={prefs} setPrefs={setPrefs} locked={gpc} />
          <Toggle k="personalization" label={labels.personalization} body={labels.personalizationBody} prefs={prefs} setPrefs={setPrefs} locked={false} last />
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => persist("reject_all", categoriesFor("reject_all"))} className={choice}>{labels.rejectAll}</button>
        <button type="button" onClick={() => persist("accept_all", categoriesFor("accept_all"))} className={choice}>{labels.acceptAll}</button>
      </div>
      {expanded ? (
        <button type="button" onClick={() => persist("custom", prefs)} className="press mt-2 h-11 w-full rounded-full bg-ink text-[14px] font-semibold text-on-ink">{labels.save}</button>
      ) : (
        <button type="button" onClick={() => setExpanded(true)} aria-expanded="false" className="press mt-1 flex h-11 w-full items-center justify-center text-[14px] font-semibold text-ink underline decoration-pink decoration-2 underline-offset-4">{labels.configure}</button>
      )}
      {saved && <p role="status" className="mt-1 text-center text-[13px] text-ink-2">{labels.saved}</p>}
    </div>
  );
}

function Toggle({ k, label, body, prefs, setPrefs, locked, last = false }: {
  k: keyof ConsentCategories; label: string; body: string; prefs: ConsentCategories;
  setPrefs: React.Dispatch<React.SetStateAction<ConsentCategories>>; locked: boolean; last?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 py-3 ${last ? "" : "border-b border-line"}`}>
      <div className="flex-1"><p className="text-[14px] font-semibold">{label}</p><p className="text-[13px] leading-[1.4] text-ink-2">{body}</p></div>
      <button type="button" role="switch" aria-checked={prefs[k]} aria-label={label} disabled={locked}
        onClick={() => setPrefs((p) => ({ ...p, [k]: !p[k] }))}
        className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-50 motion-reduce:transition-none ${prefs[k] ? "bg-ink" : "bg-ink-3/40"}`}>
        <span aria-hidden="true" className={`absolute left-[3px] top-[3px] size-5 rounded-full bg-surface shadow transition-transform duration-150 ${prefs[k] ? "translate-x-[18px]" : ""}`} />
      </button>
    </div>
  );
}

/** Botón del footer "Preferencias de privacidad": reabre el panel en cualquier momento. */
export function PrivacyPreferencesButton({ label, plain = false }: { label: string; plain?: boolean }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_PRIVACY_EVENT))}
      className={plain ? "inline-flex min-h-11 items-center text-left hover:text-on-dark" : "min-h-11 text-left text-[14px] text-ink underline decoration-pink decoration-2 underline-offset-[3px]"}>
      {label}
    </button>
  );
}
