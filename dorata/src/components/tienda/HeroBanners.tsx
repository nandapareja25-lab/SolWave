"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { HomeBanner } from "@/server/types";

/**
 * Banner publicitario de portada: imagen panorámica a todo el ancho (foto de celular y de computadora por separado),
 * texto integrado sobre la imagen con velo para que se lea, botón fino. Varios banners → carrusel deslizable.
 * Si el banner es "solo imagen" (diseñado por la dueña) no se pinta nada encima: toda la imagen es el enlace.
 */
const DESK_ALIGN = { left: "md:items-start md:text-left", center: "md:items-center md:text-center", right: "md:items-end md:text-right" } as const;
const DESK_VEIL = {
  light: { left: "md:bg-gradient-to-r md:from-ink/60 md:via-ink/25 md:to-transparent", right: "md:bg-gradient-to-l md:from-ink/60 md:via-ink/25 md:to-transparent", center: "md:bg-[radial-gradient(ellipse_at_center,rgb(17_17_17/.42),rgb(17_17_17/.12)_70%)]" },
  dark: { left: "md:bg-gradient-to-r md:from-surface/85 md:via-surface/40 md:to-transparent", right: "md:bg-gradient-to-l md:from-surface/85 md:via-surface/40 md:to-transparent", center: "md:bg-surface/45 md:bg-none" },
} as const;
const MOB_VEIL = {
  light: { top: "bg-gradient-to-b from-ink/55 via-ink/20 via-40% to-transparent to-65%", bottom: "bg-gradient-to-t from-ink/55 via-ink/20 via-40% to-transparent to-65%" },
  dark: { top: "bg-gradient-to-b from-surface/90 via-surface/45 via-40% to-transparent to-65%", bottom: "bg-gradient-to-t from-surface/90 via-surface/45 via-40% to-transparent to-65%" },
} as const;

export function HeroBanners({ banners, labels }: { banners: HomeBanner[]; labels: { prev: string; next: string; slide: string } }) {
  const rail = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const many = banners.length > 1;

  const go = (i: number) => {
    const el = rail.current; if (!el) return;
    const n = (i + banners.length) % banners.length;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: n * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };
  useEffect(() => {
    const el = rail.current; if (!el) return;
    const on = () => setActive(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!many || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => { if (!document.hidden) go(active + 1); }, 6500);
    return () => clearInterval(id);
  });

  return (
    <section aria-roledescription="carrusel" aria-label={labels.slide} className="relative"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onKeyDown={(e) => { if (!many) return; if (e.key === "ArrowRight") { e.preventDefault(); go(active + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(active - 1); } }}>
      <ul ref={rail} className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {banners.map((b, i) => {
          const text = b.showText && (b.title || b.subtitle || b.ctaLabel);
          const light = b.textTone === "light";
          return (
            <li key={b.id} aria-roledescription="diapositiva" aria-label={`${i + 1} / ${banners.length}`} aria-hidden={many && i !== active ? true : undefined}
              className="relative w-full shrink-0 snap-start">
              <Link href={b.href} className="group relative block overflow-hidden" tabIndex={many && i !== active ? -1 : 0}
                aria-label={text ? undefined : b.title || labels.slide}>
                <picture>
                  <source media="(min-width: 768px)" srcSet={b.imageDesktop} />
                  {/* eslint-disable-next-line @next/next/no-img-element -- imágenes ya optimizadas al subir */}
                  <img src={b.imageMobile} alt={text ? "" : b.title || labels.slide} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async"
                    className="aspect-[4/5] max-h-[72svh] w-full object-cover transition-transform duration-[1200ms] [transition-timing-function:cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.015] motion-reduce:transition-none md:aspect-[8/3] md:max-h-[580px]" />
                </picture>
                {text && (
                  <div className={`absolute inset-0 flex flex-col px-6 md:justify-center md:px-0 ${b.textPositionMobile === "top" ? "justify-start pt-8" : "justify-end pb-11"} ${MOB_VEIL[b.textTone][b.textPositionMobile]} ${DESK_VEIL[b.textTone][b.textPosition]}`}>
                    <div className={`mx-auto flex w-full max-w-7xl flex-col items-center text-center md:px-12 ${DESK_ALIGN[b.textPosition]} ${light ? "text-surface" : "text-ink"}`}>
                      <div key={i === active ? "on" : "off"} className={`hero-copy flex max-w-[30rem] flex-col items-center ${DESK_ALIGN[b.textPosition]}`}>
                        {b.title && (
                          <h2 className={`font-hero text-[32px] font-semibold leading-[1.02] tracking-[-.01em] [text-wrap:balance] md:text-[60px] ${light ? "[text-shadow:0_1px_18px_rgba(17,17,17,.35)]" : ""}`}>{b.title}</h2>
                        )}
                        {b.subtitle && <p className={`mt-2 max-w-[28rem] text-[15px] font-medium leading-[1.45] [text-wrap:balance] md:mt-3 md:text-[18px] ${light ? "text-surface [text-shadow:0_1px_12px_rgba(17,17,17,.45)]" : "text-ink-2"}`}>{b.subtitle}</p>}
                        {b.ctaLabel && <span aria-hidden="true" className="mt-4 block h-[5px] w-[72px] border-y border-gold md:mt-5" />}
                        {b.ctaLabel && (
                          <span className={`mt-4 inline-flex h-11 md:mt-5 items-center rounded-full border px-7 text-[12px] font-semibold uppercase tracking-[.18em] backdrop-blur-[2px] transition-colors duration-200 ${light
                            ? "border-surface/80 bg-surface/10 text-surface group-hover:bg-surface group-hover:text-ink group-active:bg-surface/40"
                            : "border-ink/80 bg-surface/30 text-ink group-hover:bg-ink group-hover:text-on-ink group-active:bg-ink/20"}`}>
                            {b.ctaLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {many && (
        <>
          <button type="button" onClick={() => go(active - 1)} aria-label={labels.prev}
            className="press absolute left-4 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-surface/60 bg-surface/20 text-surface backdrop-blur-sm transition-colors hover:bg-surface hover:text-ink md:grid">
            <ChevronLeft aria-hidden="true" size={20} strokeWidth={1.5} />
          </button>
          <button type="button" onClick={() => go(active + 1)} aria-label={labels.next}
            className="press absolute right-4 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-surface/60 bg-surface/20 text-surface backdrop-blur-sm transition-colors hover:bg-surface hover:text-ink md:grid">
            <ChevronRight aria-hidden="true" size={20} strokeWidth={1.5} />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-full bg-ink/25 px-1 backdrop-blur-[2px] md:bottom-5 md:left-12 md:translate-x-0">
            {banners.map((b, i) => (
              <button key={b.id} type="button" onClick={() => go(i)} aria-label={`${i + 1} / ${banners.length}`} aria-current={i === active}
                className="grid h-7 w-7 place-items-center">
                <span className={`block h-[3px] rounded-full shadow-[0_0_4px_rgba(17,17,17,.3)] transition-all duration-300 ${i === active ? "w-6 bg-surface" : "w-3 bg-surface/60"}`} />
              </button>
            ))}
            <span className="tabular pl-1 pr-2 text-[12px] font-semibold text-surface" aria-hidden="true">{active + 1} / {banners.length}</span>
          </div>
        </>
      )}
    </section>
  );
}
