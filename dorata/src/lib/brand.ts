/**
 * Colores oficiales de Maxlo (tarjetas de garantía y certificado, aprobados 5-dic-2026).
 * Fuente única para lo que NO puede leer las variables CSS: correos, Stripe (Dashboard › Branding), imágenes OG.
 * La web usa los mismos valores como tokens en src/app/globals.css.
 */
export const BRAND = {
  white: "#FFFFFF",
  pink: "#F9BBD5",
  pinkSoft: "#FDE7EF",
  gold: "#D99B12",
  black: "#111111",
  /** Derivados legibles (contraste ≥ 4.5:1 sobre blanco). */
  ink2: "#3D383B",
  ink3: "#5A5458",
  goldText: "#8A5F05",
  line: "#F2D6E2",
} as const;

/**
 * Tipografía oficial para correos. Apple Mail/iOS cargan Shantell Sans y Nunito; Gmail y Outlook no cargan fuentes web
 * y usan las alternativas compatibles de la lista (Trebuchet MS / Segoe UI / Arial), que conservan el estilo redondeado.
 */
export const EMAIL_FONTS = {
  link: "https://fonts.googleapis.com/css2?family=Nunito:wght@400;700&family=Shantell+Sans:wght@600&display=swap",
  display: "'Shantell Sans','Trebuchet MS',Verdana,Arial,sans-serif",
  text: "Nunito,'Segoe UI',Helvetica,Arial,sans-serif",
} as const;
