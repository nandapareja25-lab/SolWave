import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Clock, ImageOff, PackageCheck } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader, areaCls, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { CLAIM_REASON_LABEL, CLAIM_RESOLUTION_LABEL, type ClaimReason, type ClaimResolution, type ClaimStatus } from "@/lib/customer-service";
import { ADMIN_CLAIM_STATUS, claimDeadline, fmtDay, nyDate } from "@/lib/after-sale";
import { decideClaim, markPieceReceived } from "../actions";

export const metadata = { title: "Reclamo de garantía" };

const when = (s: string) => new Date(s).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

type Claim = {
  id: string; claim_number: number; status: ClaimStatus; reason_category: string; description: string | null; piece_is_complete: boolean;
  within_warranty: boolean | null; decision_notes: string | null; internal_notes: string | null; resolution: ClaimResolution | null;
  created_at: string; piece_received_on: string | null; source: string; customer_id: string | null; order_id: string;
  orders: { order_number: number; customer_name: string | null; email: string | null } | null;
  order_items: { product_name: string; variant_title: string | null; sku: string; warranty_months: number; warranty_ends_on: string | null } | null;
};

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { sb } = await requireAdmin("staff");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: c }, { data: photos }, { data: events }] = await Promise.all([
    sb.from("warranty_claims").select("id,claim_number,status,reason_category,description,piece_is_complete,within_warranty,decision_notes,internal_notes,resolution,created_at,piece_received_on,source,customer_id,order_id,orders(order_number,customer_name,email),order_items(product_name,variant_title,sku,warranty_months,warranty_ends_on)").eq("id", id).maybeSingle(),
    sb.from("warranty_claim_photos").select("id,storage_path,position").eq("claim_id", id).order("position"),
    sb.from("warranty_claim_events").select("id,type,message,created_at").eq("claim_id", id).order("created_at", { ascending: false }),
  ]);
  if (!c) notFound();
  const claim = c as unknown as Claim;
  const paths = (photos ?? []).map((p) => p.storage_path);
  const signed = paths.length ? (await sb.storage.from("warranty-claims").createSignedUrls(paths, 600)).data ?? [] : [];
  const urls = signed.map((s) => s.signedUrl).filter((u): u is string => !!u);
  const dl = claimDeadline(claim);
  const closed = claim.status === "resolved" || claim.status === "rejected";
  const item = claim.order_items;
  const hidden = <input type="hidden" name="claim_id" value={claim.id} />;
  const statuses: ClaimStatus[] = claim.status === "resolved" ? ["resolved"] : ["submitted", "in_review", "approved", "rejected", "resolved"];

  return (
    <>
      <Link href="/admin/garantias" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Garantías</Link>
      <PageHeader eyebrow={`${claim.source === "web" ? "Desde Mi pedido" : "Registrado por el equipo"} · ${when(claim.created_at)}`}
        title={`Reclamo #${claim.claim_number}`} description={<span className="font-semibold text-ink">{ADMIN_CLAIM_STATUS[claim.status]}{claim.resolution ? ` · ${CLAIM_RESOLUTION_LABEL[claim.resolution]}` : ""}</span>} />

      {dl && (
        <p role="status" className={`mb-4 flex items-center gap-2 rounded-[4px] px-4 py-3 text-[14px] ${dl.tone === "late" ? "border border-danger/40 bg-danger/5 text-danger" : dl.tone === "soon" ? "bg-gold/15 text-gold-deep" : "bg-cream text-ink"}`}>
          <Clock aria-hidden="true" size={18} className="shrink-0" /> {dl.due ? `${dl.tone === "late" ? "Plazo vencido:" : dl.label} ${fmtDay(dl.due)}` : `${dl.label}: registra el día que llegue para empezar a contar 15 días hábiles.`}
        </p>
      )}
      {!claim.piece_is_complete && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">
          <AlertTriangle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> La clienta indicó que la pieza está incompleta. Según la política, las piezas incompletas no se reciben.
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="grid gap-6">
          <Card title="Lo que reporta" step={1}>
            <p className="text-[17px] font-semibold">{CLAIM_REASON_LABEL[claim.reason_category as ClaimReason] ?? claim.reason_category}</p>
            {claim.description && <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{claim.description}</p>}
            <div className="mt-4">
              {urls.length === 0 ? (
                <p className="flex items-center gap-2 text-[14px] text-ink-2"><ImageOff aria-hidden="true" size={16} /> Sin fotos. Pídeselas por correo si las necesitas.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {urls.map((u, i) => (
                    <li key={i}>
                      <a href={u} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-[4px] border border-line">
                        {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de un bucket privado */}
                        <img src={u} alt={`Foto ${i + 1} del reclamo`} className="aspect-square w-full object-cover" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {urls.length > 0 && <p className={`${helpCls} mt-2`}>Los enlaces de las fotos duran 10 minutos; recarga la página para verlas de nuevo.</p>}
            </div>
          </Card>

          <Card title="Pieza y pedido" step={2}>
            <div className="grid gap-1 text-[14px]">
              <p className="text-[15px] font-semibold">{item?.product_name ?? "Pieza"}{item?.variant_title ? ` · ${item.variant_title}` : ""}</p>
              {item && <p className="text-ink-2">{item.sku}{item.warranty_ends_on ? ` · garantía hasta ${fmtDay(item.warranty_ends_on)}` : ""}</p>}
              {claim.within_warranty === false && <p className="font-semibold text-danger">Fuera del periodo de garantía.</p>}
              {claim.within_warranty === true && <p className="text-success">Dentro del periodo de garantía.</p>}
              <p className="mt-2">
                <Link href={`/admin/pedidos/${claim.order_id}`} className="underline underline-offset-4">Pedido #{claim.orders?.order_number}</Link>
                {" · "}{claim.customer_id ? <Link href={`/admin/clientes/${claim.customer_id}`} className="underline underline-offset-4">{claim.orders?.customer_name ?? "Clienta"}</Link> : claim.orders?.customer_name ?? "Sin nombre"}
              </p>
              {claim.orders?.email && <a href={`mailto:${claim.orders.email}?subject=${encodeURIComponent(`Tu reclamo de garantía #${claim.claim_number}`)}`} className="w-fit break-all text-ink-2 underline underline-offset-4">{claim.orders.email}</a>}
            </div>
          </Card>

          <Card title="Historial" step={3}>
            <ol className="grid gap-3">
              {(events ?? []).map((e) => (
                <li key={e.id} className="grid grid-cols-[110px_1fr] gap-3 text-[14px]">
                  <span className="text-[13px] text-ink-2">{when(e.created_at)}</span>
                  <span>{e.type === "status" ? (e.message ?? "").split(" → ").map((s: string) => ADMIN_CLAIM_STATUS[s as ClaimStatus] ?? s).join(" → ") : e.message ?? e.type}</span>
                </li>
              ))}
              {(events ?? []).length === 0 && <li className="text-[14px] text-ink-2">Recibido {when(claim.created_at)}. Aún sin cambios.</li>}
            </ol>
          </Card>
        </div>

        <div className="grid gap-6">
          <Card title="Decisión" step={1}>
            <ActionForm action={decideClaim} submitLabel="Guardar decisión" primary={claim.status === "submitted"}>
              {hidden}
              <label className={labelCls}>Estado
                <select name="status" defaultValue={claim.status === "submitted" ? "in_review" : claim.status} className={inputCls}>
                  {statuses.map((s) => <option key={s} value={s} disabled={!claim.piece_is_complete && (s === "approved" || s === "resolved")}>{ADMIN_CLAIM_STATUS[s]}</option>)}
                </select>
              </label>
              <label className={labelCls}>Cómo se resolvió (al marcar «Resuelto»)
                <select name="resolution" defaultValue={claim.resolution ?? ""} className={inputCls}>
                  <option value="">Sin definir</option>
                  {(Object.keys(CLAIM_RESOLUTION_LABEL) as ClaimResolution[]).map((r) => <option key={r} value={r}>{CLAIM_RESOLUTION_LABEL[r]}</option>)}
                </select>
                <span className={helpCls}>La política aprobada es cambio por la misma referencia o una de igual valor; reembolso solo si la ley lo exige.</span>
              </label>
              <label className={labelCls}>Mensaje para la clienta (obligatorio si se rechaza)
                <textarea name="decision_notes" rows={3} maxLength={1000} defaultValue={claim.decision_notes ?? ""} className={areaCls} />
              </label>
              <label className={labelCls}>Nota interna (no la ve la clienta)
                <textarea name="internal_notes" rows={2} maxLength={2000} defaultValue={claim.internal_notes ?? ""} className={areaCls} />
              </label>
            </ActionForm>
          </Card>

          {!closed && (
            <Card title="Llegada de la pieza" step={2}>
              {claim.piece_received_on ? (
                <p className="flex items-center gap-2 text-[14px]"><PackageCheck aria-hidden="true" size={18} className="text-success" /> Recibida el {fmtDay(claim.piece_received_on)}.</p>
              ) : (
                <ActionForm action={markPieceReceived} submitLabel="Registrar llegada">
                  {hidden}
                  <label className={labelCls}>Día en que llegó<input name="on" type="date" max={nyDate()} defaultValue={nyDate()} className={inputCls} /></label>
                  <p className={helpCls}>Si se aprueba, MAXLO paga el envío de ida y de vuelta.</p>
                </ActionForm>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
