"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ShoppingCart } from "lucide-react";
import { ActionForm, type ActionResult } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { labelDiff } from "@/lib/shipping-labels";

export type BulkRow = { id: string; orderNumber: number; customer: string; chargedCents: number; rateCents: number;
  zipMismatch: boolean; quotedZip: string | null; toZip: string | null };

/** Compra en lote: el total se recalcula con lo que está marcado y no se puede comprar sin selección. */
export function BulkBuyForm({ rows, action, testMode }: {
  rows: BulkRow[]; action: (prev: ActionResult, form: FormData) => Promise<ActionResult>; testMode: boolean;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.filter((r) => !r.zipMismatch).map((r) => r.id)));
  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const chosen = rows.filter((r) => picked.has(r.id));
  const total = chosen.reduce((s, r) => s + r.rateCents, 0);
  const label = chosen.length === 0 ? "Marca al menos un pedido" : `Comprar ${chosen.length} ${chosen.length === 1 ? "etiqueta" : "etiquetas"} · ${formatUSD(total)}`;
  return (
    <ActionForm action={action} submitLabel={label} primary disabled={chosen.length === 0} icon={<ShoppingCart aria-hidden="true" size={16} />}>
      <ul className="grid divide-y divide-line">
        {rows.map((r) => {
          const diff = labelDiff(r.rateCents, r.chargedCents);
          return (
            <li key={r.id} className="py-2">
              <label className="flex min-h-11 items-start gap-3 text-[14px]">
                <input type="checkbox" name="order_id" value={r.id} checked={picked.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} className="mt-0.5 size-5 accent-[var(--ink)]" />
                <span className="min-w-0 flex-1">
                  <Link href={`/admin/pedidos/${r.id}`} className="font-semibold underline underline-offset-4">#{r.orderNumber}</Link> · {r.customer}
                  <span className="block text-ink-2">Cobrado {formatUSD(r.chargedCents)} · <span className={diff.cents > 0 ? "text-danger" : ""}>{diff.text}{diff.cents !== 0 ? ` ${formatUSD(Math.abs(diff.cents))}` : ""}</span></span>
                  {r.zipMismatch && <span className="mt-1 flex items-start gap-1 text-danger"><AlertTriangle aria-hidden="true" size={14} className="mt-0.5 shrink-0" />Cambió el código postal al pagar ({r.quotedZip} → {r.toZip}). Revísalo y márcalo si estás de acuerdo.</span>}
                </span>
                <span className="tabular font-semibold">{formatUSD(r.rateCents)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && <label className="flex items-start gap-3 rounded-[8px] bg-cream px-3 py-3 text-[14px]">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-5 accent-[var(--ink)]" />
        <span aria-live="polite">Confirmo comprar {chosen.length === 1 ? "1 etiqueta" : `${chosen.length} etiquetas`} por <b className="tabular">{formatUSD(total)}</b>{testMode ? " (prueba, sin cobro)" : " con el saldo prepagado de tu cuenta de envíos"}.</span>
      </label>}
    </ActionForm>
  );
}
