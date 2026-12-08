/**
 * Logo OFICIAL de Maxlo (entregado por la dueña el 5-dic-2026): letras negras, corona y estrella doradas, sin círculo.
 * Archivo original intacto en docs/marca/maxlo-logo-original.png (solo se quitó el margen transparente; nunca se
 * redibuja ni se recolorea). Va sobre fondos claros (blanco / rosa claro). Siempre completo, sin recortes.
 * Si la dueña sube otro archivo en Configuración, `logoUrl` lo reemplaza sin tocar código.
 */
type Props = { logoUrl?: string | null; tone?: "dark" | "light"; size?: "sm" | "md" | "lg" | "header"; className?: string };

const ALT = "Maxlo · Oro laminado 18K";
const VARIANTS = {
  // proporción del archivo oficial: 1551 × 748 (2,07 : 1)
  sm: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 100, h: 48 },
  md: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 166, h: 80 },
  lg: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 228, h: 110 },
  // encabezado: 50 px de alto en el celular, 72 px en computadora (más grande, pedido de la dueña)
  header: { src: "/brand/maxlo-logo-360.webp", src2x: "/brand/maxlo-logo-720.webp", w: 150, h: 72 },
} as const;
/** Única fuente del logo en todo el sitio: no hay otras versiones activas (los correos usan su PNG del mismo archivo oficial). */
export const LOGO_SRC = VARIANTS.md.src2x;

export function Logo({ logoUrl, size = "md", className }: Props) {
  const v = VARIANTS[size];
  // eslint-disable-next-line @next/next/no-img-element -- archivos de marca ya optimizados (WebP con transparencia)
  if (logoUrl) return <img src={logoUrl} alt={ALT} width={v.w} height={v.h} className={`object-contain ${className ?? ""}`} />;
  if (size === "header") return (
    // Por ancho real: en el celular (≈104 px) basta el de 360 aun en pantallas 3x; así no se descarga el de 720 (91 KB).
    // eslint-disable-next-line @next/next/no-img-element -- archivos de marca ya optimizados (WebP con transparencia)
    <img src={v.src} srcSet="/brand/maxlo-logo-360.webp 360w, /brand/maxlo-logo-480.webp 480w, /brand/maxlo-logo-720.webp 720w" sizes="(min-width: 768px) 150px, 104px"
      alt={ALT} width={v.w} height={v.h} decoding="async" fetchPriority="high"
      className={`h-[50px] w-auto object-contain md:h-[72px] ${className ?? ""}`} />
  );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- archivos de marca ya optimizados (WebP con transparencia)
    <img src={v.src} srcSet={`${v.src} 1x, ${v.src2x} 2x`} alt={ALT} width={v.w} height={v.h} decoding="async"
      className={`object-contain ${className ?? ""}`} style={{ width: v.w, height: v.h }} />
  );
}
