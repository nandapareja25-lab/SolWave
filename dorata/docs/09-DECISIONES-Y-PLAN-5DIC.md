# MAXLO · Decisiones de la dueña y plan consolidado (5-dic-2026 · plan APROBADO con ajustes)

> Fuente única de las decisiones comerciales y legales de MAXLO. **Cosa juzgada:** no se vuelven a preguntar.
> Si una ley obliga a cambiar algo aprobado, se avisa ANTES de tocarlo (sección 3).

## 1. Decisiones aprobadas

### Empresa
- Razón social **MAFER STUDIO LLC** · marca **MAXLO Jewelry** (única marca activa) · Single-Member LLC · New Jersey · constituida 4-dic-2026.
- EIN, Business Registration Certificate y Sales Tax Certificate of Authority: **obtenidos** (los números NO se guardan en el repositorio).
- NAICS 458310 · USD · año fiscal ene–dic · https://maxlojewelry.com · inicio de ventas previsto **29-dic-2026**.
- Dirección comercial = **dirección registrada de MAFER STUDIO LLC** (sin contratar otra). Se usa en políticas, recibos y pie de correos comerciales (CAN-SPAM). La dueña la escribe en Panel › Configuración (no en el chat).
- Pendiente: registro de MAXLO como nombre alternativo (DBA).

### Envíos
USPS Ground Advantage · solo EE. UU. · desde New Jersey · preparación 1–3 días hábiles + transporte estimado 2–5 días hábiles (no garantizado) · costo calculado en el checkout · **gratis desde US$100** (subtotal después de descuentos y antes de impuestos) · guía por correo · estado en «Mi pedido» · contacto pedidos@.

### Cambios y devoluciones · reembolsos
14 días calendario desde la recepción · sin uso, perfecto estado, empaque original, accesorios, certificado y comprobante · cambio de opinión: la clienta paga el envío de devolución · error o defecto: MAXLO paga · sin cambios/devoluciones voluntarias de aretes, topitos ni piezas personalizadas (no limita derechos legales) · cambios sujetos a inventario (diferencia de precio se cobra o devuelve) · reembolso aprobado procesado en **5 días hábiles** al método original (acreditación bancaria adicional) · envío original no reembolsable en devoluciones voluntarias salvo obligación legal · no enviar sin instrucciones · contacto hola@.

### Garantía limitada (Limited Warranty) — base D'Lujo + certificados
- Balinería oro laminado 18K: **4 años** por pérdida o cambio de color.
- Joyería oro laminado 18K: **1 año** por pérdida o cambio de color.
- Roturas por defecto de fabricación: **3 meses**.
- **Hilo de pulseras: 30 días** por defecto de fabricación. **Neopreno: 30 días** por defecto de fabricación. Los 4 años de los balines son independientes del hilo/neopreno.
- Color cubierto aun con agua, piscina, mar, sudor, cremas y lociones de uso habitual.
- No cubre: golpes/accidentes, mal uso, tirones/fuerza excesiva, pérdida de piezas, modificaciones o intervenciones de terceros, piezas incompletas que impidan evaluar, daños fuera de la cobertura.
- Requisitos: comprobante, identificación de la pieza, fotos y descripción.
- Respuesta inicial en **2 días hábiles**; resolución en **15 días hábiles** desde la recepción física.
- MAXLO paga ambos envíos si procede · reemplazo por la misma referencia o, sin disponibilidad, pieza de valor equivalente · sin reembolso como solución habitual salvo obligación legal · desde la fecha de compra · contacto garantias@.

### Certificados
**Solo físicos**, dentro del empaque, con los diseños ya trabajados. Sin certificado digital ni verificación pública por QR (aplazado). Se conserva el registro administrativo de piezas vendidas y garantías.

