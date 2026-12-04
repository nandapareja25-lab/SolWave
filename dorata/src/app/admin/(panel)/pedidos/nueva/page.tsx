import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { ManualOrderForm, type SellableVariant } from "@/components/admin/orders/ManualOrderForm";

export const metadata = { title: "Registrar venta" };

type Raw = { id: string; sku: string; title: string | null; price_cents: number; inventory_levels: { on_hand: number; reserved: number } | null;
  products: { status: string; product_translations: { name: string; locale: string }[] } | null };

/** Venta por Instagram, WhatsApp, TikTok o en persona: usa el mismo inventario que la tienda web. */
export default async function NewManualOrderPage() {
  const { sb } = await requireAdmin("admin");
  const { data } = await sb.from("product_variants")
    .select("id,sku,title,price_cents,inventory_levels(on_hand,reserved),products!inner(status,product_translations(name,locale))")
    .neq("products.status", "archived").order("sku");
  const variants: SellableVariant[] = ((data ?? []) as unknown as Raw[])
    .map((v) => ({
      id: v.id, sku: v.sku, priceCents: v.price_cents,
      name: `${v.products?.product_translations.find((t) => t.locale === "es")?.name ?? v.sku}${v.title && v.title !== "Única" ? ` · ${v.title}` : ""}`,
      available: Math.max(0, (v.inventory_levels?.on_hand ?? 0) - (v.inventory_levels?.reserved ?? 0)),
    }))
    .filter((v) => v.available > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  return (
    <>
      <Link href="/admin/pedidos" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Pedidos</Link>
      <PageHeader title="Registrar venta manual" description="Para ventas por redes o en persona. Descuenta el inventario y entra en Finanzas como cualquier venta." />
      <ManualOrderForm variants={variants} />
    </>
  );
}
