import type { ImageRef } from "@/server/types";

type Props = { image: ImageRef; surface?: "studio" | "velvet" | "estuche"; className?: string; sizes?: string; priority?: boolean };

/** Foto real (variantes WebP del Storage). Sin foto: fondo rosa claro liso con el nombre de la marca — nunca ilustraciones. */
export function ProductImage({ image, className = "", priority, sizes = "(min-width: 1024px) 25vw, 50vw" }: Props) {
  return (
    <div className={`relative overflow-hidden bg-pink-soft ${className}`} role="img" aria-label={image.alt}>
      {image.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- variantes ya optimizadas al subir
        <img src={image.url} srcSet={image.srcSet ?? undefined} sizes={image.srcSet ? sizes : undefined} alt="" className="absolute inset-0 h-full w-full object-cover" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />
      ) : (
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center font-display text-[15px] text-ink-3">MAXLO</span>
      )}
    </div>
  );
}
