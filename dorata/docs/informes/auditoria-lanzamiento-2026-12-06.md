# Auditoría de lanzamiento MAXLO · 6 dic 2026

Revisado: código en GitHub (rama `claude/dorata-ecommerce-platform-qu0ubx`), sitio publicado en maxlojewelry.com y configuración real de producción (Supabase «dorata», Stripe en modo real, Cloudflare). Solo lectura: no se hizo ningún cobro, no se activaron ventas ni se publicaron cambios. La única excepción son los costos de pulseras, registrados con autorización de la dueña.

**Leyenda:**
- 🟢 Listo y comprobado en producción.
- 🟡 Pendiente, pero no impide vender.
- 🔴 Bloqueante.

**Estados de cada función:**
- **D**: desarrollado.
- **P**: probado (en el entorno de prueba o con pruebas automáticas).
- **Pub**: publicado en maxlojewelry.com.

## Qué hay publicado y qué no

- **En vivo:** versión a6f1d99 (6 dic, 04:37) más el feed de Google (commit e684142).
- **Base de datos de producción:** migraciones hasta la 49.
- **En GitHub, sin publicar** (desarrollado y probado en el entorno de prueba; necesita las migraciones 50–58):
  1. Políticas ES/EN sincronizadas, garantía única, envíos a 48 estados y cookies maxlo (50–53).
  2. Página de gracias nueva (solo muestra «compra exitosa» con pago confirmado; detalle protegido 72 h) y alerta de pedido (54–55).
  3. Devoluciones desde «Mi pedido», inspección en el panel y correos de posventa (56).
  4. Nombres sin Cartier ni piedras no confirmadas, oro laminado según el proveedor y redirecciones de enlaces viejos (57).
  5. Empaque por joya (solo la cajita) y descuento de inventario al empacar (58).

## 1. Productos, fotos, precios, inventario, recetas y empaques

| Punto | Estado | Detalle |
|---|---|---|
| Catálogo | 🟢 D·P·Pub | 26 piezas activas, todas con foto, costo, ficha en inglés y precio igual en Stripe. 26 unidades en inventario, ninguna agotada. Ninguna se vende por debajo de su costo. |
| Nombres y descripciones | 🔴 D·P, sin Pub | 38 textos publicados todavía dicen Cartier, esmeralda, circón o nácar. La corrección es la migración 57, pendiente de publicar. |
| Pulseras tejidas | 🟡 | Las 7 son borradores y no se venden. Los precios nuevos esperan tu aprobación (informe v3). A 4 recetas les faltan materiales. |
| Recetas y mano de obra | 🟢 | $20 por hora y 10 minutos registrados en producción. |
| Empaques | 🟡 | La cajita se descuenta al empacar. Certificado y tarjeta: $0.10 por pedido. El empaque por joya entra con la migración 58. Sin duplicados. |

## 2. Carrito, checkout, Stripe, pagos, descuentos e impuestos

| Punto | Estado | Detalle |
|---|---|---|
| Cuenta Stripe | 🟢 | Modo real: cobros y pagos al banco activos, sin requisitos pendientes. Aparece como «MAXLO JEWELRY» en el estado de cuenta. |
| Aviso de pago (webhook) | 🟢 | `https://maxlojewelry.com/api/stripe/webhook` activo, con firma verificada. Un pedido se marca pagado solo con ese aviso, no por llegar a la página de gracias. |
| Compra completa de prueba | 🔴 | **Nunca se hizo.** Producción tiene 0 pedidos y 0 pagos, y no hay clave de Stripe de pruebas. |
| Métodos de pago | 🟡 | Activos por defecto en Stripe: tarjeta, Apple Pay, Link, Cash App, Amazon Pay, Klarna, Affirm, Zip y otros. Klarna y Affirm cobran más comisión (aprox. 6%). Conviene revisar cuáles dejar. |
| Descuentos | 🟡 | BIENVENIDA10 (10%, solo primera compra) existe pero está **inactivo**, y la tienda no lo anuncia. |
| Impuestos | 🔴 fiscal | Stripe Tax está activo, pero el registro de New Jersey empieza a cobrar el **29 dic 2026, 00:00 hora NJ**. Una venta a NJ antes de esa fecha no cobraría sales tax. Ver sección «Fiscal». |
| Comisión de Stripe Tax | 🟡 | Stripe cobra un extra por transacción con impuesto calculado (aprox. 0,5%). No está en Configuración. |

## 3. Banco y recepción de pagos

| Punto | Estado | Detalle |
|---|---|---|
| Pagos al banco | 🟢 | Activos: cada lunes, con 2 días de retraso. Saldo actual: $0. |
| Cuenta bancaria | 🟡 | No se puede leer por la API. Revisa en Stripe › Configuración › Pagos al banco que sea la cuenta de MAFER STUDIO LLC. |

