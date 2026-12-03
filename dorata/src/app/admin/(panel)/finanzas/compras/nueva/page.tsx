import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { loadPurchaseOptions } from "@/server/admin/finance";
import { PurchaseEditor } from "@/components/admin/finance/PurchaseEditor";

export const metadata = { title: "Nueva compra" };

export default async function NewPurchasePage() {
  const { sb } = await requireAdmin("admin");
  const opts = await loadPurchaseOptions(sb);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <Link href="/admin/finanzas/compras" className="mb-2 inline-flex h-11 items-center gap-2 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} />Compras</Link>
      <h2 className="mb-4 font-display text-[28px] leading-[1.15]">Nueva compra</h2>
      <PurchaseEditor {...opts} initial={{ id: "", supplier_id: "", reference: "", purchased_at: today, currency: "COP", fx: "", fx_note: "", allocation_method: "value", notes: "", lines: [], charges: [] }} />
    </div>
  );
}
