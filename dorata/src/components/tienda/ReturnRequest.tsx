"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, CheckCircle2, Info, Loader2, Lock, RotateCcw } from "lucide-react";
import { formatDay, type LookupItem, type LookupReturn } from "@/lib/customer-service";
import { submitReturn, submitReturnTracking } from "@/app/[locale]/(tienda)/mi-pedido/actions";

const input = "h-12 w-full rounded-[16px] border border-line bg-surface px-4 text-[16px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-ink";
const label = "mb-2 block text-[16px] font-semibold text-ink";
const note = "mt-2 text-[13px] text-ink-3";
const radio = (active: boolean, disabled = false) =>
  `flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] transition-colors duration-150 ${disabled ? "cursor-not-allowed border-dashed border-ink-3/60 bg-surface text-ink-3" : active ? "press border-pink bg-pink-soft font-semibold text-ink" : "press border-line bg-surface text-ink-2 hover:border-ink-3"}`;

type Key = { number: string; email: string };

/** Formulario de cambio/devolución de una pieza (política: 14 días desde la entrega). */
export function ReturnForm({ item, keyData, windowEnds, contactHref, onCancel, onDone }: {
  item: LookupItem; keyData: Key; contactHref?: string | null; windowEnds: string | null; onCancel: () => void; onDone: (r: LookupReturn) => void;
}) {
  const t = useTranslations("returns");
  const [kind, setKind] = useState("");
  const [cause, setCause] = useState("");
  const [description, setDescription] = useState("");
  const [setComplete, setSetComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noChange = !!item.no_change_of_mind;
  // mientras el formulario está abierto, el botón flotante de WhatsApp se oculta para no tapar «Enviar solicitud»
  useEffect(() => {
    // contador: si hay más de un formulario abierto, el botón vuelve solo cuando se cierra el último
    const b = document.body.dataset;
    b.fabHide = String(Number(b.fabHide ?? 0) + 1);
    return () => { const n = Number(b.fabHide ?? 1) - 1; if (n > 0) b.fabHide = String(n); else delete b.fabHide; };
  }, []);
  const missing = !kind ? t("needKind") : !cause ? t("needCause") : description.trim().length < 10 ? t("needDescribe") : item.is_set && !setComplete ? t("needSet") : null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(null);
    const r = await submitReturn({ ...keyData, itemId: item.id, kind, cause, description, isSet: !!item.is_set, setComplete });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onDone({ number: r.number, kind: kind as LookupReturn["kind"], status: "requested", created_at: new Date().toISOString(), order_item_id: item.id,
      ship_by: null, has_tracking: false, customer_pays_return: cause === "change_of_mind" });
  }

  const causes: [string, string][] = [["change_of_mind", t("causeMind")], ["defective", t("causeDefect")], ["store_error", t("causeError")]];
  return (
    <form onSubmit={send} className="rise mt-4 scroll-mt-24 border-t border-line pt-4" aria-label={t("formLabel", { name: item.name })}>
      {windowEnds && <p className="mb-4 text-[14px] text-ink-2">{t("window", { date: windowEnds })}</p>}
      <fieldset className="rise rise-1">
        <legend className={label}>{t("kindQ")}</legend>
        <div className="flex flex-wrap gap-2">
          {[["exchange", t("exchange")], ["return", t("return")]].map(([v, l]) => (
            <label key={v} className={radio(kind === v)}><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v!)} className="sr-only" />{l}</label>
          ))}
        </div>
      </fieldset>
      <fieldset className="rise rise-2 mt-4">
        <legend className={label}>{t("causeQ")}</legend>
        <div className="flex flex-wrap gap-2">
          {causes.map(([v, l]) => {
            const off = noChange && v === "change_of_mind";
            return (
              <label key={v} className={radio(cause === v, off)} aria-describedby={off ? `re-${item.id}` : undefined}>
                <input type="radio" name="cause" value={v} checked={cause === v} disabled={off} onChange={() => setCause(v)} className="sr-only" />
                {off && <Lock aria-hidden="true" size={14} />}{l}
              </label>
            );
          })}
        </div>
        {noChange && <p id={`re-${item.id}`} className="mt-2 flex items-start gap-1.5 text-[13px] text-ink-2"><Lock aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-ink-3" />{t("earrings")}</p>}
        {cause === "change_of_mind" && <p className={note}>{t("mindNote")}</p>}
        {(cause === "defective" || cause === "store_error") && <p className="mt-3 flex items-start gap-2 rounded-[8px] bg-pink-soft/60 px-3 py-2 text-[13px] text-ink"><CheckCircle2 aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-success" />{t("ourNote")}</p>}
      </fieldset>
      <label htmlFor={`rd-${item.id}`} className={`${label} rise rise-3 mt-4`}>{t("describe")}</label>
      <textarea id={`rd-${item.id}`} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} required minLength={10}
        placeholder={cause === "change_of_mind" ? t("describePh") : cause === "store_error" ? t("describePhError") : t("describePhDefect")} className={`${input} h-auto bg-pink-soft/60 py-3`} />
      {item.is_set && (
        <label className="mt-4 flex min-h-11 items-start gap-3 text-[14px]">
          <input type="checkbox" checked={setComplete} onChange={(e) => setSetComplete(e.target.checked)} className="mt-1 size-5 accent-[var(--ink)]" />
          {t("setComplete")}
        </label>
      )}
      <p className={`${note} mt-4`}>{t("conditions")}</p>
      {contactHref && <p className="mt-3 text-[13px] text-ink-2">{t.rich("help", { a: (c) => <a href={contactHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-2">{c}</a> })}</p>}
      {error && <p role="alert" className="mt-4 flex items-start gap-2 text-[14px] text-danger"><AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {error}</p>}
      <p id={`rm-${item.id}`} aria-live="polite" className={`flex items-center justify-start gap-1.5 text-[13px] text-ink-2 ${missing && !error ? "mt-4" : "sr-only"}`}>
        {missing && !error && <><Info aria-hidden="true" size={14} className="shrink-0" />{missing}</>}
      </p>
      <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="press btn-secondary h-11 rounded-[8px] px-5 text-[14px]">{t("cancel")}</button>
        <button type="submit" disabled={busy || !!missing} aria-describedby={`rm-${item.id}`} className="press flex h-11 items-center justify-center gap-2 rounded-[8px] btn-primary text-[14px] font-semibold disabled:opacity-70">
          {busy && <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" />}
          {busy ? t("sending") : t("send")}
        </button>
      </div>
    </form>
  );
}

/** Estado de una solicitud y, si ya fue aprobada y la clienta envía, el campo para el número de seguimiento. */
export function ReturnStatus({ r, keyData, onTracked }: { r: LookupReturn; keyData: Key; onTracked: () => void }) {
  const t = useTranslations("returns"); const lang = useLocale() === "en" ? "en" : "es";
  const [tracking, setTracking] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const needsTracking = r.status === "approved" && r.customer_pays_return && !r.has_tracking;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg(null);
    const res = await submitReturnTracking({ ...keyData, request: r.number, tracking });
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: res.message ?? t("trackingError") }); return; }
    setMsg({ ok: true, text: t("trackingSaved") }); onTracked();
  }

  return (
    <div className="mt-2 rounded-[8px] bg-pink-soft/60 px-3 py-2 text-[13px]">
      <p className="flex items-center gap-1.5 font-semibold"><RotateCcw aria-hidden="true" size={14} className="text-gold-deep" />
        {t("requestLine", { n: r.number, kind: r.kind === "exchange" ? t("exchange") : t("return") })}: {t(`status.${r.status}` as "status.requested")}
      </p>
      {r.status === "approved" && r.ship_by && r.customer_pays_return && <p className="mt-1 text-ink-2">{t("shipBy", { date: formatDay(r.ship_by, lang) ?? r.ship_by })}</p>}
      {needsTracking && (
        <form onSubmit={send} className="mt-2 flex gap-2">
          <label htmlFor={`tr-${r.number}`} className="sr-only">{t("trackingLabel")}</label>
          <input id={`tr-${r.number}`} value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder={t("trackingPh")} maxLength={40} required
            className="h-11 min-w-0 flex-1 rounded-[8px] border border-line bg-surface px-3 text-[16px] outline-none focus:border-ink" />
          <button type="submit" disabled={busy} className="press h-11 shrink-0 rounded-[8px] btn-primary px-4 text-[14px] font-semibold disabled:opacity-70">{t("save")}</button>
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-1 ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
