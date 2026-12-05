# Manual de identidad visual — MAXLO · Oro laminado 18K
Versión vigente: 5-dic-2026 (aprobada por la dueña). Aplica a tienda, panel, correos, tarjetas, empaques y redes sociales.
Lo técnico (dónde vive cada valor) está entre paréntesis; lo demás es para cualquier persona que diseñe para MAXLO.

## 1. Logo
- Archivo oficial: `docs/marca/maxlo-logo-original.png` (versiones web: `public/brand/maxlo-logo-360.webp` / `-720.webp`, correo: `maxlo-logo-email.png`).
- **Nunca** redibujar, recolorear, deformar, poner sombras ni cambiar sus letras. Solo se escala proporcionalmente.
- Fondo recomendado: blanco o rosa claro. Espacio libre alrededor: al menos la altura de la "o" de Maxlo.

## 2. Colores
| Uso | Color | Código |
|---|---|---|
| Fondo predominante | Blanco | `#FFFFFF` |
| Color de marca | Rosa pastel | `#F9BBD5` |
| Superficies suaves | Rosa claro | `#FDE7EF` |
| Textos y botón principal | Negro | `#111111` |
| Detalles discretos (filetes, íconos, un solo marco) | Dorado | `#D99B12` |
| Texto dorado (cuando debe leerse) | Dorado oscuro | `#8A5F05` |
| Líneas finas | Rosa línea | `#F2D6E2` |
(Fuente única: `src/app/globals.css` → `:root`; para correos y Stripe: `src/lib/brand.ts`.)

Reglas: el blanco manda; el rosa identifica; el negro se lee; el dorado acompaña. Un solo marco dorado por pantalla o pieza.

## 3. Tipografía
| Rol | Fuente | Grosor | Dónde |
|---|---|---|---|
| Títulos y encabezados | **Shantell Sans** | 600 (SemiBold) | Títulos, categorías, colecciones, banners, promociones, nombres de productos, asuntos de correo |
| Texto | **Nunito** | 400 normal · 700 énfasis · 800 precios destacados | Descripciones, precios, botones, menús, formularios, textos informativos |
- Ambas son gratuitas (SIL Open Font License, Google Fonts): se pueden usar en web, impresos, empaques y redes.
- Tipo oración (no todo en mayúsculas). Etiquetas pequeñas en mayúsculas solo en Nunito con espaciado amplio.
- Referencia: la letra del logo es BFC Autumn Harvest (Blush Fonts, de pago y sin licencia web publicada) → no se usa en la tienda.
- Correos: Shantell Sans/Nunito donde el lector las carga (Apple Mail); si no, Trebuchet MS / Segoe UI / Arial.
(Carga única: `src/lib/fonts.ts`. Clase `font-display` = Shantell Sans; el resto hereda Nunito.)

### Escala (celular → computadora)
| Token | Tamaño | Uso |
|---|---|---|
| `text-hero` | 32 px → 48 px | Título principal del inicio |
| `text-h1` | 30 px | Título de página (producto, categoría, garantía) |
| `text-h2` | 26 px | Título de sección |
| `text-title` | 19 px | Subtítulos, nombres destacados |
| `text-body` | 15 px | Texto |
| `text-small` | 13 px | Notas y ayudas |
| `text-label` | 12 px | Etiquetas |
Mínimo de lectura: 13 px en celular. Nombres de productos en tarjetas: Shantell Sans 16 px.

## 4. Formas y detalles (de las tarjetas de garantía)
- Esquinas redondeadas: 16 px tarjetas, 20 px bloques destacados, píldora en botones y etiquetas, arco para la foto principal.
- Ondas rosas de esquina con línea dorada fina: hero, pie, bloque de garantía.
- Resaltado en píldora rosa en UNA frase clave por pieza.
- Divisor dorado con corazón: máximo uno por pieza.
- Fotos de joyas como protagonistas, fondo blanco o rosa claro, luz suave.

## 5. Tono
Femenino, delicado, moderno y profesional. Nunca infantil: sin emojis como íconos, sin colores extra, sin exceso de dorado.

## 6. Aplicación en otras piezas
- **Tarjetas y empaques:** logo + Shantell Sans para el título ("Garantía 1 año") + Nunito para condiciones; fondo blanco/rosa claro; dorado solo en filete o marco.
- **Redes sociales:** fondo blanco o rosa claro, título en Shantell Sans, datos en Nunito, la joya al centro; precio en Nunito 800.
