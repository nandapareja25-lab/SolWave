# FICHA DE DIRECCIÓN DE ARTE — Maxlo

## ⚑ CAMBIO DE IDENTIDAD DECIDIDO POR LA DUEÑA (4-dic-2026) — MANDA SOBRE TODO LO DE ABAJO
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
