/**
 * Logo oficial de Maxlo (entregado por la dueña, 3-dic-2026), con fondo transparente para usarse
 * sobre negro o marfil. sm = versión compacta (encabezado); md/lg = emblema completo.
 * Si la dueña sube otro archivo en Configuración, `logoUrl` lo reemplaza sin tocar código.
 */
type Props = { logoUrl?: string | null; tone?: "dark" | "light"; size?: "sm" | "md" | "lg"; className?: string };

const ALT = "Maxlo · Oro laminado 18K";
const VARIANTS = {
  sm: { src: "/brand/maxlo-horizontal-360.webp", src2x: "/brand/maxlo-horizontal-720.webp", w: 85, h: 50 },
  md: { src: "/brand/maxlo-emblema-320.webp", src2x: "/brand/maxlo-emblema-640.webp", w: 140, h: 115 },
  lg: { src: "/brand/maxlo-emblema-320.webp", src2x: "/brand/maxlo-emblema-640.webp", w: 200, h: 164 },
} as const;

export function Logo({ logoUrl, size = "md", className }: Props) {
  const v = VARIANTS[size];
  // eslint-disable-next-line @next/next/no-img-element -- archivos de marca ya optimizados (WebP con transparencia)
  if (logoUrl) return <img src={logoUrl} alt={ALT} width={v.w} height={v.h} className={`object-contain ${className ?? ""}`} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- archivos de marca ya optimizados (WebP con transparencia)
    <img src={v.src} srcSet={`${v.src} 1x, ${v.src2x} 2x`} alt={ALT} width={v.w} height={v.h} decoding="async"
      className={`object-contain ${className ?? ""}`} style={{ width: v.w, height: v.h }} />
  );
}
