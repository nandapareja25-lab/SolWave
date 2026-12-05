"use client";

import { useRef, useState } from "react";
import { ProductImage } from "@/components/tienda/ProductImage";
import { useVariant } from "./VariantContext";
import type { ImageRef } from "@/server/types";

export function ProductGallery({ images, label }: { images: ImageRef[]; label: string }) {
  const { selected } = useVariant();
  const tint = selected.swatch ?? undefined;
  const rail = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const onScroll = () => {
    const el = rail.current;
    if (el && el.clientWidth) setCurrent(Math.round(el.scrollLeft / el.clientWidth));
  };
  const goTo = (i: number) => rail.current?.scrollTo({ left: i * rail.current.clientWidth, behavior: "smooth" });
  return (
    <div>
      <ul ref={rail} onScroll={onScroll} className="rail !gap-0 !px-0 md:!grid md:!gap-2" aria-label={label}>
        {images.map((img, i) => (
          <li key={`${selected.id}-${i}`} className="fade-in w-full md:w-auto">
            <ProductImage image={{ ...img, tint: tint ?? img.tint, alt: selected.title && images.length ? `${img.alt} · ${selected.title}` : img.alt }} priority={i === 0} className="aspect-square md:rounded-[16px]" />
          </li>
        ))}
      </ul>
      {/* Puntos tocables (móvil): dicen cuántas fotos hay y en cuál vas; deslizar también funciona. */}
      {images.length > 1 && (
        <div className="flex justify-center pt-1 md:hidden">
          {images.map((_, i) => (
            <button key={i} type="button" onClick={() => goTo(i)} aria-label={`Foto ${i + 1} de ${images.length}`} aria-current={i === current}
              className="grid size-11 place-items-center">
              <span className={`block h-2 rounded-full transition-[width,background-color] duration-[240ms] [transition-timing-function:cubic-bezier(.16,1,.3,1)] ${i === current ? "w-5 bg-ink" : "w-2 bg-ink/25"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
