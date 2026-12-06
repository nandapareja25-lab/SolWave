# FICHA DE DIRECCIÓN DE ARTE — Maxlo

## ⚑ IDENTIDAD ROSA "B+C" — APROBADA POR LA DUEÑA (5-dic-2026) — MANDA SOBRE TODO LO DE ABAJO (reemplaza B2)
- Origen: las tarjetas reales de la dueña (Certificado de Autenticidad y Garantía · Garantía Joyas 1 año · Garantía Balinería 4 años) + el logo oficial nuevo. Vista previa aprobada: artifact «direcciones-rosa» · capturas `docs/capturas/rosa-preview/`.
- Mezcla aprobada: elegancia de B (serif de alto contraste, mucho blanco, foto protagonista) + detalles rosados de C (ondas, píldora rosa, corazón).
- **Paleta fijada por la dueña (colores reales de las tarjetas):** blanco `#FFFFFF` (fondo predominante) · rosa pastel `#F9BBD5` (color de marca) · rosa claro `#FDE7EF` (superficies suaves) · dorado `#D99B12` (SOLO detalles discretos) · negro `#111111` (texto).
- Derivados: línea `#F2D6E2` · rosa medio `#FBD6E5` / `#F2C6D8` · texto 2.º `#3D383B` · 3.º `#5A5458` · dorado legible como texto `#8A5F05` · error `#B3261E`.
- Tipografía OFICIAL (aprobada 5-dic-2026, reemplaza Bodoni Moda + Manrope): **Shantell Sans** (títulos, encabezados, categorías, colecciones, banners, promociones, nombres de productos; grosor 600, tipo oración) + **Nunito** (descripciones, precios, botones, menús, formularios, textos informativos). Igual en tienda, panel, correos y en español/inglés. Gratuitas (OFL). Carga única: `src/lib/fonts.ts`; escala en `globals.css` (`text-hero/h1/h2/title/body/small/label`). Referencia del logo: BFC Autumn Harvest (Blush Fonts) — de pago, no se usa en web. Manual: `docs/marca/MANUAL-IDENTIDAD.md`.
- EXCEPCIÓN (pedido de la dueña 5-dic, noche): los TÍTULOS DE LOS BANNERS DE PORTADA usan **Cormorant Garamond** 600 (`font-hero`, 32 px celular / 60 px computadora) — «más elegante y menos infantil». Solo ahí; el resto sigue en Shantell Sans. Texto sobre la foto con velo degradado, botón fino de contorno en mayúsculas espaciadas.
- Botón principal (actualizado 5-dic, sesión 10, aprobado y publicado): rosa `#F9BBD5` con texto negro (`.btn-primary`); secundario blanco con contorno (`.btn-secondary`). Sin degradados dorados.
- Radios: 16px tarjetas · 20px bloques destacados · **8px en botones y miniaturas** (5-dic, sesión 10) · píldora en chips · **arco** (999px arriba, 20px abajo) para fotos destacadas; el banner de portada va a todo el ancho con esquinas rectas (5-dic).
- Dispositivos de las tarjetas (con medida, no en todas partes):
  - Ondas rosas de esquina con línea dorada fina (`.ondas`, `.ondas-sm`): hero, pie y bloque de garantía.
  - Resaltado en píldora rosa (`.marca`) en 1 frase clave por vista.
  - Divisor dorado con corazón (`HeartRule`, `.hr-corazon`): máximo 1 por vista.
  - Separadores de lista con línea rosa fina.
  - **Marco dorado fino redondeado SOLO en el bloque de garantía** — "No coloques marcos dorados alrededor de todas las secciones".
- Logo: archivo oficial nuevo (letras negras, corona y estrella doradas, sin círculo), recortado y redimensionado SIN redibujar ni recolorear: `public/brand/maxlo-logo-360.webp` / `-720.webp`; original en `docs/marca/maxlo-logo-original.png`. El logo dorado anterior se eliminó.
- Panel privado: misma paleta, limpio y funcional, sin ondas ni corazones (`<html class="panel">` → superficies `#FBF4F7`).
- Correos y Stripe Checkout: mismos colores (blanco, acento rosa). Botón de los correos = el principal aprobado (rosa `#F9BBD5`, texto negro, 8px), igual que en la tienda (6-dic).
- Idiomas: la identidad no depende del idioma; aplica a español y a inglés cuando se active.

## (Histórico, reemplazado el 5-dic-2026 por la identidad rosa B+C) ESTILO B2 "NOCHE DORADA, ESTUCHE"
- Motivo: "se ve pálido, no se ve de lujo, no me gusta el marrón, no se ven bien los tonos de los textos". Eligió B con menos negro → **B2**.
- Comparativas: `direcciones-abc-v2.html`, `direcciones-b-ajuste.html` · capturas `docs/capturas/estilos-v2/` · aplicado: `docs/capturas/estilo-b2/`.
- **Negro SOLO en 2 lugares**: barra del logo (header) y el recuadro "estuche" del inicio / Próximamente (`.estuche`, `#141210`, radio 6px, rodeado de blanco). Todo lo demás blanco.
- Base blanca `#FFFFFF` · superficie suave `#F5F3EE` (tarjetas garantía, sets, menú, pie) · `#ECE8DF` · líneas `#E6E1D6` / `#DDD7CA`.
- Texto casi negro, **cero marrón**: `#141210` / `#3A3732` / `#55524C`. Sobre el estuche: `#F3EEE3` / `#D9D4C8`.
- Dorado: decorativo `#C99A24` · texto dorado sobre blanco `#8A6414` · texto dorado sobre negro `#E3BD5B` (`.estuche` lo cambia solo) · CTA del estuche = botón dorado degradado `#C99A24→#E9C46A` con texto negro (`.btn-gold`).
- Tipografía tienda: **Jost** (una sola familia; títulos grandes en MAYÚSCULAS con tracking .04em, peso 500). El panel privado sigue con Bodoni Moda + Manrope.
- Botones secundarios: negro `#141210` con texto `#F3EEE3`. Logo sin modificar (brilla sobre el negro de la barra).

