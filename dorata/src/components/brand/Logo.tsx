/**
 * Logo de Maxlo (versión entregada por la dueña el 4-dic-2026: corona, MAXLO, estrella y ORO LAMINADO 18K),
 * con fondo transparente para usarse sobre negro o marfil. Siempre completo, sin recortes.
 * Si la dueña sube otro archivo en Configuración, `logoUrl` lo reemplaza sin tocar código.
 */
type Props = { logoUrl?: string | null; tone?: "dark" | "light"; size?: "sm" | "md" | "lg"; className?: string };

const ALT = "Maxlo · Oro laminado 18K";
const VARIANTS = {
  sm: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 85, h: 52 },
  md: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 150, h: 92 },
  lg: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 210, h: 129 },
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