### Correos
hola@, pedidos@, garantias@, admin@ → reenvío a un correo de la dueña (lo da al configurar). Tres funciones distintas:
1. **Recibir**: Cloudflare Email Routing (gratis; solo reenvía, no envía).
2. **Responder a mano como hola@**: Email Routing NO lo hace. **Decisión: opción gratuita** = «Enviar como» de Gmail usando el SMTP de Resend (cuenta gratuita, dominio verificado). Buzones pagados: NO sin autorización.
3. **Notificaciones automáticas**: Resend con dominio verificado (SPF, DKIM, DMARC).

### Analítica y cookies
Google Analytics **sí** (solo con consentimiento; aceptar/rechazar/personalizar/cambiar). Meta Pixel y TikTok Pixel: más adelante.

### Pagos (cuenta Stripe nueva de MAFER STUDIO LLC)
Métodos: tarjetas, Apple Pay, Google Pay, Amazon Pay, Cash App Pay, Link, Klarna, Affirm, Afterpay, Zip (dinámicos según monto/lugar/dispositivo). **Stripe Tax Basic** (0,5 % por transacción con impuesto calculado; NJ registrado; 6,625 %; código Bienes tangibles generales; recaudación desde 29-dic). **Radar Standard** (sin Plus/Pro). Liquidación USD semanal los lunes, saldo mínimo US$100, descriptor «MAXLO STRIPE». Banco Bluevine en aprobación (no vincular cuentas personales).

