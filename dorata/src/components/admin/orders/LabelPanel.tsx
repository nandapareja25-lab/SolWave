import { AlertTriangle, ExternalLink, FileText, RefreshCw, Search, ShoppingCart, Truck } from "lucide-react";
import { Card, helpCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { TRACKING_LABEL, REFUND_LABEL, labelDiff } from "@/lib/shipping-labels";
import { buyLabels, quoteLabels, refreshLabelRefund, refundLabel } from "@/app/admin/(panel)/pedidos/label-actions";

export type LabelShipment = {
  id: string; provider: string; tracking_number: string | null; tracking_url: string | null; label_url: string | null;
  label_cost_cents: number | null; tracking_status: string | null; refund_status: string | null; shipped_at: string | null; created_at: string;
};
export type LabelDraft = { rate_cents: number; to_zip: string | null; parcel: { package?: string; weight_oz?: number } | null; created_at: string };

/** Etiqueta USPS de un pedido: cotizar (gratis) → ver diferencia → comprar con confirmación → imprimir / reembolsar. */
export function LabelPanel({ orderId, chargedCents, quotedCents, quotedZip, zipMismatch, canBuy, connected, testMode, draft, shipments }: {
  orderId: string; chargedCents: number; quotedCents: number | null; quotedZip: string | null; zipMismatch: boolean;
  canBuy: boolean; connected: boolean; testMode: boolean; draft: LabelDraft | null; shipments: LabelShipment[];
}) {
  const hidden = <input type="hidden" name="order_id" value={orderId} />;
  const labels = shipments.filter((s) => s.provider === "easypost");
  const active = labels.find((s) => s.refund_status !== "refunded");
  return (
    <Card title="Etiqueta USPS" step={1}>
      <div className="grid gap-4 text-[14px]">
        {testMode && <p className="rounded-[4px] bg-gold/15 px-3 py-2 text-[13px] font-semibold">Modo prueba: las etiquetas no se cobran ni sirven para enviar.</p>}
        {!connected && <p className="text-ink-2">EasyPost aún no está conectado. Mientras tanto puedes marcar el envío a mano abajo.</p>}

        {labels.map((s) => (
          <div key={s.id} className="grid gap-2 rounded-[8px] border border-line p-3">
            <p className="flex items-center gap-2 font-semibold"><Truck aria-hidden="true" size={16} /> {s.tracking_number}</p>
            <p className="text-ink-2">{s.refund_status ? REFUND_LABEL[s.refund_status] ?? s.refund_status : TRACKING_LABEL[s.tracking_status ?? "unknown"] ?? s.tracking_status}</p>
            {s.label_cost_cents != null && <p className="text-ink-2">Costo: <span className="tabular">{formatUSD(s.label_cost_cents)}</span> · registrado en Contabilidad</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {s.label_url && !s.refund_status && <a href={s.label_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4"><FileText aria-hidden="true" size={16} /> Imprimir etiqueta (PDF)</a>}
              {s.tracking_url && <a href={s.tracking_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4">Seguimiento USPS <ExternalLink aria-hidden="true" size={12} /></a>}
            </div>
            {!s.refund_status && !s.shipped_at && (!s.tracking_status || s.tracking_status === "pre_transit" || s.tracking_status === "unknown") && (
              <ActionForm action={refundLabel} submitLabel="Pedir reembolso de la etiqueta" danger>
                <input type="hidden" name="shipment_id" value={s.id} />
                <p className={helpCls}>Solo si no la vas a usar (dirección equivocada, pedido cancelado). USPS devuelve el dinero al saldo de EasyPost en unos días; Contabilidad se ajusta sola.</p>
              </ActionForm>
            )}
            {s.refund_status === "submitted" && (
              <ActionForm action={refreshLabelRefund} submitLabel="Consultar estado del reembolso" icon={<RefreshCw aria-hidden="true" size={16} />}>
                <input type="hidden" name="shipment_id" value={s.id} />
              </ActionForm>
            )}
          </div>
        ))}

        {!active && canBuy && connected && (
          draft ? (() => {
            const d = labelDiff(draft.rate_cents, chargedCents);
            return (
              <div className="grid gap-3">
                <dl className="grid gap-1">
                  <div className="flex justify-between"><dt className="text-ink-2">Tarifa real USPS (dirección final)</dt><dd className="tabular font-semibold">{formatUSD(draft.rate_cents)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-2">Cobrado a la clienta</dt><dd className="tabular">{formatUSD(chargedCents)}</dd></div>
                  {quotedCents != null && <div className="flex justify-between"><dt className="text-ink-2">Cotizado en el carrito{quotedZip ? ` (ZIP ${quotedZip})` : ""}</dt><dd className="tabular">{formatUSD(quotedCents)}</dd></div>}
                  <div className={`flex justify-between font-semibold ${zipMismatch ? "" : d.cents > 0 ? "text-danger" : "text-success"}`}><dt>{d.text}</dt><dd className="tabular">{d.cents === 0 ? "—" : formatUSD(Math.abs(d.cents))}</dd></div>
                </dl>
                {draft.parcel && <p className={helpCls}>{draft.parcel.package} · {draft.parcel.weight_oz} oz · destino {draft.to_zip}</p>}
                {zipMismatch && (
                  <p role="alert" className="flex items-start gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-3 py-2 text-danger">
                    <AlertTriangle aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
                    <span>La clienta cambió el código postal al pagar ({quotedZip} → {draft.to_zip}). La tarifa de arriba ya es la de la dirección real{d.cents > 0 ? <>; la tienda asume <b className="tabular">{formatUSD(d.cents)}</b> de diferencia</> : ""}.</span>
                  </p>
                )}
                <ActionForm action={buyLabels} submitLabel="Comprar etiqueta" primary icon={<ShoppingCart aria-hidden="true" size={16} />}>
                  {hidden}
                  <label className="flex items-start gap-3 text-[14px]">
                    <input type="checkbox" name="confirm" required className="mt-0.5 size-5 accent-[var(--ink)]" />
                    <span>Confirmo comprar esta etiqueta por <b className="tabular">{formatUSD(draft.rate_cents)}</b>{testMode ? " (prueba, sin cobro)" : " con el saldo prepagado de tu cuenta de envíos"}.</span>
                  </label>
                </ActionForm>
                <ActionForm action={quoteLabels} submitLabel="Volver a cotizar" icon={<RefreshCw aria-hidden="true" size={16} />}>{hidden}</ActionForm>
              </div>
            );
          })() : (
            <ActionForm action={quoteLabels} submitLabel="Cotizar etiqueta" primary icon={<Search aria-hidden="true" size={16} />}>
              {hidden}
              <p className={helpCls}>Pide la tarifa real con la dirección final de la clienta. No compra nada.</p>
            </ActionForm>
          )
        )}
      </div>
    </Card>
  );
}
