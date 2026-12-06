"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, ArrowRight, Camera, Check, ExternalLink, Loader2, Package, ShieldCheck, Truck, X } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { formatWarranty } from "@/lib/warranty";
import { CLAIM_REASONS, CLAIM_REASON_LABEL_EN, CLAIM_RESOLUTION_LABEL, CLAIM_RESOLUTION_LABEL_EN, CLAIM_STATUS_LABEL, CLAIM_STATUS_LABEL_EN, canClaim, canReturn, formatDay, orderSteps, type LookupItem, type OrderLookup as Order } from "@/lib/customer-service";
import { ReturnForm, ReturnStatus } from "@/components/tienda/ReturnRequest";
import { attachClaimPhotos, lookupOrder, submitClaim, type LookupState } from "@/app/[locale]/(tienda)/mi-pedido/actions";

const input = "h-12 w-full rounded-[16px] border border-line bg-surface px-4 text-[16px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-ink";
const label = "mb-2 block text-[13px] font-semibold text-ink";
const MAX_PHOTOS = 4;

export function OrderLookup({ contactHref, defaultNumber }: { contactHref: string | null; defaultNumber?: string }) {
  const t = useTranslations("lookup");
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupOrder, null);
  // "Consultar otro" oculta este resultado; un reclamo nuevo actualiza la copia local del pedido.
  const [dismissed, setDismissed] = useState<LookupState>(null);
  const [updated, setUpdated] = useState<{ from: LookupState; order: Order } | null>(null);

  if (state?.ok && state !== dismissed) {
    const order = updated?.from === state ? updated.order : state.order;
    return <OrderView order={order} keyData={{ number: state.number, email: state.email }} contactHref={contactHref}
      onBack={() => setDismissed(state)} onClaimed={(o) => setUpdated({ from: state, order: o })} />;
  }

  const err = state && !state.ok ? state : null;
  return (
    <form action={action} className="rise rise-2 w-full rounded-[20px] text-left border border-line bg-surface p-4 shadow-[0_1px_0_var(--line)]">
      <div>
        <label htmlFor="ol-number" className={label}>{t("number")}</label>
        <input id="ol-number" name="number" inputMode="numeric" autoComplete="off" placeholder={t("numberPh")} defaultValue={err?.number ?? defaultNumber ?? ""}
          required maxLength={11} aria-describedby="ol-number-help" className={`${input} tabular`} />
        <p id="ol-number-help" className="mt-1 text-[13px] text-ink-3">{t("numberHelp")}</p>
      </div>
      <div className="mt-4">
        <label htmlFor="ol-email" className={label}>{t("email")}</label>
        <input id="ol-email" name="email" type="email" autoComplete="email" placeholder={t("emailPh")} defaultValue={err?.email ?? ""}
          required maxLength={254} className={input} />
      </div>
      {err && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-[16px] bg-danger/5 px-3 py-3 text-[14px] leading-[1.45] text-danger">
          <AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {err.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary press mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold disabled:opacity-70">
        {pending ? <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" /> : null}
        {pending ? t("searching") : t("submit")}
        {!pending && <ArrowRight aria-hidden="true" size={18} />}
      </button>
      {contactHref && <p className="mt-4 text-center text-[13px] text-ink-2">{t("noNumber")} <a href={contactHref} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">{t("writeUs")}</a></p>}
    </form>
  );
}

export function OrderView({ order, keyData, contactHref, onBack, onClaimed }: {
  order: Order; keyData: { number: string; email: string }; contactHref: string | null; onBack: () => void; onClaimed: (o: Order) => void;
}) {
  const t = useTranslations("lookup"); const tr = useTranslations("returns"); const lang = useLocale() === "en" ? "en" : "es";
  const steps = orderSteps(order, lang);
  const ship = order.shipments.find((s) => s.tracking_url || s.tracking_number) ?? null;
  const [claiming, setClaiming] = useState<string | null>(null);
  const [returning, setReturning] = useState<string | null>(null);
  const [returned, setReturned] = useState<number | null>(null);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const [done, setDone] = useState<{ number: number; photos: number } | null>(null);

  return (
    <div className="w-full text-left">
      <div className="rise flex items-center justify-between">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-ink-2">{t("order")}</p>
          <h2 className="tabular font-display text-[28px] leading-none">#{order.order_number}</h2>
        </div>
        <button type="button" onClick={onBack} className="press btn-secondary min-h-11 rounded-[8px] px-4 text-[14px]">{t("another")}</button>
      </div>
      <p className="mt-2 text-[14px] text-ink-2">{t("placed", { date: formatDay(order.placed_at, lang) ?? "" })} · {formatUSD(order.total_cents)}</p>

      {done && (
        <p role="status" className="rise mt-4 flex items-start gap-2 rounded-[16px] bg-success/10 px-3 py-3 text-[14px] leading-[1.45] text-success">
          <Check aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
          {t("claimDone", { number: done.number, photos: done.photos })}
        </p>
      )}

      {returned && (
        <p role="status" className="rise mt-4 flex items-start gap-2 rounded-[16px] bg-success/10 px-3 py-3 text-[14px] leading-[1.45] text-success">
          <Check aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
          {tr("done", { number: returned })}
        </p>
      )}

      {steps ? (
        <ol className="rise rise-1 mt-6 grid gap-0 rounded-[20px] border border-line bg-surface p-4" aria-label={t("status")}>
          {steps.map((s, i) => (
            <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden="true" className={`absolute left-[11px] top-6 h-[calc(100%-16px)] w-px ${steps[i + 1]!.done ? "bg-pink" : "bg-line"}`} />}
              <span aria-hidden="true" className={`relative z-[1] grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-pink text-ink" : "border border-line bg-surface"}`}>
                {s.done && <Check size={14} strokeWidth={2.5} />}
              </span>
              <div className="min-w-0">
                <p className={`text-[15px] ${s.current ? "font-semibold text-ink" : s.done ? "text-ink" : "text-ink-3"}`}>
                  {s.label}{s.current && <span className="sr-only"> ({t("current")})</span>}
                </p>
                {s.done && formatDay(s.at, lang) && <p className="text-[13px] text-ink-3">{formatDay(s.at, lang)}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-6 rounded-[20px] border border-line bg-cream px-4 py-4 text-[15px]">
          {order.status === "refunded" ? t("refunded") : t("cancelled")}
        </p>
      )}

      {ship && (
        <div className="rise rise-2 mt-4 flex items-center gap-3 rounded-[20px] border border-line bg-surface p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-pink-soft text-gold"><Truck aria-hidden="true" size={20} strokeWidth={1.5} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">{ship.carrier ?? t("shipping")}</p>
            {ship.tracking_number && <p className="tabular truncate text-[13px] text-ink-2">{t("tracking", { n: ship.tracking_number })}</p>}
          </div>
          {ship.tracking_url && (
            <a href={ship.tracking_url} target="_blank" rel="noopener noreferrer" className="press flex h-11 shrink-0 items-center gap-1 rounded-[8px] btn-primary px-4 text-[14px] font-semibold">
              {t("track")} <ExternalLink aria-hidden="true" size={14} />
            </a>
          )}
        </div>
      )}

      <h3 className="mt-8 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-3">{t("pieces")}</h3>
      <ul className="mt-2 grid gap-2">
        {order.items.map((it) => {
          const claim = order.claims.find((c) => c.order_item_id === it.id);
          return (
            <li key={it.id} className="rounded-[20px] border border-line bg-surface p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-cream text-gold"><Package aria-hidden="true" size={20} strokeWidth={1.5} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{it.name}{it.quantity > 1 && <span className="font-normal text-ink-2"> × {it.quantity}</span>}</p>
                  {it.variant && <p className="text-[13px] text-ink-2">{it.variant}</p>}
                  <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-2">
                    <ShieldCheck aria-hidden="true" size={14} className="text-gold" />
                    {it.warranty_months ? `${t("warranty", { d: formatWarranty(it.warranty_months, lang) })}${it.warranty_ends_on ? ` · ${t("until", { date: formatDay(it.warranty_ends_on, lang) ?? "" })}` : ""}` : t("warrantyPolicy")}
                  </p>
                  {claim && <p className="mt-1 text-[13px] font-semibold text-ink">{t("claim", { n: claim.number })}: {(lang === "en" ? CLAIM_STATUS_LABEL_EN : CLAIM_STATUS_LABEL)[claim.status]}{claim.resolution ? ` · ${(lang === "en" ? CLAIM_RESOLUTION_LABEL_EN : CLAIM_RESOLUTION_LABEL)[claim.resolution]}` : ""}</p>}
                </div>
              </div>
              {(order.returns ?? []).filter((r) => r.order_item_id === it.id).slice(0, 1).map((r) => (
                <ReturnStatus key={r.number} r={r} keyData={keyData}
                  onTracked={() => onClaimed({ ...order, returns: (order.returns ?? []).map((x) => (x.number === r.number ? { ...x, has_tracking: true } : x)) })} />
              ))}
              {canReturn(order, it.id, today) && returning !== it.id && claiming !== it.id && (
                <button type="button" onClick={() => { setReturning(it.id); setClaiming(null); setReturned(null); }} className="press btn-secondary mt-3 min-h-11 w-full rounded-[8px] text-[14px] font-semibold">
                  {tr("start")}
                </button>
              )}
              {returning === it.id && (
                <ReturnForm item={it} keyData={keyData} contactHref={contactHref} windowEnds={formatDay(order.return_window_ends_on ?? null, lang)} onCancel={() => setReturning(null)}
                  onDone={(r) => { setReturning(null); setReturned(r.number); onClaimed({ ...order, returns: [r, ...(order.returns ?? [])] }); }} />
              )}
              {canClaim(order, it.id) && claiming !== it.id && returning !== it.id && (
                <button type="button" onClick={() => { setClaiming(it.id); setReturning(null); setDone(null); }} className="press btn-secondary mt-3 min-h-11 w-full rounded-[8px] text-[14px] font-semibold">
                  {t("report")}
                </button>
              )}
              {claiming === it.id && (
                <ClaimForm item={it} keyData={keyData} onCancel={() => setClaiming(null)} onDone={(n, photos) => {
                  setClaiming(null); setDone({ number: n, photos });
                  onClaimed({ ...order, claims: [{ number: n, status: "submitted", created_at: new Date().toISOString(), order_item_id: it.id, resolution: null }, ...order.claims] });
                }} />
              )}
            </li>
          );
        })}
      </ul>

      {/* Certificados: solo físicos, dentro del empaque (decisión de la dueña 5-dic). El registro sigue en el panel. */}
      {contactHref && <p className="mt-8 text-center text-[13px] text-ink-2">{t("somethingWrong")} <a href={contactHref} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">{t("writeUs")}</a></p>}
    </div>
  );
}

/** Reduce la foto en el navegador (≤1600 px, JPEG) para que suba rápido con datos móviles. HEIC sin soporte se sube tal cual. */
async function prepare(file: File): Promise<{ blob: Blob; ext: string }> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    if (blob) return { blob, ext: "jpg" };
  } catch { /* el formato no se puede leer aquí */ }
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : file.type === "image/heic" ? "heic" : "jpg";
  return { blob: file, ext };
}

async function uploadPhoto(path: string, blob: Blob, ext: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  const type = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  const res = await fetch(`${url.replace(/\/$/, "")}/storage/v1/object/warranty-claims/${path}`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": type, "x-upsert": "false" }, body: blob,
  });
  return res.ok;
}

function ClaimForm({ item, keyData, onCancel, onDone }: {
  item: LookupItem; keyData: { number: string; email: string }; onCancel: () => void; onDone: (number: number, photos: number) => void;
}) {
  const t = useTranslations("lookup"); const lang = useLocale() === "en" ? "en" : "es";
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [complete, setComplete] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<null | "sending" | "photos">(null);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null); setBusy("sending");
    const r = await submitClaim({ ...keyData, itemId: item.id, reason, description, complete });
    if (!r.ok) { setError(r.message); setBusy(null); return; }
    let photos = 0;
    if (files.length) {
      setBusy("photos");
      for (const [i, f] of files.slice(0, MAX_PHOTOS).entries()) {
        try { const p = await prepare(f); if (await uploadPhoto(`${r.claimId}/${r.uploadToken}/${i + 1}.${p.ext}`, p.blob, p.ext)) photos++; } catch { /* sigue con las demás */ }
      }
      if (photos) photos = await attachClaimPhotos(r.claimId, r.uploadToken);
    }
    setBusy(null);
    onDone(r.number, photos);
  }

  const radio = (active: boolean) => `press flex min-h-10 items-center rounded-[6px] border px-3 text-[13px] transition-colors duration-150 ${active ? "border-pink bg-pink-soft font-semibold text-ink" : "border-line bg-surface text-ink-2 hover:border-ink-3"}`;
  return (
    <form onSubmit={send} className="mt-4 border-t border-line pt-4" aria-label={t("claimForm", { name: item.name })}>
      <fieldset>
        <legend className={label}>{t("what")}</legend>
        <div className="flex flex-wrap gap-2">
          {CLAIM_REASONS.map((r) => (
            <label key={r.value} className={radio(reason === r.value)}>
              <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="sr-only" />{lang === "en" ? CLAIM_REASON_LABEL_EN[r.value] : r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`d-${item.id}`} className={`${label} mt-4`}>{t("describe")}</label>
      <textarea id={`d-${item.id}`} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} required minLength={10}
        placeholder={t("describePh")} className={`${input} h-auto py-3`} />
      <fieldset className="mt-4">
        <legend className={label}>{t("complete")}</legend>
        <div className="flex gap-2">
          {[["yes", t("yesComplete")], ["no", t("missingPart")]].map(([v, l]) => (
            <label key={v} className={radio(complete === v)}><input type="radio" name="complete" value={v} checked={complete === v} onChange={() => setComplete(v!)} className="sr-only" />{l}</label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <p className={label}>{t("photos", { max: MAX_PHOTOS })}</p>
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="flex h-11 items-center gap-1 rounded-[8px] bg-cream pl-3 text-[13px]">
              {t("photo", { n: i + 1 })}
              <button type="button" aria-label={t("removePhoto", { n: i + 1 })} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="grid size-11 place-items-center"><X aria-hidden="true" size={16} /></button>
            </span>
          ))}
          {files.length < MAX_PHOTOS && (
            <label className="press flex h-11 cursor-pointer items-center gap-2 rounded-[8px] border border-dashed border-ink-3 px-4 text-[14px]">
              <Camera aria-hidden="true" size={18} /> {t("addPhoto")}
              <input type="file" accept="image/*" multiple className="sr-only"
                onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_PHOTOS)); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <p className="mt-1 text-[13px] text-ink-3">{t("photoTip")}</p>
      </div>
      {error && <p role="alert" className="mt-4 flex items-start gap-2 text-[14px] text-danger"><AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {error}</p>}
      <div className="mt-6 grid grid-cols-[auto_1fr] gap-2">
        <button type="button" onClick={onCancel} disabled={!!busy} className="press btn-secondary h-11 rounded-[8px] px-5 text-[14px]">{t("cancel")}</button>
        <button type="submit" disabled={!!busy} className="press flex h-11 items-center justify-center gap-2 rounded-[8px] btn-primary text-[14px] font-semibold disabled:opacity-70">
          {busy && <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" />}
          {busy === "photos" ? t("uploading") : busy ? t("sending") : t("send")}
        </button>
      </div>
      <p className="mt-3 text-[12px] leading-[1.45] text-ink-3">{t("reviewNote")}</p>
    </form>
  );
}
