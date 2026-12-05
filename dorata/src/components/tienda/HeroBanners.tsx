"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { HomeBanner } from "@/server/types";

/** Banners de portada a todo el ancho: foto de celular y de computadora por separado (<picture>), deslizables. */
export function HeroBanners({ banners, labels }: { banners: HomeBanner[]; labels: { prev: string; next: string; slide: string } }) {
  const rail = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const many = banners.length > 1;

  const go = (i: number) => { const el = rail.current; if (!el) return; const n = (i + banners.length) % banners.length; el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); };
  useEffect(() => {
    const el = rail.current; if (!el) return;
    const on = () => setActive(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!many || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => { if (!document.hidden) go(active + 1); }, 6500);
    return () => clearInterval(id);
  });

  return (
    <section aria-roledescription="carousel" aria-label={labels.slide} className="relative">
      <ul ref={rail} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {banners.map((b, i) => (
          <li key={b.id} aria-roledescription="slide" aria-label={`${i + 1} / ${banners.length}`} className="relative w-full shrink-0 snap-start">
            <Link href={b.href} className="block">
              <picture>
                <source media="(min-width: 768px)" srcSet={b.imageDesktop} />
                {/* eslint-disable-next-line @next/next/no-img-element -- fotos ya optimizadas al subir */}
                <img src={b.imageMobile} alt={b.title} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async"
                  className="aspect-[4/5] w-full object-cover sm:aspect-[16/10] md:aspect-[1440/560]" />
              </picture>
              {(b.title || b.ctaLabel) && (
                <div className={`absolute inset-x-0 bottom-0 p-5 pb-9 md:inset-y-0 md:right-auto md:flex md:max-w-[560px] md:flex-col md:justify-center md:p-16 ${b.textTone === "light" ? "text-surface" : "text-ink"}`}>
                  {b.title && <h2 className="font-display text-[30px] leading-[1.1] [text-wrap:balance] md:text-[48px]">{b.title}</h2>}
                  {b.subtitle && <p className="mt-2 max-w-sm text-[15px] leading-[1.45] md:text-[17px]">{b.subtitle}</p>}
                  {b.ctaLabel && <span className={`mt-4 inline-flex h-11 w-fit items-center rounded-full px-6 text-[14px] font-bold ${b.textTone === "light" ? "bg-surface text-ink" : "bg-ink text-on-ink"}`}>{b.ctaLabel}</span>}
                </div>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {many && (
        <>
          <button type="button" onClick={() => go(active - 1)} aria-label={labels.prev} className="press absolute left-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-surface/85 md:grid"><ChevronLeft aria-hidden="true" size={20} /></button>
          <button type="button" onClick={() => go(active + 1)} aria-label={labels.next} className="press absolute right-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-surface/85 md:grid"><ChevronRight aria-hidden="true" size={20} /></button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {banners.map((b, i) => (
              <button key={b.id} type="button" onClick={() => go(i)} aria-label={`${i + 1} / ${banners.length}`} aria-current={i === active}
                className="grid size-6 place-items-center"><span className={`block h-1.5 rounded-full transition-all ${i === active ? "w-5 bg-surface" : "w-1.5 bg-surface/60"}`} /></button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