## 4. Envíos, entrega local y recogida

| Punto | Estado | Detalle |
|---|---|---|
| Métodos de envío | 🔴 | **Los 5 están inactivos**: estándar $9.50 (3–8 días), gratis, exprés, recogida y entrega local. Es el único requisito del panel que falla («Al menos un método de envío activo»). |
| EasyPost (etiquetas USPS) | 🟡 D·P·Pub | Sin clave ni saldo. Mientras tanto se usa la tarifa fija y las etiquetas se compran a mano en USPS. |
| Zona local | 🟡 | 15 millas de Dover, NJ, configurada. La dirección de origen es residencial: no se muestra al público. |

## 5. Facturación, contabilidad e inventario después de una venta

| Punto | Estado | Detalle |
|---|---|---|
| Pedido, pago y asiento contable | 🟡 D·P | Contabilidad de doble partida desde pedidos, pagos, reembolsos y compras. Probado con datos ficticios, **no con un pago real de Stripe**. |
| Inventario | 🟡 D·P | Se reserva al iniciar el pago y se descuenta al confirmarse. Falta verlo en la compra completa de prueba. |
| Factura o recibo | 🟢 | Stripe envía su recibo. MAXLO envía su propio correo de confirmación. |

## 6. Correos y página de confirmación

| Punto | Estado | Detalle |
|---|---|---|
| Correos transaccionales | 🟢 Pub | Resend configurado, correo de prueba recibido. Buzones hola@, pedidos@ y garantias@ funcionan. |
| Diseño nuevo y vistas previas en el panel | 🟡 D·P, sin Pub | Viene con las migraciones 50–58. |
| Página de gracias publicada | 🟢 | Solo dice «pagado» si la base de datos lo confirma. |
| Página de gracias nueva | 🟡 D·P, sin Pub | Más completa: fotos, entrega y ES/EN. |
| Correos promocionales | 🟡 | Apagados hasta tener una dirección postal válida (por ley CAN-SPAM). |

## 7. Seguimiento, devoluciones, reembolsos y garantías

| Punto | Estado | Detalle |
|---|---|---|
| Mi pedido | 🟢 Pub | Búsqueda por número y correo. |
| Devoluciones desde Mi pedido | 🟡 D·P, sin Pub | Mientras no se publique, las devoluciones se atienden por correo o WhatsApp. |
| Reembolsos | 🟡 D | Se hacen desde el panel con Stripe. El aviso de Stripe no avisa reembolsos ni disputas hechos fuera del panel: esos se registran a mano. |
| Garantías | 🟢 Pub | Formulario con fotos y panel. |

## 8. Legales, privacidad y cookies

| Punto | Estado | Detalle |
|---|---|---|
| Políticas en español | 🟢 Pub | 9 políticas publicadas (v1.0), con LLC, correo de contacto y de privacidad. |
| Políticas en inglés | 🔴 | En /en se muestran en **español**. La versión en inglés viene con las migraciones 50–53. |
| Cookies | 🟢 Pub | Banner con «solo esenciales» o «aceptar todas». Las opcionales solo se activan si la clienta acepta. |
| Preguntas frecuentes y Cuidado | 🟡 | Siguen en borrador. Las preguntas frecuentes con el texto del proveedor entran con la migración 57. |

## 9. Traducciones

| Punto | Estado | Detalle |
|---|---|---|
| Tienda y productos | 🟢 | 26 de 26 productos con ficha en inglés, y la interfaz completa en inglés. |
| Legales en inglés | 🔴 | Ver punto 8. |

## 10. Seguridad y permisos

| Punto | Estado | Detalle |
|---|---|---|
| Acceso al panel | 🟢 | Una sola administradora (la dueña), con verificación en dos pasos. La cuenta técnica está desactivada. |
| Cabeceras de seguridad | 🟢 | Todas presentes: HSTS (sitio solo por https), CSP (solo carga recursos autorizados), bloqueo de incrustación en otras páginas, Referrer-Policy y Permissions-Policy. |
| Dependencias | 🟢 | 0 vulnerabilidades. |
| Datos privados | 🟢 | Seguridad por usuario activa en las tablas. Las funciones de administración comprueban el rol. Claves solo en Cloudflare. |
| Contraseñas filtradas | 🟡 | La protección está apagada en Supabase. Se activa en Auth › Settings y es gratis. |
| Contador anti-abuso | 🟡 | Es invocable públicamente. Riesgo bajo. |

## 11. Experiencia móvil y escritorio

🟢 Revisadas en vivo a 375 px y 1440 px:
- 7 páginas (ES y EN) responden 200, sin desborde horizontal.
- Capturas en `docs/capturas/auditoria/`.

