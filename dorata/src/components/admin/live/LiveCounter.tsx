"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CountUp } from "@/components/admin/CountUp";
import { LiveDot } from "./LiveView";
import { useLiveSnapshot } from "./useLiveSnapshot";

/** Contador «en línea ahora» para el inicio del panel (se actualiza solo). */
export function LiveCounter() {
  const { data, error } = useLiveSnapshot();
  if (error === "forbidden") return null;
  return (
    <Link href="/admin/en-vivo" className="press rise mb-4 flex items-center gap-4 rounded-[16px] border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(89_74_54/.06),0_6px_16px_-10px_rgb(89_74_54/.14)] hover:border-gold md:p-5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2"><LiveDot on={(data?.online ?? 0) > 0} />En línea ahora</p>
        {data ? (
          <>
            <p className="mt-1 font-display text-[40px] leading-none tabular text-ink"><CountUp value={data.online} format="int" /></p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px] text-ink-3">
              <div><dt>Navegando</dt><dd className="text-[18px] font-semibold tabular text-ink">{data.browsing}</dd></div>
              <div><dt>Con carrito</dt><dd className="text-[18px] font-semibold tabular text-ink">{data.active_carts}</dd></div>
              <div><dt>En el pago</dt><dd className="text-[18px] font-semibold tabular text-ink">{data.checking_out}</dd></div>
            </dl>
          </>
        ) : error ? <p className="mt-1 text-[14px] text-ink-2">No pudimos cargar el conteo en vivo.</p> : <div className="skeleton mt-2 h-10 w-24 rounded-[8px]" />}
      </div>
      <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-gold-deep">Ver en vivo<ChevronRight aria-hidden="true" size={16} /></span>
    </Link>
  );
}