### Promoción Instagram (tarjeta física en la caja)
- 10 % en la próxima compra si la clienta sigue a **@maxlojewelry**, publica foto/video luciendo su joya y etiqueta la cuenta. No escribe a la tienda.
- La dueña revisa a mano, crea el cupón y lo envía por mensaje directo. Sin automatizar Instagram ni servicios externos.
- Panel › Descuentos (sistema de cupones EXISTENTE, sin módulo nuevo): códigos individuales 10 %, un solo uso, clienta asociada si existe, usuario de Instagram, vencimiento opcional, no acumulable, activar/desactivar, fechas de creación/entrega/uso, ventas generadas, total descontado y rentabilidad de la campaña.
- No exige opiniones positivas. Condiciones con **divulgación del incentivo** (Guías de Respaldo de la FTC: la publicación debe indicar que recibió un descuento, p. ej. «#ad» o «recibí un descuento de MAXLO»).

### Infraestructura
Supabase plan actual · Cloudflare (publicación automática desde GitHub). **NO contratar sin autorización:** Supabase Pro, buzones pagados, Shippo, EasyPost ni otros servicios.

### Lanzamiento
Coming Soon y compras reales desactivadas. El **29-dic es fecha prevista, no obligatoria**: no se abre con funciones pendientes.

### Pagos — decisión
Se CONSERVA Stripe Checkout Sessions (sin reconstruir el checkout), con los métodos habilitados, Stripe Tax Basic, Radar Standard y transferencias semanales.

### Aplazado (no borrar código)
Lista de espera completa (formulario oculto), compra de prueba Stripe hasta nueva orden, cuentas de clientas, carritos abandonados, invitar administradoras, Meta/TikTok Pixel, certificados digitales y verificación por QR.

## 2. Diagnóstico de lo que ya existe

| Área | Estado | Nota |
|---|---|---|
| Checkout | **Stripe Checkout Sessions (página alojada por Stripe)** con carrito propio, reserva de stock, cupones, envío fijo por método, `automatic_tax` listo, aviso firmado + idempotente, pedido solo por webhook | Recomendación: **NO migrar**. La página alojada ya muestra métodos dinámicos (BNPL, Cash App, Amazon Pay, wallets) sin verificar dominio, maneja 3DS y pagos asíncronos. Payment Element exigiría rehacer el cobro y verificar el dominio para wallets, sin beneficio para vender el 29-dic |
| Envío gratis ≥ US$100 | Ya existe `shipping_methods.free_over_cents` | Falta solo cargar el método USPS con sus valores desde el panel |
| Comisión Stripe | Se guarda la comisión total del cargo (`fee_cents`) | Falta: desglose por tipo (procesamiento, Tax, Radar, disputa) desde las balance transactions |
| Impuestos | Modo `stripe_tax` en Configuración; impuesto se guarda en `orders.tax_cents` | Falta: pasivo contable, reporte trimestral NJ, ajuste en reembolsos |
| Pedidos / reembolsos | Completo (manuales + web, reembolso Stripe idempotente) | Falta: registro de solicitudes de cambio/devolución (RMA) y plazo de 5 días visible |
| Mi pedido · reclamo web | **Hecho hoy** (BD + pantallas + 77 pruebas SQL) | Sin publicar todavía |
| Buscador | **Hecho hoy** | Sin publicar |
| Baja de correos | **Hecho hoy** (página con confirmación + registro) | Sin publicar |
| Certificados | BD lista (emisión 3 joyas por tarjeta + código); verificación pública **oculta** por tu decisión | Falta: botón «Registrar certificado entregado» en el pedido |
| Clientas / Garantías (panel) | Pantallas en blanco («pendiente») | Por construir sobre tablas existentes |
| Finanzas | Compras, materiales, recetas, empaques, gastos, inversión inicial/adicional, resumen | No es partida doble. Contabilidad completa = módulo nuevo grande (fase 4) |
| Correos automáticos | Confirmación y envío (Resend, apagados sin clave) | Faltan: pago fallido, cancelación, reembolso, garantía, devolución, disputa (aviso a admin) |
| Legales | 9 páginas en borrador con marcadores | Redactar ES + EN con tus condiciones |

## 3. Revisión legal (EE. UU. / New Jersey) — sin cambiar nada aprobado

Ninguna condición aprobada es incompatible. Hay que **agregar** textos obligatorios y aclarar dos puntos:

1. **Magnuson-Moss (garantías escritas)**: el documento debe llamarse «Garantía limitada», decir quién la tiene (¿solo la compradora o también quien recibe la joya de regalo? → **dato pendiente**), qué cubre y qué no, qué hace MAXLO, desde cuándo, el paso a paso, y las frases legales sobre derechos estatales. No se puede escribir «se vende tal cual» ni anular las garantías implícitas (solo limitarlas al período de la garantía). La garantía debe poder leerse **antes de comprar** (ficha de producto y checkout).
2. **Ley de reembolsos de NJ**: la política debe estar visible antes de pagar. Si no lo está, la ley da 20 días. Con la política publicada, los 14 días son válidos.
3. **Regla de pedidos por correo de la FTC**: si no se puede despachar en el plazo anunciado, hay que avisar y ofrecer cancelar con reembolso completo. Se agrega como cláusula.
4. **TCCWNA (NJ)**: los términos no pueden decir «puede no aplicar en algunos estados» sin aclarar si aplica en NJ. Se redacta sin esas frases genéricas.
5. **CAN-SPAM**: todo correo comercial debe llevar una **dirección postal física** y la baja. Sin dirección comercial no se pueden enviar novedades (los correos de pedidos sí).
6. **Guías de joyería de la FTC**: en inglés «oro laminado 18K» debe nombrarse según el producto real («18K gold filled» exige que el oro sea al menos 1/20 del peso; si es baño, «gold plated»). → **dato pendiente**: la ficha técnica del proveedor. Las promesas de color también deben poder demostrarse (la garantía las respalda).
7. **Privacidad (NJDPA)**: por tamaño, MAXLO probablemente aún no está obligada, pero la política se redacta con sus derechos (acceso, borrado, exclusión de publicidad dirigida) porque ya existe la solicitud de privacidad.
8. **Nombre comercial**: hasta registrar el DBA, los documentos dirán «MAFER STUDIO LLC» como vendedora y «MAXLO Jewelry» como marca, sin «d/b/a».

## 4. Plan por fases (APROBADO 5-dic con ajustes)

| Fase | Contenido | Archivos / tablas | Horas |
|---|---|---|---|
| **1 · Cerrar Etapa 2** | Panel Clientas (lista, ficha, pedidos, notas, anonimizar) · Panel Garantías (bandeja, fotos, decisión, historial, plazos 2 y 15 días) · certificado físico entregado (registro en el pedido) · cambios/devoluciones (14 días, excluidos, reembolso en 5 días) reutilizando pedidos/reembolsos · hilo/neopreno 30 días · **cupones Instagram** en Descuentos existente · publicar | `admin/(panel)/clientes`, `garantias`, `descuentos`, `pedidos/[id]`; `customers`, `customer_notes`, `warranty_*`, `authenticity_certificates`, `warranty_policies`, `refunds`, `discounts`, `discount_redemptions`; nueva `return_requests` | 10–12 |
| **2 · Legales ES/EN** | 8 documentos (incluye condiciones de la promoción Instagram) + textos obligatorios; dirección registrada de la LLC; enlaces en ficha y checkout | `pages`, `page_translations`, `page_versions`, `business_settings` | 4–5 |
| **3 · Stripe nueva + impuestos + correos** | Cuenta de MAFER STUDIO LLC (claves de prueba, webhook) · Stripe Tax · mensaje oficial de financiación · comisiones reales desglosadas · correos (pago fallido, cancelación, reembolso, garantía, devolución, disputa) sin duplicar los de Stripe · Resend + SPF/DKIM/DMARC · Email Routing · «Enviar como» gratis · Google Analytics con consentimiento · plan de pruebas en modo prueba | `server/stripe.ts`, webhook, `server/email.ts`, `orders`, nueva `stripe_balance_transactions` | 8–10 |
| **4a · Contabilidad esencial (ANTES de vender)** | Partida doble mínima: plan de cuentas, asientos automáticos por venta/reembolso/impuesto (pasivo)/comisión/COGS/compra/gasto, aportes y retiros de la dueña, gastos pagados con dinero personal como **aporte o cuenta por reembolsar** (sin duplicar), categoría **gastos de constitución y organización** (LLC, comisiones del estado, DBA, reportes anuales, licencias, legal/contable, dominio, hosting, software, IA en % de uso empresarial), equipos (Cricut US$244,17 del 16-oct-2026), compras antes/después de la LLC con tasa histórica, libro diario + balance de comprobación + panel de inversión y recuperación | reutiliza `purchases`, `expenses`, `orders`, inversión; nuevas `ledger_accounts`, `journal_entries`, `journal_lines`, `owner_equity_events` | 12–16 |
| **4b · Reportes avanzados (después)** | Estado de resultados, balance, flujo de caja, libro mayor, Sales Tax NJ trimestral, inventario/COGS, resumen anual, conciliación Stripe→Bluevine por CSV | `bank_accounts`, `bank_transactions` | 10–14 |
| **5 · Seguridad y lanzamiento** | Avisos Supabase, permisos, panel, OWASP, móvil/escritorio, limpieza QA, publicación automática | migraciones de permisos | 4–6 |

Antes de abrir ventas: fases 1, 2, 3, 4a y 5 (**38–49 h**). Fase 4b después (10–14 h). Total ≈ 48–63 h. El 29-dic es meta, no obligación.

## 5. Costos
- Stripe: comisión por venta según el método (tarjeta tarifa estándar de Stripe en EE. UU.; Klarna/Affirm/Afterpay/Zip más altas; Cash App, Amazon Pay y wallets según la tabla de Stripe). Se toman las **reales** de cada transacción.
- Stripe Tax Basic: 0,5 % por transacción con impuesto calculado. Radar Standard: incluido en la tarifa estándar.
- Supabase Pro (si se elige): US$25/mes. Cloudflare Workers: gratis hasta 100.000 visitas/día (plan pagado US$5/mes si se supera).
- Resend: gratis hasta 3.000 correos/mes (100/día). Email Routing y Google Analytics: gratis.
- Etiquetas USPS: costo por envío. Comprarlas en USPS Click-N-Ship no tiene costo extra; integrarlas automáticamente (Shippo/EasyPost) sí cobra por etiqueta → no se hace sin tu permiso.
- Responder como hola@: opción gratuita elegida (Gmail «Enviar como» + SMTP de Resend). Buzones pagados: no.
