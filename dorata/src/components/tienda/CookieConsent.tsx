"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { migrateLegacyStorage } from "@/lib/legacy-storage";
import { X } from "lucide-react";
import { CONSENT_CHANGED_EVENT, googleConsent, loadGoogleAds, statsExcluded } from "./analytics";
import { Link } from "@/i18n/navigation";
import {
  applyGpc, categoriesFor, CONSENT_COOKIE, CONSENT_MAX_AGE_SECONDS, needsPrompt, parseConsent, serializeConsent,
  type ConsentAction, type ConsentCategories,
} from "@/lib/consent";

export type TrackingIntegration = { provider: "google_analytics" | "google_tag_manager" | "meta_pixel" | "tiktok_pixel" | "other"; public_id: string; category: "analytics" | "marketing" | "personalization" };
export type CookieLabels = Record<
  "title" | "body" | "policy" | "acceptAll" | "rejectAll" | "configure" | "close" | "current" | "save" | "saved" | "essential" | "essentialBody" |
  "analytics" | "analyticsBody" | "marketing" | "marketingBody" | "personalization" | "personalizationBody" | "gpc", string>;

export const OPEN_PRIVACY_EVENT = "maxlo:open-privacy";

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
    if (it.provider === "google_tag_manager") {
      // Fragmento oficial de GTM (developers.google.com/tag-platform/tag-manager/datalayer), con el estado de
      // consentimiento definido ANTES de cargar el contenedor. Los dispositivos del equipo no cargan publicidad.
      if (!/^GTM-[A-Z0-9]{4,12}$/.test(it.public_id) || statsExcluded()) continue;
      const w = googleConsent(c);
      w.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
      s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(it.public_id)}`;
      loadGoogleAds();
    } else if (it.provider === "google_analytics") {
      const w = googleConsent(c);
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

const LS_KEY = "maxlo_consent";
/** Cookie primero; copia en localStorage por si el navegador interno (Instagram/TikTok) descarta la cookie. */
function readStored() {
  migrateLegacyStorage();
  const fromCookie = parseConsent(readCookie(CONSENT_COOKIE));
  if (fromCookie) return fromCookie;
  try { return parseConsent(localStorage.getItem(LS_KEY)); } catch { return null; }
}

export function CookieConsent({ labels, policyVersion, integrations, policyHref = "/cookies" }: { labels: CookieLabels; policyVersion: string; integrations: TrackingIntegration[]; /** null mientras la política de cookies no esté publicada. */ policyHref?: string | null }) {
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [gpc, setGpc] = useState(false);
  const [hasPrior, setHasPrior] = useState(false);
  const [prefs, setPrefs] = useState<ConsentCategories>({ analytics: false, marketing: false, personalization: false });
  const bar = useRef<HTMLDivElement>(null);
  // La franja nunca tapa el botón de comprar: publica su alto en --cookie-h y la página deja ese espacio libre abajo.
  useEffect(() => {
    const root = document.documentElement;
    const el = bar.current;
    if (!visible || expanded || !el) { root.style.removeProperty("--cookie-h"); document.body.style.removeProperty("padding-bottom"); return; }
    const sync = () => { const h = `${Math.ceil(el.getBoundingClientRect().height) + 8}px`; root.style.setProperty("--cookie-h", h); document.body.style.paddingBottom = h; };
    sync();
    const ro = new ResizeObserver(sync); ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--cookie-h"); document.body.style.removeProperty("padding-bottom"); };
  }, [visible, expanded]);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const signal = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
    setGpc(signal);
    const current = readStored();
    if (current) {
      const cats = applyGpc({ analytics: current.a, marketing: current.m, personalization: current.p }, signal);
      setPrefs(cats); setHasPrior(true);
      if (!needsPrompt(current, policyVersion)) loadIntegrations(integrations, cats);
    }
    if (needsPrompt(current, policyVersion)) setVisible(true);
    const reopen = () => {
      const now = readStored();
      setHasPrior(!!now);
      if (now) setPrefs(applyGpc({ analytics: now.a, marketing: now.m, personalization: now.p }, signal));
      setExpanded(true); setVisible(true);
    };
    window.addEventListener(OPEN_PRIVACY_EVENT, reopen);
    return () => window.removeEventListener(OPEN_PRIVACY_EVENT, reopen);
  }, [policyVersion, integrations]);

  useEffect(() => { if (expanded) sheetRef.current?.focus(); }, [expanded]);

  const persist = useCallback((action: ConsentAction, chosen: ConsentCategories) => {
    const cats = applyGpc(chosen, gpc);
    const prev = readStored();
    const id = prev?.id ?? crypto.randomUUID();
    const value = serializeConsent({ v: policyVersion, id, a: cats.analytics, m: cats.marketing, p: cats.personalization, t: Date.now() });
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
    try { localStorage.setItem(LS_KEY, value); } catch { /* modo privado: queda la cookie */ }
    const finalAction: ConsentAction = gpc && action === "accept_all" ? "custom" : action;
    void fetch("/api/consent", {
      method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject_id: id, action: finalAction, ...cats, gpc, policy_version: policyVersion }),
    }).catch(() => { /* el registro es best-effort; la preferencia ya quedó guardada en el navegador */ });
    setPrefs(cats); setHasPrior(true);
    loadIntegrations(integrations, cats);
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT)); // la analítica propia empieza o se detiene al instante
    // Se cierra en el acto. Si retiró un permiso, los scripts ya cargados solo se van recargando la página.
    setVisible(false); setExpanded(false);
    if (prev && ((prev.a && !cats.analytics) || (prev.m && !cats.marketing))) setTimeout(() => location.reload(), 300);
  }, [gpc, policyVersion, integrations]);

  if (!visible) return null;

  // La X cierra sin aceptar nada opcional: si nunca había elegido, queda "solo esenciales"; si ya había elegido, se respeta su selección.
  const close = () => { if (hasPrior) { setVisible(false); setExpanded(false); } else persist("reject_all", categoriesFor("reject_all")); };
  const choice = "press btn-secondary h-11 rounded-[8px] bg-surface px-4 text-[13px] font-semibold text-ink";
  const policy = policyHref && <Link href={policyHref} className="whitespace-nowrap text-ink underline decoration-pink decoration-2 underline-offset-[3px]">{labels.policy}</Link>;

  if (expanded) return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 p-3 md:items-center" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={sheetRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="cookie-title" onKeyDown={(e) => { if (e.key === "Escape") close(); }}
        className="slide-up max-h-[85dvh] w-full max-w-[440px] overflow-y-auto rounded-[20px] bg-surface px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_10px_32px_-14px_rgba(17,17,17,.35)] outline-none">
        <div className="flex items-center justify-between gap-2">
          <h2 id="cookie-title" className="flex items-center gap-2 font-display text-[17px] font-semibold"><span aria-hidden="true" className="size-2 rounded-full bg-pink" />{labels.title}</h2>
          <button type="button" onClick={close} aria-label={labels.close} className="press -mr-2 grid size-11 place-items-center rounded-full text-ink-2 hover:bg-pink-soft hover:text-ink"><X aria-hidden="true" size={18} /></button>
        </div>
        <p className="text-[13px] leading-[1.5] text-ink-2">{labels.body} {policy}</p>
        {gpc && <p className="mt-2 rounded-[12px] bg-pink-soft px-3 py-2 text-[13px] text-ink-2">{labels.gpc}</p>}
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
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => persist("reject_all", categoriesFor("reject_all"))} className={choice}>{labels.rejectAll}</button>
          <button type="button" onClick={() => persist("accept_all", categoriesFor("accept_all"))} className={choice}>{labels.acceptAll}</button>
        </div>
        <button type="button" onClick={() => persist("custom", prefs)} className="press mt-2 h-11 w-full rounded-[8px] btn-primary text-[14px] font-semibold">{labels.save}</button>
      </div>
    </div>
  );

  // Franja compacta: texto + «Preferencias» en línea y dos botones IGUALES (rechazar es tan fácil como aceptar).
  // Sin la X: cerrar equivalía a «Solo esenciales», que ya es un botón visible del mismo tamaño. Escape sigue cerrando igual.
  return (
    <div ref={bar} role="region" aria-label={labels.title} onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      className="slide-up fixed inset-x-2 bottom-2 z-50 rounded-[14px] border border-line bg-surface/95 px-3 pt-2 shadow-[0_8px_24px_-14px_rgba(17,17,17,.3)] backdrop-blur md:inset-x-auto md:bottom-4 md:left-4 md:max-w-[520px]"
      style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}>
      <p className="text-[12px] leading-[1.35] text-ink-2">{labels.body} {policy} ·{" "}
        <button type="button" onClick={() => setExpanded(true)} aria-haspopup="dialog" className="-my-2 inline py-2 font-semibold text-ink underline decoration-pink decoration-2 underline-offset-[3px]">{labels.configure}</button>
      </p>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => persist("reject_all", categoriesFor("reject_all"))} className={choice}>{labels.rejectAll}</button>
        <button type="button" onClick={() => persist("accept_all", categoriesFor("accept_all"))} className={choice}>{labels.acceptAll}</button>
      </div>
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