🟡 El rediseño completo del panel queda para después, como pediste.

## 12. SEO y Google Shopping

| Punto | Estado | Detalle |
|---|---|---|
| SEO básico | 🟢 | Título, descripción, sitemap con 41 enlaces y robots que oculta el panel y la API. |
| Feed de Google | 🟢 Pub | 26 productos, XML válido, precios iguales a la página, sin GTIN inventado. |
| Merchant Center | 🟡 | Registrar el feed solo después de abrir la venta y de publicar los nombres corregidos. |

## 13. Fiscal: verificar con tu contador

1. 🔴 **Sales tax de New Jersey.** Una LLC que vende desde NJ necesita su Certificado de Autoridad (registro NJ-REG) **antes de la primera venta**.
   - Stripe tiene el registro de NJ programado desde el 29 dic 2026.
   - Si ya estás registrada antes de esa fecha: cambia la fecha en Stripe › Tax › Registrations.
   - Si no: abre la venta a partir del 29 dic, o registra NJ antes.
   - Las ventas a otros estados no cobran impuesto hasta superar sus umbrales (en general $100k al año). Stripe Tax avisa cuando te acercas.
2. 🟡 **Declaraciones de NJ** (ST-50 trimestral o la que te asignen). Stripe Tax calcula y cobra el impuesto, pero no lo declara ni lo paga por ti.
3. 🟡 **Formulario 1099-K de Stripe** e ingresos de la LLC en tu declaración federal.
4. 🟡 **Importaciones desde Colombia:** aranceles y aduana en cada compra a D'Lujo, para registrarlos como costo.

## Recorrido de una compra (qué pasaría hoy al abrir, con los cambios publicados)

1. **Ficha de la joya:** la clienta agrega la joya al carrito. El precio sale de la base de datos y el inventario se reserva.
2. **Carrito:** ingresa su código postal. Ve el envío estándar o, si está en la zona, la recogida o entrega local. *Hoy no hay ningún método activo* 🔴.
3. **Stripe Checkout:** el precio y el envío los fija el servidor. Stripe calcula el impuesto, cobra y avisa a la tienda por el webhook, que tiene firma verificada.
4. **Pedido pagado:** se crea el pago y el asiento contable, se descuenta el inventario y se envía el correo de confirmación. *Esto nunca se ha probado con Stripe real* 🔴.
5. **Página de gracias:** muestra el pedido solo cuando el pago está confirmado.
6. **Panel:** la dueña ve el pedido y lo empaca (se descuentan la cajita y los impresos). Compra la etiqueta en USPS (a mano, sin EasyPost) y la registra. La clienta recibe el correo «enviado» con su seguimiento.
7. **Posventa:** la clienta consulta en «Mi pedido» y puede pedir devolución o garantía. El reembolso se hace desde el panel con Stripe y queda registrado en contabilidad.

## Bloqueantes, en el orden en que conviene resolverlos

1. **Autorizar la publicación de los cambios pendientes**, primero en la base de datos (migraciones 50–58) y luego en el sitio. Resuelve los nombres con Cartier y piedras, las legales en inglés, la página de gracias nueva y las devoluciones. *Lo hace el agente con tu OK, sin costo.*
2. **Envíos: decidir y activar.** ¿Estándar a $9.50 en 3–8 días hábiles? ¿Gratis desde $100? ¿Recogida y entrega local? Debe coincidir con la política de envíos publicada. *Decisión tuya; luego un clic.*
3. **Compra completa de prueba sin costo.** Carga una clave de **Stripe de pruebas** (gratis) con el formulario seguro y se prueba en el entorno de prueba todo el recorrido: pago, pedido, inventario, contabilidad, correos, empaque y reembolso. Alternativa: una compra real con reembolso, que cuesta la comisión no reembolsable (aprox. $0.60) y requiere tu autorización.
4. **Sales tax de NJ:** confirmar la fecha de tu Certificado de Autoridad y ajustar Stripe, o abrir desde el 29 dic.
5. **Abrir la venta:** cambiar el modo de la tienda de Catálogo a Venta. Requisitos: los 8 del panel en verde (hoy falla solo el envío) más los puntos 1, 3 y 4. *Lo haces tú, o el agente con tu OK.*

## Antes o justo después de abrir (🟡)

- Aprobar los precios de las pulseras y completar sus recetas.
- Revisar los métodos de pago de Stripe: ¿dejar Klarna, Affirm y Zip?
- Activar o no BIENVENIDA10.
- Activar la protección de contraseñas filtradas en Supabase.
- Confirmar la cuenta bancaria en Stripe.
- Registrar el feed en Merchant Center y configurar allí envío e impuestos.
- Publicar las preguntas frecuentes.
- Más adelante: EasyPost con saldo y dirección postal para los correos promocionales.
