"use client";

import { useActionState, useState } from "react";
import { AlertCircle, ArrowRight, Camera, Check, ExternalLink, Loader2, Package, ShieldCheck, Truck, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatUSD } from "@/lib/money";
import { formatWarranty } from "@/lib/warranty";
import { CLAIM_REASONS, CLAIM_RESOLUTION_LABEL, CLAIM_STATUS_LABEL, canClaim, formatDay, orderSteps, type LookupItem, type OrderLookup as Order } from "@/lib/customer-service";
import { attachClaimPhotos, lookupOrder, submitClaim, type LookupState } from "@/app/[locale]/(tienda)/mi-pedido/actions";

const input = "h-12 w-full rounded-[4px] border border-line bg-surface px-4 text-[16px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-gold-deep";
const label = "mb-2 block text-[13px] font-semibold text-ink";
const MAX_PHOTOS = 4;

export function OrderLookup({ contactHref }: { contactHref: string | null }) {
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
    <form action={action} className="rise rise-2 w-full rounded-[6px] text-left border border-line bg-surface p-4 shadow-[0_1px_0_var(--line)]">
      <div>
        <label htmlFor="ol-number" className={label}>Número de pedido</label>
        <input id="ol-number" name="number" inputMode="numeric" autoComplete="off" placeholder="Ej.: 1024" defaultValue={err?.number ?? ""}
          required maxLength={11} aria-describedby="ol-number-help" className={`${input} tabular`} />
        <p id="ol-number-help" className="mt-1 text-[13px] text-ink-3">Está en el correo de confirmación de tu compra.</p>
      </div>
      <div className="mt-4">
        <label htmlFor="ol-email" className={label}>Correo de la compra</label>
        <input id="ol-email" name="email" type="email" autoComplete="email" placeholder="tucorreo@ejemplo.com" defaultValue={err?.email ?? ""}
          required maxLength={254} className={input} />
      </div>
      {err && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-[4px] bg-danger/5 px-3 py-3 text-[14px] leading-[1.45] text-danger">
          <AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {err.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-gold press mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold uppercase tracking-[.06em] disabled:opacity-70">
        {pending ? <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" /> : null}
        {pending ? "Buscando…" : "Ver mi pedido"}
        {!pending && <ArrowRight aria-hidden="true" size={18} />}
      </button>
      {contactHref && <p className="mt-4 text-center text-[13px] text-ink-2">¿No encuentras el número? <a href={contactHref} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Escríbenos</a></p>}
    </form>
  );
}

export function OrderView({ order, keyData, contactHref, onBack, onClaimed }: {
  order: Order; keyData: { number: string; email: string }; contactHref: string | null; onBack: () => void; onClaimed: (o: Order) => void;
}) {
  const steps = orderSteps(order);
  const ship = order.shipments.find((s) => s.tracking_url || s.tracking_number) ?? null;
  const [claiming, setClaiming] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: number; photos: number } | null>(null);

  return (
    <div className="w-full text-left">
      <div className="rise flex items-center justify-between">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-gold-deep">Pedido</p>
          <h2 className="tabular font-display text-[28px] leading-none">#{order.order_number}</h2>
        </div>
        <button type="button" onClick={onBack} className="press min-h-11 rounded-full border border-line px-4 text-[14px]">Consultar otro</button>
      </div>
      <p className="mt-2 text-[14px] text-ink-2">Compra del {formatDay(order.placed_at)} · {formatUSD(order.total_cents)}</p>

      {done && (
        <p role="status" className="rise mt-4 flex items-start gap-2 rounded-[4px] bg-success/10 px-3 py-3 text-[14px] leading-[1.45] text-success">
          <Check aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
          Recibimos tu reclamo #{done.number}{done.photos ? ` con ${done.photos} foto${done.photos > 1 ? "s" : ""}` : ""}. Lo revisamos y te escribimos al correo de la compra.
        </p>
      )}

      {steps ? (
        <ol className="rise rise-1 mt-6 grid gap-0 rounded-[6px] border border-line bg-surface p-4" aria-label="Estado del pedido">
          {steps.map((s, i) => (
            <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden="true" className={`absolute left-[11px] top-6 h-[calc(100%-16px)] w-px ${steps[i + 1]!.done ? "bg-gold-deep" : "bg-line"}`} />}
              <span aria-hidden="true" className={`relative z-[1] grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-gold-deep text-surface" : "border border-line bg-surface"}`}>
                {s.done && <Check size={14} strokeWidth={2.5} />}
              </span>
              <div className="min-w-0">
                <p className={`text-[15px] ${s.current ? "font-semibold text-ink" : s.done ? "text-ink" : "text-ink-3"}`}>
                  {s.label}{s.current && <span className="sr-only"> (estado actual)</span>}
                </p>
                {s.done && formatDay(s.at) && <p className="text-[13px] text-ink-3">{formatDay(s.at)}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-6 rounded-[6px] border border-line bg-cream px-4 py-4 text-[15px]">
          Este pedido está <strong>{order.status === "refunded" ? "reembolsado" : "cancelado"}</strong>. Si tienes dudas, escríbenos.
        </p>
      )}

      {ship && (
        <div className="rise rise-2 mt-4 flex items-center gap-3 rounded-[6px] border border-line bg-surface p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-deep"><Truck aria-hidden="true" size={20} strokeWidth={1.5} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">{ship.carrier ?? "Envío"}</p>
            {ship.tracking_number && <p className="tabular truncate text-[13px] text-ink-2">Guía {ship.tracking_number}</p>}
          </div>
          {ship.tracking_url && (
            <a href={ship.tracking_url} target="_blank" rel="noopener noreferrer" className="press flex h-11 shrink-0 items-center gap-1 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink">
              Rastrear <ExternalLink aria-hidden="true" size={14} />
            </a>
          )}
        </div>
      )}

      <h3 className="mt-8 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-3">Tus piezas</h3>
      <ul className="mt-2 grid gap-2">
        {order.items.map((it) => {
          const claim = order.claims.find((c) => c.order_item_id === it.id);
          return (
            <li key={it.id} className="rounded-[6px] border border-line bg-surface p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-cream text-gold-deep"><Package aria-hidden="true" size={20} strokeWidth={1.5} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{it.name}{it.quantity > 1 && <span className="font-normal text-ink-2"> × {it.quantity}</span>}</p>
                  {it.variant && <p className="text-[13px] text-ink-2">{it.variant}</p>}
                  <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-2">
                    <ShieldCheck aria-hidden="true" size={14} className="text-gold-deep" />
                    {it.warranty_months ? `Garantía ${formatWarranty(it.warranty_months)}${it.warranty_ends_on ? ` · hasta ${formatDay(it.warranty_ends_on)}` : ""}` : "Garantía según política vigente"}
                  </p>
                  {claim && <p className="mt-1 text-[13px] font-semibold text-ink">Reclamo #{claim.number}: {CLAIM_STATUS_LABEL[claim.status]}{claim.resolution ? ` · ${CLAIM_RESOLUTION_LABEL[claim.resolution]}` : ""}</p>}
                </div>
              </div>
              {canClaim(order, it.id) && claiming !== it.id && (
                <button type="button" onClick={() => { setClaiming(it.id); setDone(null); }} className="press mt-3 min-h-11 w-full rounded-full border border-ink text-[14px] font-semibold">
                  Reportar un problema con esta pieza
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

      {order.certificates.length > 0 && (
        <>
          <h3 className="mt-8 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-3">Certificado de autenticidad</h3>
          <ul className="mt-2 grid gap-2">
            {order.certificates.map((c) => (
              <li key={c.code}>
                <Link href={`/verificar?codigo=${c.code}`} className="press flex min-h-12 items-center justify-between rounded-[6px] border border-line bg-surface px-4">
                  <span className="text-[15px]">Tarjeta {c.card} · <span className="tabular font-semibold">{c.code}</span></span>
                  <ArrowRight aria-hidden="true" size={18} className="text-gold-deep" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {contactHref && <p className="mt-8 text-center text-[13px] text-ink-2">¿Algo no está bien? <a href={contactHref} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Escríbenos</a></p>}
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

  const radio = (active: boolean) => `press flex min-h-11 items-center rounded-full border px-4 text-[14px] ${active ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface"}`;
  return (
    <form onSubmit={send} className="mt-4 border-t border-line pt-4" aria-label={`Reclamo de garantía: ${item.name}`}>
      <fieldset>
        <legend className={label}>¿Qué le pasó?</legend>
        <div className="flex flex-wrap gap-2">
          {CLAIM_REASONS.map((r) => (
            <label key={r.value} className={radio(reason === r.value)}>
              <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="sr-only" />{r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`d-${item.id}`} className={`${label} mt-4`}>Cuéntanos qué notaste</label>
      <textarea id={`d-${item.id}`} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} required minLength={10}
        placeholder="Ej.: a los 2 meses el broche dejó de cerrar." className={`${input} h-auto py-3`} />
      <fieldset className="mt-4">
        <legend className={label}>¿Tienes la pieza completa?</legend>
        <div className="flex gap-2">
          {[["yes", "Sí, completa"], ["no", "Le falta una parte"]].map(([v, l]) => (
            <label key={v} className={radio(complete === v)}><input type="radio" name="complete" value={v} checked={complete === v} onChange={() => setComplete(v!)} className="sr-only" />{l}</label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <p className={label}>Fotos (hasta {MAX_PHOTOS})</p>
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="flex h-11 items-center gap-1 rounded-full bg-cream pl-3 text-[13px]">
              Foto {i + 1}
              <button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="grid size-11 place-items-center"><X aria-hidden="true" size={16} /></button>
            </span>
          ))}
          {files.length < MAX_PHOTOS && (
            <label className="press flex h-11 cursor-pointer items-center gap-2 rounded-full border border-dashed border-ink-3 px-4 text-[14px]">
              <Camera aria-hidden="true" size={18} /> Agregar foto
              <input type="file" accept="image/*" multiple className="sr-only"
                onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_PHOTOS)); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <p className="mt-1 text-[13px] text-ink-3">Con buena luz, donde se vea el detalle.</p>
      </div>
      {error && <p role="alert" className="mt-4 flex items-start gap-2 text-[14px] text-danger"><AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> {error}</p>}
      <div className="mt-6 grid grid-cols-[auto_1fr] gap-2">
        <button type="button" onClick={onCancel} disabled={!!busy} className="press h-12 rounded-full border border-line px-5 text-[15px]">Cancelar</button>
        <button type="submit" disabled={!!busy} className="press flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink disabled:opacity-70">
          {busy && <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" />}
          {busy === "photos" ? "Subiendo fotos…" : busy ? "Enviando…" : "Enviar reclamo"}
        </button>
      </div>
      <p className="mt-3 text-[12px] leading-[1.45] text-ink-3">La tienda revisa cada caso según la política de garantía. Enviar el reclamo no significa que esté aprobado.</p>
    </form>
  );
}