## (Histórico, reemplazado el 5-dic-2026 por B2) Identidad luminosa del 4-dic-2026
- "No quiero que predomine el negro." Tienda premium, **luminosa, moderna y delicada**, acorde con el logo y los empaques.
- Colores fijados por la dueña: **dorado `#C99A24`** · **marfil `#FFFBF2`** · **texto marrón oscuro `#594A36`**.
- Se eliminan las bandas oscuras: las antiguas superficies "terciopelo" pasan a **champán `#F8EFDC`** (elevado `#F3E7CC`, línea `#E3D2AE`).
- Texto: `#594A36` / `#6E5D45` / `#7A6850` (todos ≥4.5:1 sobre marfil). Botón principal: fondo `#594A36` + texto marfil (8.3:1). Nunca negro.
- Dorado `#C99A24` solo decorativo (filetes, barras, íconos grandes, logo): 2.5:1 no sirve para texto. Texto dorado = `#7E5D0E` (≥4.9:1).
- Logo: el entregado por la dueña, sin modificar.

## Referencia del usuario (CONTRATO)
- LOGO OFICIAL (3-dic-2026): corona dorada sobre "Maxlo" en serif dorado metálico, "ORO LAMINADO 18K" entre filetes, círculo con estrella. Va sobre negro o marfil; nunca recolorear ni deformar.
- Referencia: brief verbal de marca (no imagen). Marfil/crema + blanco + dorado; negro secundario;
  serif elegante; corona dorada sobre Maxlo; "ORO LAMINADO 18K". Sin "Joyería", sin corazones,
  sin degradados exagerados, nada recargado. Femenina, premium, limpia, confiable.
- Elección A/B/C (25-nov-2026): **mezcla A+B** → hero de B (oscuro, dorado, producto protagonista),
  después marfil/crema, categorías circulares de A, alternar secciones oscuras y claras, filetes dorados finos.
- (Histórico, reemplazado el 4-dic-2026) hero oscuro y bandas alternas oscuras → ahora todo claro y luminoso.

## Identidad derivada
- Líderes de joyería premium como referencia: Mejuri (marfil + foto protagonista + sans limpia),
  Cartier/Tiffany (serif de alto contraste, oro sobre negro, mucho aire), Ana Luisa (stories circulares, móvil).
- Par tipográfico (patrón probado "didone display + sans geométrica"): **Bodoni Moda** (display/logo) +
  **Manrope** (texto, precios, botones). Nunca serif+serif. Vetados: Playfair/DM Sans (Solwave).
- Arquetipo: Amante + Gobernante (deseo y prestigio accesible). Mundo del sujeto: joyero, terciopelo, vitrina, certificado.

## Personalidad compilada
- 3 adjetivos: **elegante, cálida, segura**.
- Motion: easing `cubic-bezier(.16,1,.3,1)` · base 240ms · tap 120ms · stagger 60ms · sin rebotes ·
  celebración nivel 1 (sutil: brillo dorado al agregar al carrito). Exclamaciones: 0.

## Brand kit final (tokens en `src/app/globals.css`) — actualizado 4-dic-2026 (identidad luminosa)
- Fondo marfil `#FFFBF2` · elevado `#FFFFFF` · hundido/destacado champán `#F8EFDC` (`--velvet`) · `#F3E7CC` · línea `#EADDC2` / `#E3D2AE`
- Texto: `#594A36` / `#6E5D45` / `#7A6850` · texto sobre botón oscuro: marfil `#FFFBF2`
- Dorado: decorativo `#C99A24` (filetes, barras, íconos grandes, logo) · texto dorado `#7E5D0E` · suave `#F3E2B3`
- Ya NO existe superficie oscura: los nombres `velvet`/`on-dark` se conservan en código pero son champán y marrón.
- Acento SOLO en: CTA del hero, precios destacados de oferta, íconos de garantía, filetes finos.
- Semánticos: éxito `#3F6B4A` · error `#A3392F` · aviso `#9A6A12`
- Escala: hero 36 (móvil) / 56 (escritorio) [panel: cifra héroe de datos 48 / 56] · h1 32 · h2 de sección 28 · title 20 · body 15 · secundario 13-14 · label 12 (mayúsculas, tracking .14em)
- Radio: SOLO dos familias → 4px en todo contenedor (cards, imágenes, avisos, badges) · píldora (999px) en botones, chips, inputs de la tienda y círculos.
  Panel privado (formularios largos): campos de texto, desplegables y opciones de selección en caja = 4px; botones y chips siguen en píldora.
  Gráficos del panel: barras de datos con extremo de 4px (verticales) o 2px (rieles horizontales de 8px de alto), nunca píldora.
- Profundidad: bordes finos + elevación blanca sobre marfil; sombras solo en flotantes (drawer, FAB, cookies).
- Dispositivo ownable: **filete dorado doble** (marco de certificado) + anillo dorado en categorías.
- Imágenes: estudio cálido (marfil/champán). Sin fondos negros.

## Trazabilidad
- Comparativa: `dorata/direcciones-abc.html` · capturas `docs/capturas/direcciones-abc-*.png`
- Modo derivado por: decisión de la dueña (hero oscuro de B) + mundo del sujeto (joyero).
- Idioma UI: español (en: preparado) · Fecha: 2026-11-25 · Aprobada por la dueña: SÍ (mezcla A+B).
