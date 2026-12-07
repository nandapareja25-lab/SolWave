import { Cormorant_Garamond, Nunito, Shantell_Sans } from "next/font/google";

/**
 * Tipografía oficial MAXLO (aprobada por la dueña el 5-dic-2026). ÚNICO lugar donde se cargan las fuentes.
 * - Shantell Sans → títulos, encabezados, categorías, colecciones, banners, promociones y nombres de productos (clase `font-display`).
 * - Nunito        → descripciones, precios, botones, menús, formularios y textos informativos (fuente base del sitio).
 * - Cormorant Garamond → SOLO títulos de los banners de portada (pedido de la dueña 5-dic: más elegante, menos infantil; clase `font-hero`).
 * Solo Nunito (texto base) se precarga; las otras dos llegan enseguida sin frenar la primera pintura (velocidad en celular).
 * Todas gratuitas (SIL Open Font License). Tamaños y grosores: tokens en src/app/globals.css (@theme). Correos: src/lib/brand.ts.
 */
export const fontDisplay = Shantell_Sans({ subsets: ["latin"], variable: "--font-shantell", display: "swap", preload: false });
export const fontSans = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });
export const fontHero = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-cormorant", display: "swap", preload: false });
export const fontVariables = `${fontDisplay.variable} ${fontSans.variable} ${fontHero.variable}`;
