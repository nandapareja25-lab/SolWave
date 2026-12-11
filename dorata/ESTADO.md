# ESTADO — Maxlo · Oro laminado 18K (antes Mariafer Joyería / D'ORATA) · tienda online propia
Última actualización: 2026-12-11 | Fase actual: 🟢 TIENDA EN MODO VENTA · panel «En vivo» publicado
▶ 11-dic (sesión 26) EN VIVO (Live View) — migr. 76-79 en TEST+PROD. Excluye pruebas (?maxlo_test=1, campaña test) y visitas del equipo
  (navegador con sesión del panel → is_test). Etapas exclusivas navegando/carrito/pago; embudo acumulado con % del paso anterior;
  registro con «Visitante N», En línea/Ya se fue. Probado en TEST sin recargar: sube solo (~2 s), carrito vacío baja, abandono 5 min baja,
  compra solo si pagado (idempotente). Revisor: 29/40 · 15/20 (ronda 8) — NO llega a 36/16; pendiente: quitar duplicados Hoy↔embudo,
  mapa plegable en móvil. Admin de prueba TEST eliminado. Datos E2E propios marcados is_test (nada borrado).
▶ 8-dic (sesión 22) ENTREGA B — RECUPERACIÓN DE CARRITO + RESEÑAS (TODO APAGADO). Migr. 72 en TEST+PROD.
  PROD verificado: 3 automatizaciones off, business_address NULL, casilla del carrito oculta, 0 correos en cola.
  Apagada = no se programa nada; al apagar, lo pendiente queda 'held' y nunca sale. Reseñas solo de entregas DESPUÉS de encender.
  Tienda: casilla voluntaria DESMARCADA en carrito (solo si recordatorio 1 encendido + dirección comercial) → /api/cart/contact;
  /carrito/recuperar?t= (restaura piezas a precio de hoy); /correos/baja?a= (baja de avisos, distinta del boletín) + List-Unsubscribe 1 clic.
  Panel /admin/automatizaciones: dirección comercial (aviso: no la casa) + enlace de reseñas, encender/tiempo por correo, resultados,
  vista previa con piezas reales. Finanzas › Publicidad: «¿Cuánto queda después de todo?» (admin_margin_after_ads; publicidad = solo gastos registrados).
  FALTA para que salga algo: (1) aprobar diseños; (2) aprobar docs/BORRADOR-POLITICAS-2026-12.md (cookies 1.3/1.2, privacidad 1.3/1.2);
  (3) dirección postal COMERCIAL; (4) cron de envío (POST /api/automations/run, p.ej. pg_net cada 10 min) — NO creado.
  TEST: admin_set_automation/admin_set_marketing_contact con versión anterior (sin «held al apagar»); reaplicar si se prueba ahí.
  Verificado en vivo (build 30caa49f, commit f42ccc8): enlaces inválidos ES/EN, baja, review→inicio, POST baja 404, contacto 403 sin origen,
  casilla NO visible (recovery:false), GTM ausente. Capturas en docs/capturas/automatizaciones/. Políticas completas en docs/BORRADOR-POLITICAS-2026-12.md.
  HALLAZGO (pendiente de aprobar arreglo): una misma clienta con 2 carritos (2 dispositivos) recibiría 2 juegos de avisos → limitar a 1 juego por correo cada 48 h.
  Variante (p. ej. «Mediana 1.4 cm») sale en español en el correo inglés: las variantes no tienen traducción.
▶ 8-dic (sesión 21) CONVERSIÓN PUBLICADA: commit 601f35d · build Cloudflare e0e75434 ✓ · migr. 68–71 en TEST+PROD.
  Hero más bajo, productos arriba, cookies compacto, idioma por enlace (?lang, respeta elección manual), generador UTM,
  tarjeta BIENVENIDA10 en carrito (public_store_offer), aviso «abrir en Chrome/Safari» solo en Instagram/Facebook/TikTok,
  línea de pago seguro en ficha, embudo 5 etapas (todas las visitas vs con permiso, nunca mezclados). Verificado en vivo.
  GTM-W3RL7PMJ instalado con consentimiento pero APAGADO en PROD (is_enabled=false): la política de cookies dice «no usamos
  publicidad» → falta aprobar texto nuevo + subir versión. Falta de la dueña: etiqueta de conversión de compra (Label) de Ads.
  Contenedor GTM trae «datos proporcionados por el usuario» automático → recomendar apagarlo.
  PRECIOS/ENVÍO: propuesta en docs/ANALISIS-PRECIOS-ENVIO-2026-12.md (NO aplicada): no subir precios; probar envío $6.99.
  Siguiente: entrega B (recuperación de carritos + reseñas, envíos apagados).
▶ 8-dic (sesión 20) CONVERSIONES — campañas reales registradas en PROD (sin gasto): «Instagram Ads diciembre» (meta, 7–8 dic,
  presupuesto $10, utm instagram-ads-diciembre) y «Joyas en Oro Laminado 18K» (google PMax $3/día, sin fin, utm joyas-en-oro-laminado-18k).
  Auditoría entregada, ESPERA APROBACIÓN: (1) Google Ads no recibe ningún evento hoy (no hay etiqueta AW-, integraciones apagadas);
  (2) carritos: localStorage + tabla carts con email/recovery_* preparados sin uso; Stripe expira a 30 min; sin recordatorios/enlace;
  (3) métricas de recuperación; bloqueo legal: dirección postal para correos comerciales (CAN-SPAM), no la residencial.
▶ 8-dic (sesión 19b) ÚLTIMA RONDA ANALÍTICA/PUBLICIDAD/CARRITO: migr. 67 en TEST+PROD (conteo anónimo por DÍA, limpieza de
  campaña/ruta en BD, ad_campaigns.budget_cents, tabla ad_platform_reports = cifras que copia la dueña, NO es gasto; admin_analytics_extra).
  Analítica: filtros hoy/ayer/7/30/fechas; KPIs online vs todo el negocio; conversión solo con bases compatibles; Google Ads (gclid,
  solo bandera) vs Google orgánico vs Shopping gratis (srsltid, aprox.). Publicidad: Instagram vs Google, presupuesto, cifras de la
  plataforma separadas de MAXLO, CPC estimado si no hay pagos, guía tras crear campaña. Carrito: bolsa de regalo en una fila.
  Pestañas de Finanzas centradas. Revisor (antes de arreglos funcionales): analítica 27/40·13/20, publicidad 26/40·12/20,
  carrito 32/40·14/20 — corregidos los defectos funcionales; no se persigue puntaje estético (pedido de la dueña).
  TEST tiene 2 campañas PRUEBA con cifras. #1001, fiscal, precios, Stripe, inventario sin tocar.
▶ 8-dic (sesión 19) ANALÍTICA A+B+C PUBLICADA: commit cf51ca5 · build Cloudflare 16f8d263 ✓ · migr. 66 en TEST+PROD.
  Conteo anónimo /api/v (totales por hora, sin cookies/IP/ID; GPC/DNT y «No contar este dispositivo» lo apagan) verificado en vivo
  (país/estado/ciudad, celular, fuente pagada; campaña prueba-qa* = prueba). Visitante recurrente maxlo_vid solo con permiso.
  Pruebas QA marcadas is_test (nada borrado). Políticas cookies ES 1.2/EN 1.1 y privacidad ES 1.2/EN 1.1 (el aviso de cookies
  vuelve a salir a todas). Publicidad: enlace UTM por campaña + CPA/ROAS/ganancia, atribución solo con evidencia.
  Carrito: detalles dentro del scroll; EN traducido (nota de empaque bilingüe + campo EN en Configuración). Certificados en pedido arreglado.
  Revisor: carrito 32/40·13/20, analítica 23/40·11/20, publicidad 28/40·13/20 → NO pasan gate. Pendiente (diseño): analítica más
  corta con Ventas de héroe y rótulos «web»/«todas»; guía de Publicidad tras crear campaña; pestañas cortadas; bolsa de regalo más liviana.
  #1001, fiscal 29-dic y reservas sin tocar. /en/privacy da 404 (la ruta real es /en/privacidad).
▶ 7-dic (sesión 18) AVISOS DE PEDIDOS AL CELULAR (Web Push, sin servicios pagos): panel instalable (admin.webmanifest + íconos
  corona + appleWebApp), service worker /admin-sw.js (scope /admin/), tarjeta «Avisos de pedidos» en Configuración (activar,
  prueba, desactivar; guía iPhone «Agregar a inicio» / permiso bloqueado). Webhook Stripe → notifyNewOrder SOLO con pedido creado
  y pagado (sin datos de la clienta en el aviso). Cifrado RFC 8291 + VAPID con WebCrypto (src/lib/web-push.ts, 3 tests).
  Migr. 20261213000060 (TEST+PROD): admin_push_subscriptions con RLS propia+aal2, push_targets/push_result solo service_role.
  Claves: VAPID_PUBLIC_KEY en wrangler vars; VAPID_PRIVATE_KEY creada y guardada directo como secreto en Cloudflare (nunca impresa).
  Verificado: tsc ✓ tests 127 ✓ build ✓ deploy ✓; tarjeta a 375 en entorno de pruebas. Pendiente: prueba real en el iPhone de la
  dueña (el push de Chrome está bloqueado en este entorno); el ícono viejo debe borrarse y volver a agregarse.
▶ 6-dic (sesión 17d) FOTOS DE CADENAS completas en los 15 sets: 6410 = cadena rolo (IMG_4608/4609 del 1.er zip, confirmada por la
  dueña) en 6410-6323; 3x1 6411 = IMG_4864/4865/4866 (Archivo_3.zip) en 6411-7248 y 6411-7358, intercaladas dije→cadena.
  Misma técnica: política anon temporal de rutas exactas (21 archivos), borrada al terminar (0 políticas tmp_). Foto principal
  (posición 0) sin cambio → imagen de Stripe/feed igual. Precios, combinaciones e inventario sin tocar. Verificado en vivo a 375px.
▶ 6-dic (sesión 17c) Candonga pequeña 7272 → $42.00 (mediana 7273 sigue $49.99; historial con nota; fotos e inventario sin tocar).
  Catálogo Stripe: las 7 fichas publicadas hoy no estaban sincronizadas (el autosync solo corre al guardar en el panel) → sincronizadas
  con la misma lógica de stripe-catalog (script local, clave por proxy) + admin_stripe_record. Verificado: tienda $42.00/$49.99 al
  cambiar tamaño, carrito, sesión Stripe live $91.99 (expirada), precios Stripe 4200/4999, feed 42.00/49.99.
  Sets: son 15 (el 15.º es 6401-7428-7422 Singapur + ratoncito + topitos, con 6 fotos incl. cadena). Faltan fotos de cadena SOLO en
  6410-6323 (cadena 6410) y 6411-7248 / 6411-7358 (cadena 6411) — referencias confirmadas por la dueña; no tocar combinaciones/precios.
▶ 6-dic (sesión 17b) FOTOS + PUBLICACIÓN: 17 fotos de la dueña (2 zips) → WebP 400/800/1600 sin EXIF, subidas a product-media con
  política anon TEMPORAL limitada a las 37 rutas exactas (creada y BORRADA en el mismo paso; ninguna clave secreta fuera de Cloudflare).
  Publicadas (active): Azul, Básica (Negra/Roja con fotos por variante), Guadalupe, Trébol verde, Trébol dorado, Corona, Candongas
  (foto general + Pequeña=IMG_4648, Mediana=IMG_4647 por tamaño aparente; IMG_4650 NO usada porque muestra 1,8 cm). Feed: 35 ítems.
  Probado: cambio de foto al elegir variante (capturas 375), sesión Stripe live Roja+Mediana $99.98 creada y expirada (sin cobro).
  36 alt de fotos viejas con «esmeralda/Cartier/circón/nácar» → nombre actual. 7140 ya estaba en 0 («No la venderé») → «Agotada».
▶ 6-dic (sesión 17) LANZAMIENTO — autorizado por la dueña:
  PROD migr. 50–59 aplicadas · build Cloudflare 8a0cc813 = commit fe06939 (HEAD) · store_mode=live (readiness 8/8 OK).
  Migr. 59 impuesto NJ: sales_tax_accruals + trigger al pagar (6,625 % sobre joyas−desc+bolsas+envío; NJ si envío a NJ, recogida o
  local). Lo que Stripe no cobra (registro NJ en Stripe sigue 29-dic, NO tocado) se registra 6800/2100 y sale en Contabilidad › Impuestos.
  Pulseras: recetas reales + 6 fabricaciones (1 c/u) + Corona conciliada (+8×7494, +8×6628 devueltos, −8×6626) + precios con historial.
  Hilo verde creado (US$0.20 provisional, +1 ajuste por el usado). Negra/Roja = 1 ficha 2 variantes (ART-NEO-6791-5 / -R). Trébol dorado
  nuevo ART-7342. SKUs viejos conservados (ART-7472 ahora usa herraje 7473; ART-6370-7 = azul). Todas en BORRADOR hasta tener fotos.
  Candongas: 1 ficha 511a6008 con Pequeña 1.1 (7272) / Mediana 1.4 (7273), $49.99, inventario propio; ficha 7273 ARCHIVADA (no borrada).
  ⚠ Supuesto: 7272=1,1 cm y 7273=1,4 cm (la factura no lo dice). Fotos por variante: ficha y feed filtran por variant_id.
  BIENVENIDA10 activo (primera compra, 1 por correo). Leaked-password: requiere plan Pro de Supabase → NO activado (cuesta dinero).
  Verificado en PROD sin cobros: 2 sesiones Stripe live creadas y expiradas (recogida $29.99; envío $9.50 + −10 % = $3.00), reserva
  liberada por webhook, 0 pedidos. Páginas ES/EN, FAQ, envíos, feed (26, sin esmeralda/cartier) 200.
▶ 6-dic (sesión 16) COSTOS + AUDITORÍA DE LANZAMIENTO (solo lectura, nada publicado ni activado):
  PROD: valor hora $20 (2000¢), 10 min en las 7 recetas ART (=$3.33); impresos certificado+tarjeta $0.10 POR PEDIDO (warranty_card),
  tarjeta de agradecimiento $0 aparte; migr. 58 corregida: empaque estándar = solo cajita por joya. Informe pulseras v3:
  docs/informes/rentabilidad-pulseras-v3-2026-12-06.md (precios SIN aplicar; faltan balines SB/Trébol/Guadalupe, neopreno Neo-5, hilo/rollo).
  Auditoría: docs/informes/auditoria-lanzamiento-2026-12-06.md. 🔴 bloqueantes en orden: (1) OK para publicar migr. 50–58 + HEAD
  (nombres Cartier/piedras, legales EN, gracias, devoluciones) · (2) activar ≥1 método de envío (los 5 inactivos; único check
  readiness que falla) · (3) compra e2e de prueba (0 pedidos/pagos en PROD; falta clave Stripe sandbox) · (4) NJ sales tax: Stripe
  Tax registro NJ programado desde 29-dic-2026 → confirmar Certificado de Autoridad o abrir ≥29-dic · (5) OK final → store_mode live.
  🟡: BNPL (Klarna/Affirm/Zip) activos en Stripe, webhook sin charge.refunded/disputes, BIENVENIDA10 inactivo, leaked-password off,
  FAQ/Cuidado en borrador, EasyPost sin clave, promos apagadas, Merchant Center tras abrir.
▶ 6-dic (sesión 15b) FEED PUBLICADO en producción: build Cloudflare 804f8658 = commit e684142 (versión en vivo a6f1d99 + SOLO el
  feed y Configuración › Google Shopping; unido a la rama con merge -s ours). Verificado: 200 XML válido, 26 productos, precios =
  página. ⚠ La rama HEAD trae P1/P2 (requieren migr. 50–58 en PROD): NO desplegar HEAD sin aplicarlas antes. wrangler deploy
  directo falla (401 en subida de assets por el proxy) → publicar con build de Cloudflare por commit_hash (trigger c73fbbb3).
  NO enviar a Merchant Center hasta activar ventas; antes de activar: aplicar migr. 57 (nombres sin Cartier/piedras).
  Pulseras: informe v2 docs/informes/rentabilidad-pulseras-v2-2026-12-06.md (precios propuestos, Corona premium $79.99; NADA
  aplicado). Mano de obra y minutos YA existen (Finanzas › Ajustes «Valor hora» y receta «Tu tiempo»); $20/h solo propuesto, sin
  guardar. Faltan de la dueña: minutos, certificado/tarjeta por hoja, balines de San Benito/Trébol/Guadalupe, neopreno de Neo-5.
  Fase futura documentada: docs/fases/MAXLO-WHOLESALE.md (no desarrollar). Diseño del panel: sin más rondas individuales.
▶ 6-dic (sesión 15) Feed Google Merchant + informe pulseras (sin desplegar):
  Feed /feeds/google-products.xml (src/lib/google-feed.ts puro + ruta; 503 si el XML no valida, nunca vacío). Probado con datos
  PROD: 26 productos, xmllint OK, categorías 196/194/191, sin GTIN (identifier_exists=no). Panel: Configuración › Google Shopping
  (estado honesto «Falta activar ventas», enlace, joyas sin enviar con «Arreglar»). Revisor 4 rondas: 25/11→27/12→28/14→29/13
  (sin llegar a 36/16: lo que falta es identidad del panel completo, misma decisión pendiente que P1). Registrar en Merchant Center SOLO tras activar ventas; envío/impuestos en la cuenta MC.
  Informe: docs/informes/rentabilidad-pulseras-2026-12-06.md (solo Corona completa; faltan mano de obra, certificado, hilos).
▶ 6-dic (sesión 14) P1+P2 en TEST, nada aplicado a PROD:
  P1 devoluciones: Mi pedido → solicitud; panel → inspección, reembolso exigido en BD (migr. 56), correos + vista previa
  (Configuración › Correos, 17 correos ES/EN). Revisor ronda 5: 31/14 · 31/13 · 30/14 (sin bloqueos; falta identidad/movimiento
  del panel completo — decisión de diseño aparte). Buzones hola@/pedidos@/garantias@ confirmados por la dueña (pendiente cerrado).
  P2: migr. 57 renombra 36 textos (sin Cartier → «3x1», sin esmeralda/circón/nácar, EN «18K gold-layered»), redirecciones
  '/p/viejo'→'/p/nuevo' (probado 308), FAQ oro laminado SOLO con lo del proveedor colombiano. Migr. 58: «Empaque estándar MAXLO»
  (cajita+certificado+tarjeta, sin bolsa) asignado a cada producto; empacar descuenta empaque × cantidad (probado: 2 joyas → 2
  cajitas, 1 movimiento, contabilidad sin duplicar). Cookies maxlo_* ya estaban. Permiso temporal anon checkout_receipt REVOCADO.
  Al activar ventas (con OK): aplicar migr. 50–58 a PROD, sincronizar nombres a Stripe, publicar políticas, desplegar.
  Datos ficticios TEST: material «PRUEBA Caja blanca de joyería» (10 u), pedido 1003 empacado.
## ▶ 7-dic · Reorganización definitiva de conjuntos (HECHA) + Stripe Tax + auditoría financiera
- Conjuntos en PROD: 6419-7254 Cubanita + rondel verde $84.99 (costo 19,11) · 6401-6443 Singapur + San Benito $69.99 (costo 14,70; dije 6443 PROVISIONAL) · 6403-7437 Caracol + San Benito diamantado $79.99 (costo 16,17). Mismos ids de producto/variante (Merchant Center conserva ids), precios Stripe iguales (metadata sku actualizada), fotos de cadenas movidas, redirecciones de slugs viejos, inventario 1/1/1 sin cambios. Venta de la clienta (6403-7437) NO registrada: esperar confirmación de pago.
- Fix 6329c35: redirecciones de producto conservan /en; URLs de producto usan slug ES en ambos idiomas.
- Stripe Tax: activo, oficina Dover NJ, registro NJ PROGRAMADO desde 29-dic-2026 (la dueña decidió mantener esa fecha el 7-dic). Hasta entonces la clienta no paga tax y MAXLO lo asume (6800 contra 2100 por sales_tax_accruals).
- Hallazgos sin corregir (propuesta pendiente de OK): (1) recogida en Dover calcula el impuesto por la dirección de facturación, no por Dover; (2) ventas manuales no tienen campo de impuesto y sin dirección no generan el devengo NJ; (3) reembolsos cargan todo a 4095, también el impuesto cobrado (2100 no baja); (4) resumen financiero no resta el impuesto asumido; (5) no se registra la tarifa de Stripe Tax (0,5 %); (6) no hay reserva de impuesto sobre la renta ni SE tax; (7) no hay desglose por venta; (8) no hay forma de marcar el tax como declarado/pagado; (9) sticker y material de envío sin costo.
- Optimización: revisor-visual 29/40 · 11/20 · copy 14/20 (NO LISTA). Corregido 12907c4: rotación de anuncios sin encimarse, franja alineada arriba, "tus", "Ordenar". Pendiente: identidad (ondas/radios 16-20), botón WhatsApp tapa contenido, titular del hero vs avatar, ARTESANAL en todas (decisión de la dueña).

## ▶ PENDIENTES REALES (verificado 5-dic, sesión 8) — lista única, reemplaza a las anteriores
HECHO y verificado: catálogo y fotos auditadas · galería · banner · filtros · botones de acción compactos (principal rosado,
secundario contorno, 8px) · bolsa de regalo $2.99 en cada ficha (en catálogo se informa; con venta activa es casilla que la suma
al carrito) · Stripe PRODUCCIÓN: 27 productos (26 + bolsa) activos, 0 duplicados · Stripe Tax ACTIVO (registro NJ programado,
cobra desde 29-dic-2026) · webhook de producción creado con su secreto ya en Cloudflare.
Cloudflare (mafer-studio) TIENE: STORE_PREVIEW_TOKEN, STRIPE_WEBHOOK_SECRET.
Dueña:
 1. Cargar en Cloudflare › Workers › mafer-studio › Settings › Variables and Secrets (tipo Secret), usando claves YA existentes:
    STRIPE_SECRET_KEY (la sk_live actual de Stripe › Developers › API keys) y SUPABASE_SECRET_KEY (Supabase › Settings › API
    Keys › secret existente). RESEND_API_KEY + EMAIL_FROM solo si quiere correos propios (sin ellos Stripe manda su recibo).
    La clave de Stripe que usa el agente es un «network secret» de ESTE entorno de Claude (se inyecta solo en las llamadas del
    agente); Cloudflare no puede leerla → por eso hay que cargarla allí. Su etiqueta dice «PRUEBA sk_test» pero es LIVE.
 2. Envíos: decidir tarifa fija para pedidos < $100 (gratis desde $100 ya configurado) → activar método estándar.
 3. Legales: 0 de 12 páginas publicadas; faltan 3 decisiones (dirección de devoluciones, garantía transferible al regalo,
    vigencia del código Instagram) + datos de negocio (nombre legal, correo de contacto/privacidad, dirección).
 4. Fotos: confirmar cadena rolo (¿6410?) · confirmar 7266 flor cristal (publicar a $34.99) · cruz de cristal blanco (¿existe?).
    Sin foto de cadena: 6411-7248, 6411-7358, 6410-6323.
Agente (cuando 1–3 estén): verificar secretos por nombre, correr sincronización desde el servidor, cambiar modo tienda a venta,
 revisar /pedido/gracias con el primer pedido real. Sin Sandbox ni compras de prueba (orden de la dueña).
▶ 6-dic (sesión 13e): POLÍTICAS LEGALES PUBLICADAS v1.0 (aprobadas por la dueña, ES) en PROD: privacidad, cookies, términos,
  términos de uso, envíos ($9.50 · gratis desde $100 · local/recogida gratis 20 mi Dover), cambios (dirección de devolución
  SOLO en privado al autorizar), reembolsos, garantía (pasa a quien recibe de regalo), contacto (sin dirección; WhatsApp
  +1 862 202 0454), promo IG (código 30 días). Negocio: MAFER STUDIO LLC · hola@ contacto y privacidad. Readiness: todo ✓ salvo
  ENVÍO (métodos inactivos hasta su OK). Si cambia tarifa/radio → publicar versión 1.1 de Envíos (las versiones son inmutables).
  Zona local configurable (migr. 20261213000049, TEST y PROD): radio 1–30 mi recalcula ZIPs (tabla zip_centroids, 380 ZIP ≤30 mi;
  10 mi=41, 20 mi=152), días disponibles (shipping_settings.local_days, para entrega y recogida, se muestran en el carrito) y
  mínimo opcional para domicilio gratis (local_delivery.min_subtotal_cents; checkout_start ya lo exige en servidor). Teléfono:
  Stripe ya lo pide (phone_number_collection). Correo entrante: Email Routing activo con reglas hola@/pedidos@/garantias@ y MX
  de Cloudflare; botón «Probar los buzones de la tienda» en Configuración (falta que la dueña confirme que llegan los 3).
  ⚠ CAN-SPAM: correos de MARKETING exigen dirección postal física (sirve PO Box / buzón virtual); los transaccionales no.
  Pendiente visual: lista de piezas del carrito queda tapada cuando el bloque de entrega crece (estilo global).
▶ 6-dic (sesión 13d): ENTREGA LOCAL GRATIS + RECOGIDA GRATIS a 20 millas de Dover, NJ (pedido de la dueña). Zona = 152 ZIP con
  centroide ≤20 mi en línea recta de 07801 (paquete npm zipcodes), editable en Envíos › Entrega local. Modo 'local' en checkout
  (exige ZIP de la zona → LOCAL_ZIP_OUTSIDE), Stripe pide dirección; si la dirección final queda fuera → alerta en el pedido.
  Local y recogida se marcan «entregado» sin etiqueta. Migr. 20261213000048 en TEST y PROD (métodos INACTIVOS en PROD hasta abrir).
  pickup_area PROD = «Dover, NJ».
▶ 6-dic (sesión 13c): ENVÍO TARIFA FIJA $9.50 (decisión de la dueña hasta poder recargar $20 en EasyPost). Envíos › «Cómo se
  cobra»: Tarifa fija (provider manual, etiqueta comprada por ella en usps.com y registrada en el pedido) o Calculada por USPS.
  Migr. 20261213000047 (shipping_quote_lookup → flat_cents) en TEST y PROD. PROD: standard manual $9.50, gratis desde $100,
  3–8 días, AÚN INACTIVO (se activa el día de abrir con su OK). Carrito: muestra $9.50 sin pedir ZIP + «te faltan $X para envío gratis».
▶ 6-dic (sesión 13b): dueña quiere ABRIR apenas esté todo listo (igual pedir su OK final antes de cambiar store_mode).
  Decidió: garantía de color TRANSFERIBLE a quien recibe el regalo · código IG 10% vale 30 días. Sin presupuesto para recargar
  $20 de EasyPost por ahora → usar clave de prueba EZTK para validar. USPS Ground Advantage 4 oz comercial (Notice 123, alza de
  temporada 4-oct-2026 a 17-ene-2027): zona 1 $7.33 … zona 8 $8.95; antes del alza $6.93–$8.40 (mismo precio hasta 15.99 oz).
  Readiness PROD: faltan shipping, legal (8 páginas), business (nombre legal, correo contacto/privacidad).
▶ 6-dic (sesión 13): ENVÍOS EASYPOST CONSTRUIDOS (pruebas OK; en PRODUCCIÓN los métodos siguen INACTIVOS → la clienta no ve cambios).
  Carrito: código postal → tarifa USPS Ground Advantage (cotizada en servidor, caché por ZIP3+peso+caja, tope mensual) o «Recoger
  gratis». El precio del envío lo fija la BD (checkout_start) con la cotización vigente; si el ZIP cambia en Stripe → alerta en el pedido.
  Panel: Pedido › Etiqueta USPS (tarifa real vs cobrado, confirmar y comprar, PDF, reembolso) · Pedidos › Etiquetas USPS (lote:
  cotizar, comprar con total en vivo, imprimir) · Configuración › Envíos (estado, origen, cajas, recogida, avanzado: consumo/tope/
  renovar tarifas). Webhook /api/easypost/webhook (firma HMAC) → enviado/entregado + correo; reembolsos → Contabilidad (cuenta 1020).
  Migración 20261213000046 aplicada en TEST y PROD. Revisor (3 rondas): usabilidad 28-30/40, craft 9-11/20 → NO pasa el gate;
  lo que falta es del estilo global del panel/tienda (movimiento, profundidad), pendiente como tarea aparte. Capturas: docs/capturas/envios/.
  FALTA (dueña): cuenta EasyPost plan sin mensualidad (confirmar precios antes de recargar) · EASYPOST_API_KEY y
  EASYPOST_WEBHOOK_SECRET como Secret en Cloudflare · webhook en EasyPost → https://maxlojewelry.com/api/easypost/webhook ·
  dirección de origen, medidas/peso reales de la caja, zona de recogida. Agente después: cotización real de prueba (sin comprar).
  NO comprar etiquetas reales ni abrir venta sin autorización.
▶ 6-dic (sesión 12c): CLAVES COMPLETAS en Cloudflare (STRIPE_SECRET_KEY, SUPABASE_SECRET_KEY, RESEND_API_KEY, STRIPE_WEBHOOK_SECRET,
  STORE_PREVIEW_TOKEN) + EMAIL_FROM ahora en wrangler vars (las publicaciones ya no la borran; verificado tras deploy).
  payments_ready=true · email_ready=true (correo de prueba recibido) · Email Routing activo (MX Cloudflare). store_mode=catalog.
  Pendiente para vender: envíos USPS calculado + recogida local, legales (5 datos), autorización de la dueña.
▶ 6-dic (sesión 12b): dueña reemplazó SUPABASE_SECRET_KEY por la de «dorata» y pulsó «Verificar conexión con Stripe» →
  «MODO REAL» (payments_ready=true; store_mode sigue «catalog», sin venta). Siguiente: Resend (RESEND_API_KEY + EMAIL_FROM),
  Email Routing para hola@/pedidos@, envíos USPS calculado + recogida local, legales, Guadalupe.
▶ 6-dic (sesión 12): ACCESO DE LA DUEÑA. Proyecto Supabase real = «dorata» (org «Quotronex»). Dueña mariafcuevas05@gmail.com
  creada en dorata → rol owner (user_roles), login + TOTP verificados (sesión aal2). Cuenta técnica qa-admin@dorata.test
  DESACTIVADA (sin rol, sin sesiones/tokens/MFA, baneada, contraseña aleatoria); no se borró porque 218 registros inmutables
  (costos, movimientos, compras) la citan como autora. Cloudflare: STRIPE_SECRET_KEY (clave restringida MAXLO-Cloudflare, 14
  permisos) + SUPABASE_SECRET_KEY presentes; falta confirmar que la de Supabase sea de «dorata» y botón «Verificar Stripe».
  Clave «maxlo» (agente) quedó expuesta en un nombre de secreto ya borrado; la dueña decidió mantenerla.
▶ 5-dic (sesión 11): ART-7347 FABRICADA ×1 (admin_fabricate, materiales descontados: herraje 7347 queda 0; stock pulsera 1;
  receta conservada). Sigue borrador hasta fotos. Webhook live we_1UjQ… habilitado + STRIPE_WEBHOOK_SECRET en Cloudflare ✓.
  Claves: guiar a la dueña UNA POR UNA en Cloudflare (orden: STRIPE_SECRET_KEY → SUPABASE_SECRET_KEY → RESEND_API_KEY+EMAIL_FROM).
  Dueña: SIN Sandbox ni compras de prueba (definitivo). Envíos: USPS Ground Advantage CALCULADO (no tarifa fija) + gratis ≥$100
  tras descuentos + recogida local → requiere API gratuita de USPS (developers.usps.com) + ZIP de origen + peso del paquete;
  recogida local: tipo nuevo (no existe). Legales: nombre MAFER STUDIO LLC / marca MAXLO e IG 10% próxima compra ya en borradores;
  faltan dirección registrada, dirección de devoluciones, garantía al regalo, vigencia del código IG, correo hola@ existe?
  Guadalupe rosada tejida = borrador ART-7472 ($89.99 NO aprobado; solo herraje mini 7472 en receta): faltan materiales y precio.
▶ 5-dic (sesión 10): últimos botones ovalados → 8px (contacto, verificar, banner CTA 6px, menú; panel: btnPrimary/btnSecondary
  rosado/contorno en todo el admin). Amazon 28-nov YA estaban (112-2721188 $47.61 · 112-1738553 $91.69): no se duplicaron.
  Pedido 2 tiene 24 cajas blancas $26.55 + 50 bolsas rosadas $25.23 (= «pendientes de clasificación» $51.79 ±1¢) y
  rosado $5.35 vs $5.34 (redondeo 1¢). Hilos: unidad = hilo de 1 pulsera, estimado $0.20 (rendimiento editable en
  Finanzas › Materiales). Papel Koala: $0.179/hoja. Receta ART-7347 guardada: costo $21.70. Falta: Fabricar 1 + fotos + publicar.
  Sets sin foto de cadena: 6411-7248 Cartier+trébol nácar negro · 6411-7358 Cartier+Clover mini negro · 6410-6323 cadena+avión.
▶ 5-dic (sesión 9) — PULSERAS ARTESANALES (módulo de recetas existente, sin duplicar):
  · ART-7347 (borrador existente) → «Pulsera corona con balines y neopreno negro» (se quitó «Rolex»: marca registrada).
    Precio $69.99 (historial guardado) · garantía ball_beads_4y · fichas ES/EN. Deploy de botones/bolsa verificado en vivo.
  · Costos registrados: herraje 7347 $11.6176 (stock 1) · 16×balín liso 4 mm 6370 $0.35294 · 8×diamantado 5 mm 7494
    $0.485294 · 8×neopreno negro 6 mm 6628 $0.044118 → $21.50 sin hilo. Hilo nylon negro: rollo $5.30 SIN rendimiento
    (cm por rollo) → la receta no se puede guardar (MATERIAL_YIELD_PENDING). Falta de la dueña: cm por pulsera y cm por rollo.
  · Después: guardar receta → Fabricar 1 (solo hay 1 herraje) → fotos → publicar (sincroniza Stripe si STRIPE_SECRET_KEY
    está en Cloudflare; si no, el agente sincroniza). Pulsera rosada Guadalupe: esperar materiales y precio.
▶ 5-dic (sesión 7) — AUDITORÍA DE GALERÍAS (97 fotos, 26 productos, revisadas una por una) — corregido en producción:
  · 7287 trébol Clover: quitadas 2 fotos de una flor de 6 cristales con centro abierto → movidas a 7266 «flor cristal rondel 0,6 cm»
    (borrador, sin publicar; foto en docs/capturas/fotos/7266-flor-cristal-rondel.jpg, falta OK de la dueña para publicarlo).
  · 6419-7477 cruz verde: quitada 1 foto de una cruz de cristal BLANCO (otro modelo, sin referencia en facturas;
    docs/capturas/fotos/cruz-cristal-blanco-sin-referencia.jpg, archivo sigue en Storage 0aadb157…/4093a48a…) y 2 duplicados exactos.
  · Resto de galerías: correctas (diseño, forma, color y tamaño coinciden).
▶ 5-dic (sesión 6) — CONTROLES DE SELECCIÓN Y FILTROS rediseñados (orden de la dueña, publicado directo):
  · Nuevo ShopToolbar: computadora = filtros compactos en una fila + «Ordenar por» desplegable; celular = botón «Filtrar»
    (hoja inferior) + menú «Ordenar por». Opciones radio 6px, borde fino, activa en rosado suave (nunca negro). ES/EN.
  · Mismo estilo en variantes (AddToCart), cantidades (carrito), idioma y Mi pedido. Sin scroll horizontal (probado 375/1440).
▶ 5-dic (sesión 5) — BANNER DE PORTADA nuevo (publicado): foto panorámica a todo el ancho, texto sobre la imagen con velo,
  título en Cormorant Garamond (excepción documentada en FICHA-ARTE), botón fino, filete dorado doble, carrusel con contador.
  · Migr. 45 (show_text, text_position, text_position_mobile) en prod y pruebas. Panel › Portada: tipo «con texto» o «solo imagen».
  · 2 banners activos con fotos reales de UNA pieza (IMG_4606 Singapur y IMG_4594 Caracol sostenidas): «Brilla a tu manera» y
    «Lista para regalar». Revisor visual: 31/40 · 14/20 (no llega al gate solo con el componente; sugiere evaluar la portada completa).
▶ 5-dic (sesión 4) — fotos de sets + galería carrusel (orden de la dueña, publicado directo):
  · 12 sets con foto de cadena real intercalada (dije→cadena→dije→cadena): Singapur 6401 = IMG_4605/06/07 ·
    Caracol 6403 = IMG_4593/94/95 · Cubanita 6419 = IMG_4599/4600/01 (subidas por el panel, orden por position).
  · ⚠ Sin foto de cadena: 6411-7248, 6411-7358 (Cartier 3x1 delgada) y 6410-6323. IMG_4608/09 es cadena de eslabón
    redondo uniforme (rolo), NO Cartier 3x1 → no se asignó; preguntar a la dueña si es la 6410.
  · ProductGallery nuevo (todas las fichas): foto grande object-contain, miniaturas (variante 400), flechas, deslizar,
    contador n/total, vista ampliada <dialog> con zoom al tocar, teclado ←/→, reduced-motion. Commit 9a73a42.
▶ 5-dic (noche, sesión 3) — PUBLICADO (build be7cfec3, commit HEAD de la rama) por orden directa de la dueña: rediseño, panel
  Configuración › Stripe, historial de precios, costos provisionales. Migr. 41 (banners) y 44 (source 'estimate') aplicadas en prod.
  · Verificado en vivo: inicio, cadenas con dije (15), aretes (10), pulseras (1), /en, vista rápida; fotos de categoría subidas.
  · Stripe Tax: activo en la cuenta (pago por uso), registro NJ desde 29-dic → tax_mode = stripe_tax en la base.
  · Envío estándar: gratis desde $100, 3–8 días hábiles (1–3 preparación + 2–5 transporte). INACTIVO: falta la tarifa fija <$100
    (cálculo en tiempo real exige Shippo/EasyPost = servicio no autorizado). Recogida local: no existe tipo «pickup» en el sistema.
  · Webhook Stripe producción we_1UjQjHPMXM3OxzdvRjA9e3e7 creado; su secreto se guardó directo en Cloudflare (STRIPE_WEBHOOK_SECRET).
  · ⚠ Cloudflare NO tiene STRIPE_SECRET_KEY, SUPABASE_SECRET_KEY ni RESEND_API_KEY (solo STORE_PREVIEW_TOKEN): la
    sincronización automática y el pago no pueden correr en el servidor real hasta que la dueña las cargue (formulario de Cloudflare).
  · Costos 6410/6443: fila nueva source='estimate' «PROVISIONAL»; total 49.999,99 COP conservado; historial intacto.
  · Legales: faltan 3 decisiones concretas (dirección de devolución, garantía transferible a quien recibe el regalo, vigencia del
    código Instagram) + datos de negocio en Panel › Configuración (nombre legal, correo de contacto y de privacidad, dirección).
  · React #418 (hidratación) en escritorio: no rompe nada; pendiente de revisar.
▶ 5-dic (noche, sesión 2) — CATÁLOGO REAL EN PRODUCCIÓN (datos en Supabase; código nuevo SIN publicar en Cloudflare):
  · Precios aprobados (MAXLO_precios_revisados.xlsx, columna Recomendado) en 31 SKU + historial (migr. 42 variant_price_history).
  · 4 sets recombinados (6411-7358, 6419-6452, 6419-6443, 6410-6323) con costo = suma de piezas; 7358 venía del viejo 6419-7358.
    ⚠ División provisional del set comprado 6410-6443: cadena 6410 = 40.000 COP, dije 6443 = 9.999,99 COP (confirmar con D'Lujo).
  · 7 pulseras artesanales como BORRADOR con receta pendiente, existencias 0, garantía 4 años (ball_beads_4y).
  · Fotos reales: 61 fotos en 26 productos (principal + secundarias, WebP 400/800/1600) por el flujo real del panel.
    Dudosas para la dueña: docs/capturas/fotos/fotos-dudosas.jpg (7262/7137, 7272/7273, verde redondo, trébol y San Benito puestos).
    Sin foto: 7266 (flor cristal rondel), 7262, 7137, 7272, 7273 → siguen en borrador.
  · Publicadas 26 piezas (15 cadenas con dije + 10 aretes + denario 7279), garantía 1 año. Tienda sigue en modo Catálogo: can_sell=false.
    No publicados: 7286 (dije reservado para regalar), 7280 (archivada), cadenas/dijes sueltos, pulseras artesanales.
  · Stripe PRODUCCIÓN (acct MAFER STUDIO LLC, livemode=true, la clave del formulario seguro es LIVE): migr. 43 stripe_products +
    stripe_prices; src/server/stripe-catalog.ts (id fijo maxlo_<uuid>, lookup_key por variante, precio nuevo + desactivar el viejo,
    archivar si se despublica, solo corre contra la base de producción). Panel › Configuración › Stripe (estado, IDs, último sync,
    error, Reintentar, Sincronizar todo). Autosync al guardar producto/fotos/precio/bolsa. 27 productos + 27 precios creados,
    2.ª corrida 27 «al día», 0 duplicados. Bolsa de regalo sin foto (la anterior tenía logo viejo). Cero cargos.
  · NO PUBLICADO el código (rediseño 7e0857a + panel Stripe + historial) porque el rediseño espera aprobación de capturas
    (docs/capturas/rediseno/). Antes de publicar: aplicar migr. 41 en prod.
  Bloqueantes de cobro real: impuestos (tax_mode=undecided → decisión de la dueña), legales sin aprobar, envíos (shipping_ready=false),
  modo tienda Catálogo. Cambio de precio en vivo aún no probado contra Stripe (no se alteraron precios aprobados; cubierto por pruebas).
▶ 5-dic (cierre) — PUBLICADO (build 6422cfb6, commit ae5d2a2), verificado en maxlojewelry.com iPhone+escritorio, 0 errores:
  · Contabilidad doble partida (migr. 36-37): Finanzas › Contabilidad con pestañas Estados (resultados, balance «Cuadra»,
    comprobación) · Diario · Asientos manuales (plantillas aporte/retiro/LLC/Stripe/impuesto) · Conciliación · Regalos
    (personal/promocional, nunca venta) · Con qué pagué · Libro de caja (se mantiene, no sustituye la contabilidad).
  · Aviso de cookies compacto: X = cierra sin opcionales, Aceptar todas / Solo esenciales iguales, Personalizar abre
    interruptores (apagados), selección guardada visible al reabrir, sin rastreadores antes del consentimiento.
  · Tienda bilingüe: ES predeterminado, EN en /en (selector ES/EN en pie y menú móvil). Catálogo, carrito, pago, Mi pedido,
    baja de correos y correos (migr. 38 locale) en inglés. Legales y políticas de garantía siguen solo en ES (sin cambios
    legales). Productos: textos EN por producto en Panel › Productos › «En inglés» (migr. 39); sin traducción sale ES.
  · Correos listan la bolsa de regalo. Admin QA solo en base de PRUEBAS (qa-admin@dorata.test, secretos en scratchpad).
  · Panel de la bolsa (Finanzas › Empaques, build 6af2c85c): precio, foto, textos ES/EN, ofrecer sí/no, costo $0.76,
    existencias (48–50 u), ganancia por bolsa y vendidas; bolsas visibles en el detalle del pedido.
  Siguiente: hreflang /en y sitemap en inglés; pulido de textos.
  Bloqueantes: ZIP de fotos · clave Stripe sk_test (Sandbox) · aprobación de legales · textos EN de cada producto.
▶ IDENTIDAD ROSA B+C APLICADA EN LOCAL (5-dic) — NO PUBLICADA: espera revisión de la dueña. Commits 29e5c89 + 8e6b723.
  Logo oficial nuevo (public/brand, original docs/marca) · tokens globals.css · src/lib/brand.ts (correos) · logo PNG para correos.
  Capturas: docs/capturas/rosa-aplicado/. Revisor-visual ronda 3: inicio 31/40·15/20 (copy 15/20), ficha 31/40·15/20 — NO llega
  al umbral 36/16. ⚠ Techo: faltan FOTOS REALES (ilustraciones de demo), WhatsApp de la dueña y certificado físico.
  Stripe Checkout: la API usada (2024-06-20) no permite colores por sesión → se configura en Stripe › Settings › Branding de la
  cuenta nueva (F3): fondo #FFFFFF, botón #111111, acento #F9BBD5, logo maxlo-logo-720.webp.
  Panel: misma paleta, sin adornos; .filete-doble retirado en todo el sitio.
▶ 5-dic (tarde) — PUBLICADO en producción el diseño rosa + Shantell/Nunito (build db7458bf, commit 2db9311). Verificado en maxlojewelry.com.
  HECHO SIN PUBLICAR (falta autorización de publicar): formulario /contacto + panel › Mensajes (migración 31 YA aplicada en prod y
  pruebas), Finanzas › Contabilidad (libro de caja mensual + CSV), enlace Contacto en el pie. Commits 229e57a, 5c976da.
  WhatsApp de la tienda +18622020454 guardado en store_settings (prod y pruebas) por pedido de la dueña.
  ⚠ STRIPE: la clave guardada en el formulario seguro (api.stripe.com, cuenta acct_1Uj5V5PMXM3Oxzdv MAFER STUDIO LLC) es LIVE.
  NO usarla. Falta clave de un Sandbox (sk_test_). Fotos D'Lujo: en la Mac (~/Downloads/maxlo) → sin carpeta compartida aún.
  Legales: paquete para aprobar en docs/legales/REVISION-DUENA.md.
▶ 5-dic (noche) — PUBLICADO (build 0e2787bf, commit 175811b): catálogo Todas las joyas · Collares con dije · Pulseras · Aretes
  (migraciones 32+33 en prod y pruebas; cadenas/dijes ocultos sin borrar costos ni inventario; topitos → Aretes con etiqueta).
  Filtro «tipo» por etiquetas (tejida, neopreno, balineria, oro-laminado, topitos, artesanal) + insignia «Artesanal».
  Redirecciones 301 de categorías viejas. Pie: Tienda/Ayuda/Legal/Redes + MAFER STUDIO LLC; ayuda y legales solo si están
  publicadas (FAQ y Cuidado creadas como borrador). Redes @maxlojewelry (IG+TikTok) en prod. Botón chat se oculta sobre el pie.
  Onda decorativa ya no toca el logo. También quedan publicados /contacto, Mensajes y Contabilidad.
  Validado: crawl iPhone local y prod sin 404; clics de menú, pie, filtros y redirecciones OK.
  PENDIENTE: dueña debe clasificar las 2 pulseras reales (tipo / artesanal / oro laminado). Inglés: no activado (falta en.json).
▶ 5-dic (madrugada 6) — PUBLICADO (build 94f8fa0b, commit f743b7a): textos nuevos ES (Brilla a tu manera, Encuentra tu estilo,
  Belleza que inspira confianza, La experiencia MAXLO, Un mundo de inspiración y brillo), sección Regalos y Pulseras
  artesanales en el inicio; explicación del oro laminado movida a Preguntas frecuentes (BORRADOR en prod, sin publicar).
  Bolsa de regalo MAXLO-GIFT-BAG: migración 34 en prod y pruebas (store_addons, order_addons, checkouts/orders.addons_cents,
  checkout_start/complete, finanzas COGS, order_email_data). $2.99, máx. 1 por joya, nunca preseleccionada, vinculada al
  material «Bolsa rosada de regalo» (50 u, factura Amazon 112-1738553-9525053 → NO se duplicó la inversión).
  ⚠ Costo: la factura dice $25.23 ($0.5046/u); la dueña dijo $38 ($0.76/u) → preguntar si hubo otra compra (lazos).
  Inglés: src/messages/en.json completo (gold-layered, nunca "gold-filled"), NO activado: productos y garantías solo
  existen en español en la base → saldría mezclado. Activar /en cuando haya traducciones aprobadas.
  Falta: panel de la bolsa (precio/foto/costo/stock), bolsas en correos y detalle de pedido, contabilidad doble partida.
▶ TIPOGRAFÍA OFICIAL APROBADA (5-dic): Shantell Sans 600 (títulos, categorías, banners, nombres de producto) + Nunito
  (texto, precios 800, botones, menús, formularios). src/lib/fonts.ts · tokens en globals.css (escala hero/h1/h2/title/body/small/label)
  · correos: EMAIL_FONTS en lib/brand.ts · manual docs/marca/MANUAL-IDENTIDAD.md. Reglas: nunca font-medium sobre font-display
  (queda 500), nunca MAYÚSCULAS en Shantell, ejes INFM/BNCE en 0. Arreglos del revisor aplicados (grosor 600, categorías 14px
  ink, botones secundarios borde ink 1.5px, chips píldora, onda del pie, aire antes de novedades). Capturas:
  docs/capturas/tipografia-shantell/. NO PUBLICADO: espera revisión de la dueña. BFC Autumn Harvest descartada (licencia).
▶ ENTORNO DE PRUEBAS LISTO: maxlo-pruebas (dedxtahpsnpdttvumnww) con 30 migraciones + seed + supabase/test-env/seed-pruebas.sql
  (ficticio). Separación documentada en supabase/test-env/README.md. Tienda local apuntando a pruebas: OK (NODE_USE_ENV_PROXY=1).
  Admin de pruebas admin-pruebas@example.com (clave y secreto MFA solo en el scratchpad de la sesión; datos ficticios).
  Recorrido del panel OK: docs/capturas/pruebas-panel/ (inicio, pedidos, garantías, clientas, cupones IG, finanzas,
  inventario). Arreglos: CSP con 'unsafe-eval' SOLO en desarrollo (sin eso los formularios no funcionaban en local),
  mensaje de Finanzas con inversión inicial 0, sin adorno dorado bajo títulos del panel, seed con campaña instagram_ugc.

Plan aprobado el 5-dic: todas las decisiones están en **docs/09-DECISIONES-Y-PLAN-5DIC.md** (cosa juzgada, no volver a preguntar).
FASE 1 HECHA (5-dic) — migraciones 29 y 30 aplicadas en Supabase; 82 pruebas SQL + 93 unitarias:
- Panel **Clientas** (/admin/clientes): búsqueda (admin_customer_list), ficha con pedidos, gasto, reclamos, notas,
  edición, cupones IG y «Borrar datos personales» (anonymize_customer, confirmación BORRAR).
- Panel **Garantías** (/admin/garantias): bandeja Nuevos/En curso/Cerrados, buscador por n.º, plazos 2 días hábiles
  (respuesta) y 15 días hábiles desde la llegada de la pieza (admin_claim_piece_received), fotos con URL firmada,
  decisión (admin_update_claim), historial.
- Pedido: «Certificados físicos» (issue_certificates, solo registro; sin verificación pública) y «Cambios y
  devoluciones» (return_requests: 14 días, aretes/topitos excluidos por cambio de opinión, reembolso en 5 días hábiles,
  ligado al reembolso existente).
- Descuentos › **Promoción Instagram** (/admin/descuentos/instagram): códigos IG-XXXXXX 10 %, un uso, Instagram,
  clienta opcional, vencimiento opcional, entregado/usado, activar/desactivar, copiar código/mensaje, resultados de
  campaña (admin_campaign_stats). Los códigos de campaña no salen en la lista general.
- Hilo y neopreno: 30 días (warranty_policies.duration_days) visibles en la ficha de producto.
⛔ DECISIÓN VIGENTE (5-dic, cambio de la dueña, docs/09 «Lanzamiento y publicación»): la tienda está ABIERTA en modo
«Catálogo» en maxlojewelry.com (Fase 1 publicada, build Cloudflare a77566ba, commit 24a2cb3). «MUY PRONTO» NO SE VUELVE
A ACTIVAR (opción retirada del panel y rechazada en el servidor; banner de lanzamiento desactivado). Google indexa;
/admin privado (login+MFA, noindex). Legales en borrador = 404 y sin enlaces hasta que la dueña apruebe cada texto ES.
PAGOS REALES APAGADOS (can_sell=false, sin carrito) hasta Stripe (F3) + legales aprobados (F2) + contabilidad 4A.
⚠ La tienda muestra 0 piezas: los 51 productos están en borrador sin fotos ni precio de venta. La dueña los activa
desde Panel › Productos (precios propuestos en Finanzas necesitan su aprobación; no se inventan).
Planes gratuitos se mantienen; avisar antes de contratar cualquier cosa. Radar: se mantiene, comisión por verificar.
FASE 2 EN CURSO (5-dic): 10 borradores ES en docs/legales/es y cargados en Panel › Configuración › Legal SIN publicar
(página nueva «promocion-instagram», kind other, fuera del pie). Para que se vean: publicar versión con estado «Aprobado»
(si no, siguen ocultas). Pendientes de la dueña: dirección registrada (en el panel), regalo y garantía, dirección de
devolución, WhatsApp, vigencia de cupones IG. Inglés: se traduce del texto aprobado.
Entorno de pruebas: proyecto Supabase gratis «maxlo-pruebas» CREADO con autorización de la dueña (ref dedxtahpsnpdttvumnww).
Siguiente acción: migraciones + datos falsos, app local apuntando
ahí, pruebas de los 8 puntos y capturas llenas → revisor-visual hasta 36/40 y 16/20.
Pendiente visual: pantallas llenas del panel posventa solo se pueden ver con el primer pedido real/de prueba
(la base real está vacía y no se cargan datos falsos). Filtros/orden en Clientas cuando haya >10.

## Qué es (3 líneas)
Tienda online propia de accesorios en oro laminado 18K, marca D'ORATA (empresa legal futura: Mafer Studio LLC).
Mercado: EE. UU., español (inglés después), USD, móvil primero. Venta web + manual (IG/TikTok/WhatsApp/persona).
Stack: Next.js 15 en Cloudflare Workers (OpenNext) · Supabase · Stripe Checkout (fase 4). Panel privado (fase 3).

## Infraestructura real
- Supabase: proyecto "dorata" (ref rsjbhvlfqlpqethplawp, us-east-1, org Quotronex). Migraciones 1–10 aplicadas
  vía MCP; seed aplicado; newsletter_enabled=true; redes @dorata18k (⚠ confirmar que existen las cuentas).
- Modo actual en la base: catalog (5-dic). Banner de lanzamiento desactivado. «Muy pronto» retirado.
- Entorno de trabajo "dorata" (cloud) con acceso a rsjbhvlfqlpqethplawp.supabase.co. Node necesita
  NODE_USE_ENV_PROXY=1 en este entorno (solo desarrollo).
- ⚠ En el entorno "Default" quedó guardada una credencial inválida para api.supabase.com (no era token sbp_):
  la dueña puede borrarla en Configuración del entorno → Network secrets.
- Cloudflare: pendiente cuenta/dominio/secretos de la dueña (guía docs/08-DESPLIEGUE-CLOUDFLARE.md).

## Ubicación en el repo
`dorata/` dentro del repo SolWave (la raíz es otro proyecto: Solwave). Recomendado: repo propio antes de la fase 7.
⚠ GitHub: push bloqueado (403, falta permiso de la app de Claude en el repo). Commits locales en la rama
`claude/dorata-ecommerce-platform-qu0ubx`; reintentar push en cada hito.

## Decisiones confirmadas por la dueña
- Dirección visual: mezcla A+B (hero oscuro B, luego marfil/crema, categorías circulares A, alternar oscuro/claro).
- Zona horaria oficial: America/New_York. Lanzamiento: 2-dic-2026.
- Banner: "✦ LANZAMIENTO D'ORATA · 02.12.26 · MUY PRONTO ✦" + "Faltan {countdown}" → a las 00:00 NY del 2-dic
  cambia solo a "✦ D'ORATA YA ESTÁ DISPONIBLE · COMPRA AHORA ✦" (sin fecha fin; ella lo reemplaza en el panel).
- Estado de tienda controlable sin código: Próximamente / Tienda activa / Mantenimiento (+ apertura programable live_at).
  Arranca en Próximamente. Si el 2-dic está lista y probada → Tienda activa; si no → sigue Próximamente.

## Decisiones técnicas (detalle en docs/01-ARQUITECTURA.md y docs/07-FASE-1.md)
- Next.js 15.5 App Router + TS estricto + Tailwind v4 + next-intl (es sin prefijo) + OpenNext/Workers.
- Supabase: 70 tablas con RLS, funciones de inventario, banner (current_announcement), modo (effective_store_mode),
  políticas versionadas, consentimiento, privacidad, subscribe_marketing. Pruebas: 23/23.
- Fase 1 usa repositorio con fuente DEMO (mismas firmas); banner, modo, versión de cookies e integraciones ya leen
  Supabase cuando hay variables. Fase 2 reemplaza catálogo/ajustes/políticas por Supabase.
- Middleware: modo de tienda (caché 30 s) + vista previa privada `?vista_previa=TOKEN` (hash, cookie httpOnly 12 h).
- htmlLimitedBots=/.*/ para que 404/308 sean reales (sin streaming de metadatos). Sin loading.tsx a nivel de grupo.
- Tienda sin librerías de animación (CSS); nunca ocultar contenido con animación de scroll.
- Íconos: Lucide + íconos propios de redes (Lucide v1 no trae marcas).
- Radios: 4px contenedores · píldora botones/chips/inputs/círculos. Escala tipográfica 56/36/32/28/20/15/13/12.

## Dirección de arte
- FICHA-ARTE.md: aprobada (A+B). Par: Bodoni Moda + Manrope. Dispositivo: filete dorado doble + anillo dorado.
- Registro anti-repetición: Solwave usó Playfair + DM Sans (vetadas). D'ORATA: Bodoni Moda + Manrope.

## Avatar
- FICHA-AVATAR.md: BORRADOR pendiente de aprobación (campos [validar]).

## Fases
- [x] 0 · Definición: arquitectura, esquema BD, flujos, propuesta visual, banner, legal/privacidad
- [x] 1 · Base: scaffold, tokens, layout, navegación, banner, cookies, footer legal, home, catálogo, producto,
        carrito local, Próximamente/Mantenimiento, lista de espera (revisión visual: ver abajo)
- [x] 2 · Supabase real: base, repositorio, admin RPCs (categorías/productos/fotos), garantías por componente,
        políticas públicas, lista de espera (función), fotos WebP, preparación Cloudflare.
        Pendiente de fase 2: búsqueda en la tienda; verificación en vivo tras el despliegue.
- [~] 3 · Panel: acceso con contraseña + verificación en dos pasos (TOTP) y roles · Dashboard · Configuración
        (modo de tienda con apertura programada, contacto/redes/empaque, tasa COP, barra de anuncios con vista previa,
        envíos, garantías, políticas versionadas) · Categorías · Productos · Inventario. Falta: Colecciones.
- [ ] 4 · Carrito → Stripe Checkout, impuestos, envíos
- [ ] 5 · Pedidos, clientes, garantías, certificados, emails, solicitudes de privacidad
- [ ] 6 · Finanzas, calculadora de precio, estudio de mercado, analítica
- [ ] 7 · SEO completo, auditoría de seguridad (27/61), testing e2e, deploy, lanzamiento

## Revisión visual (subagente revisor-visual, gate ≥36/40 y ≥16/20)
- Ronda 1: home 27/40·11/20·copy 11/20 · Próximamente 29/40·12/20 · producto 28/40·13/20 → corregidos radios,
  primera vista, copy con dolor, WhatsApp falso, foto por variante, deshacer, garantía sin salida, escala tipográfica.
- Ronda 2: Próximamente 32/40·14/20 · producto 29/40·14/20 · home invalidada por .reveal (contenido oculto) → quitado.
- Ronda 3: home 29/40·13/20·copy 14/20 · Próximamente 33/40·15/20·copy 14/20 · producto 33/40·15/20.
  Después se aplicaron sus últimos ajustes (1 acción en hero, filete en hero, cards alineadas, entrada suave sin
  ocultar, subtítulo corto, garantía sin definir como línea simple, variante agotada no seleccionable) — NO
  re-puntuados. GATE NO SUPERADO. Lo que falta según el revisor depende sobre todo de la dueña: fotos reales,
  datos de envío/devoluciones, beneficio de la lista de espera, garantía de pulseras de hilo/sets, fecha del
  banner; y búsqueda (fase 2).
- ⚠ La regla de radios de FICHA-ARTE.md (4px contenedores · píldora en botones/chips/inputs) se precisó durante la
  revisión: pendiente de que la dueña la confirme.

## Pendiente / preguntas para la dueña
- Número de WhatsApp (sin él no se muestra el botón), correo de contacto, Facebook si existe; confirmar @dorata18k.
- Logo oficial (SVG/PNG) y fotos reales de producto.
- Envíos: tarifas, plazos, umbral de envío gratis; política de devoluciones (para la línea de confianza y checkout).
- ¿Beneficio por unirse a la lista de espera? (acceso anticipado / precio fundadora) — no se inventa.
- Fecha "02.12.26": en EE. UU. puede leerse 12 de febrero. Sugerencia: "2 DE DICIEMBRE". Editable en el panel.
- Garantía de pulseras de hilo con balines y de los sets (hoy sin garantía asignada).
- ¿Las piezas se envían en estuche? (se quitó esa afirmación hasta confirmarlo).
- Aprobar FICHA-AVATAR.md. Revisión legal (docs/05 §9). Cuenta Stripe (fase 4). Dominio en Cloudflare (fase 7).
- Antes del 2-dic: crear proyecto Supabase, aplicar migraciones, desplegar en Cloudflare (sin esto, Próximamente
  y la lista de espera no están en internet).

## Catálogo real (factura DLUJO Joyería DLJ-1202, 25-nov-2026) — supabase/imports/2026-11-26_factura_DLJ-1202.sql
- Importado SOLO lo terminado, todo en BORRADOR y sin precio de venta (lo define la dueña). Costo = total neto / unidades
  (incluye IVA 19% y 50% de descuento), en COP, tasa a USD PENDIENTE (no se inventa; al guardar la tasa en Configuración
  se convierten solos los costos pendientes). Proveedor creado. Piezas terminadas ≈ $1.292.500 COP; insumos ≈ $1.247.500.
- Aretes 13 (incluye set candongas 2 pares → marcado "revisar"), Pulsera 1 ("P tipo trébol 18+5 cm" → "revisar"),
  2 sets ya armados por el proveedor (San Benito, Guadalupe → "revisar"), 13 cadenas sueltas = 13 sets "cadena + dije por
  asignar" (⚠ la dueña habló de 12; la factura suma 13: 1+3 caracol, 3 cubanita, 3 cart 3x1, 3 singapur), 12 dijes en la
  categoría oculta "Dijes" reservados para sets (no se venden solos).
- NO importado (insumos): balines, neoprenos, bolas de neopreno, herrajes (ítems 1-13, 19-25).
- Material vacío a propósito (la factura no dice "oro laminado 18K"): confirmar con la dueña.
- Visibles en la tienda: solo Pulseras, Cadenas y Aretes.
- Sets: products.kit_role (set_base/set_component) + set_pendant_product_id; la BD impide publicar un set sin dije, vender
  un dije solo o usar un dije en dos sets. Pendiente fase 5: al vender un set, descontar también el dije.

## Despliegue Cloudflare — sin D1
- La tienda NO usa D1: todo dato vive en Supabase; el código no usa env.DB. wrangler.jsonc sin d1_databases
  (verificado con `wrangler deploy --dry-run`: solo ASSETS + 3 variables públicas).
- Error 10181 (binding DB "mafer-studio-db" con id 0000…): viene de una configuración de Cloudflare ajena al repo
  (root directory vacío o rama main sin la tienda → Cloudflare genera su propio wrangler). Pasos en docs/08.
  La cuenta tiene 1 Worker ("mafer-studio") y 0 bases D1 (verificado con el conector). wrangler.jsonc ahora usa
  name = "mafer-studio" para no crear otro Worker.
  ⚠ Pendiente: en Cloudflare › mafer-studio › Settings › Build: Root directory = dorata y rama de producción con la tienda.
  El token guardado para api.cloudflare.com es inválido ("Invalid API Token"): la dueña puede crear uno nuevo
  ("Edit Cloudflare Workers") y volver a cargarlo, o hacer esos 2 ajustes ella misma.

## Revisión visual del panel (gate 36/40 · 16/20) — SUPERADO (26-nov)
10/10 pantallas LISTAS tras 16 rondas del subagente revisor-visual (capturas docs/capturas/fase3/r16-*):
Configuración 37·16 · Barra de anuncios 36·16 · Categorías 37·16 · Editor categoría 37·16 · Productos 36·16 ·
Set cadena+dije 36·16 · Editor producto 37·17 · Inventario 36·16 · Colecciones 36·16 · Descuento 37·16.
Pendientes no bloqueantes: foto de prueba de "Cadena Singapur" (se borra con los datos QA); enlace "N listos para
publicar" bajo el título de Productos.

## Panel — decisiones técnicas (fase 3)
- Rutas /admin/* con su propio layout; middleware exige sesión; has_role exige aal2 (MFA) en la BD.
- Escrituras por funciones seguras (admin_save_campaign, admin_upsert_category/product, media, adjust_inventory)
  o tablas con RLS por rol. Costos y márgenes solo admin/dueña (staff no los ve).
- Patrones compartidos: ActionForm/SaveBar con aviso de cambios sin guardar (beforeunload + enlaces), Ctrl/Cmd+S,
  Card plegable, DateTimeField (fecha en español + zona en palabras), CountUp, loading/error por sección.
- Prohibido <form> dentro de <form> (rompe hidratación): mini-formularios usan collectFields().
- Fotos: WebP 400/800/1600 en el navegador → Storage → admin_register_media; al borrar se limpian archivos.
- Usuario QA (qa-admin@dorata.test, rol owner) y producto de prueba "Cadena Singapur" (SKUs QA-…) en la base real:
  BORRAR antes del lanzamiento. Token de vista previa local solo en .env.local (no es el de producción).

## Problemas conocidos
- Mantenimiento responde 200 + noindex (no 503); aceptable, revisar en fase 7.
- CSP con nonce pendiente (fase 7). Rate limit en memoria por instancia; en producción se suma regla WAF.

## Analítica propia (fase 6 adelantada, aprobada 26-nov) — HECHA (29-nov)
- Migración 12 (sesiones/eventos/carritos/resumen diario, RLS, RPC anon validadas, cron 5 min abandono + purga diaria), `/api/t`, `/api/cart`, tracker cliente, tarjeta en Configuración, pantalla `/admin/analitica`.
- Decisiones: carrito = esencial (siempre, id aleatorio, precios del servidor); visitas SOLO con consentimiento y sin GPC/DNT; bots descartados; sin IP ni user-agent crudo; país/estado de Cloudflare; abandono 60 min y sesión 30 min (configurables); 90 días de detalle → resumen; recuperación por email solo preparada.
- Pantalla: período en URL (?p,&o), comparación contra el mismo tramo del período anterior, aviso de "poca base", barras = % del total, secciones plegables.
- Verificado e2e (26–29 nov): aceptar → visita+eventos+carrito con sesión; rechazar → solo carrito; GPC → nada; origen ajeno 403; abandono a los 61 min; cron activo. Datos de prueba BORRADOS de la base real (29-nov) y "Cadena Singapur" QA devuelta a borrador.
- Revisión visual: 12 rondas, mejor 32/40 · 15/20 (última 31/40 · 15/20). NO alcanzó el gate (36/16); los defectos restantes son de pulido y los revisores alternan criterios. Pendiente decisión de la dueña.
- Hallazgo: `loading.tsx` en páginas que filtran por parámetros de URL bloquea la navegación en producción (Next 15.5). Quitado en analítica, productos e inventario; no volver a ponerlo ahí.

## Cambio de nombre (3-dic, pedido por la dueña): Mariafer Joyería → **Maxlo** · "Oro laminado 18K"
- Logo vigente (4-dic, cambiado por la dueña): corona + MAXLO + estrella + ORO LAMINADO 18K. Fondo quitado → `public/brand/maxlo-logo-360/720.webp`, SIEMPRE completo (sin recortes) en tienda, panel, login, Próximamente y Mantenimiento (`src/components/brand/Logo.tsx`). El logo anterior (círculo) quedó retirado.
- Cambiado en código, textos, base real (migración 19: textos guardados + valores por defecto), seed y pruebas. Prefijo de pedidos MF → MX (no había pedidos). Prueba automática `tests/unit/brand.test.ts` impide que vuelva "Mariafer"/"D'ORATA".
- NO cambiado a propósito: historial de auditoría y enlace de Instagram @mariafer_joyeria (esperando la cuenta nueva de la dueña). Pendiente confirmar razón social legal.

## Cambio de nombre anterior (29-nov): D'ORATA → Mariafer Joyería · "Joyería | Oro laminado 18K"
- Hecho: logo provisional (MARIAFER + JOYERÍA · ORO LAMINADO 18K), títulos, textos, banner de lanzamiento, garantía, cookies, WhatsApp, Google/JSON-LD, panel; base real + seed + migración 13 (valores por defecto).
- Se mantienen a propósito los identificadores técnicos internos `dorata_*` (carrito, consentimiento, vista previa) para no borrar datos de navegadores.
- Instagram actualizado a @mariafer_joyeria (29-nov). TikTok quitado de la tienda por pedido de la dueña (sin cuenta aún). Pendiente de la dueña:, dominio (fallback del código: mariaferjoyeria.com, NO comprado), logo oficial, confirmar fecha de lanzamiento 2-dic.


## Plan aprobado (29-nov → 3-dic) — fases y decisiones de la dueña
- Orden: F1 correcciones/seguridad → F2 costos y precios → F3 ventas manuales → F4 certificados y garantías → F5 checkout Stripe (prueba) → F6 administración → F7 lanzamiento.
- Decisiones: auth con Supabase (sin Clerk); impuestos se definen después (tax_mode 'undecided'); dominio se compra antes de los correos; SIN fecha obligatoria de lanzamiento (apertura manual con requisitos).
- Ideas tomadas de davos-oficial.vercel.app (aprobadas todas, 3-dic): respuestas listas a objeciones para IG/WhatsApp con precio mínimo (F2–F3); vista previa del certificado (F4); carta de la fundadora, comparación "dorado común vs oro laminado 18K Mariafer" y guía de cuidado gratis a cambio del correo (F7). Textos de la carta/guía: de la dueña. Nada de urgencia falsa ("cupos").
- F1 estado (3-dic): implementada y probada (migraciones 14–18 aplicadas, 50 pruebas unitarias, 38 SQL, 0 vulnerabilidades, CSP sin violaciones). Revisión visual final NO alcanzó el gate: Inicio 28/40·14/20, Próximamente 30·15, Ficha catálogo 28·13, Estado de tienda 29·13, Analíticas (vacía) 31·14. Pendientes visuales anotados en el informe de F1 (muchos dependen de fotos reales y logo definitivo). Informe entregado; espera aprobación de la dueña para F2.
- Pendientes de la dueña detectados en F1: SUPABASE_SECRET_KEY no configurada (la lista de espera no guarda altas), claves de Turnstile (gratis en Cloudflare), activar "protección de contraseñas filtradas" en Supabase, logo definitivo. Red: se permitió davos-oficial.vercel.app (solo para ver la referencia).
- F2 estado (3-dic): COSTOS Y PRECIOS implementado. Migración 20 aplicada (compras con tasa real, gastos repartidos por valor/unidades, compras confirmadas congeladas + correcciones con motivo, materiales, recetas de pulsera, márgenes min≤comp≤rec≤prem, referencias de mercado con clase de material y "comparable" solo oro laminado/gold filled). DLJ-1202 migrada como BORRADOR sin tasa (41 líneas, 1.292.500 COP). Panel › Finanzas: Resumen, Precios (+ficha por pieza con 3 precios + mínimo para negociar), Compras, Materiales, Mercado, Ajustes. La tasa global de Configuración se quitó. 59 unitarias + 44 SQL OK. e2e no destructivo (borrador creado→vista previa US$12.00→eliminado).
- Hallazgo F2: la red del entorno de pruebas cambia de IP entre pedir y verificar el código MFA (Supabase responde mfa_ip_address_mismatch). La app ahora reintenta sola y, si falla, dice "Tu conexión cambió…" en vez de "Código incorrecto" (también protege a la dueña al pasar de wifi a datos).
- Investigación de mercado EE. UU.: NO hecha. Buscadores solo dan resúmenes (no se guardan precios sin abrir la página); se habilitaron en la red digalan.com, luxususa.net, kuania.com, www.walmart.com, www.ebay.com, pero los permisos de esta sesión bloquearon abrirlas. Hallazgo preliminar (sin verificar): mucho "oro laminado" en EE. UU. se vende al por mayor (Kuania) o en marketplaces a US$10–25 el par de topos. 0 referencias guardadas.
- CHECKPOINT F2 (3-dic): ronda 3 de ajustes visuales hecha (Resumen, Ficha de precio, Compra: tasa faltante primero, líneas compactas paginadas de 10, diálogo eliminar en rojo, desplegables con flecha). Revisor ronda 2: Resumen 30·13, Ficha 28·12, Compra 27·12 → ronda 3 pendiente. Investigación de mercado EE. UU. bloqueada por permisos de red (no se inventó ninguna referencia). Siguiente: revisor ronda 3 → informe F2 → pedir OK para F3.
- F2 (4-dic): la dueña confirmó tasa 3.400 y envió facturas reales DLJ-15046 + cambio DLJ-15304 (DLJ-1202 era cotización). Conciliación en docs/finanzas/conciliacion-DLJ-15046.html (cuadra a US$747,06; dif. cambio 499,54 COP sin asignar; redondeo factura 0,07 COP). Pendiente su aprobación + 5 decisiones (Guadalupe, denario, candongas, SKU MX-, estuches) ANTES de tocar la BD. Precios del PDF = propuestos. Arreglado: la tasa '3.950' se leía 3,95 (ahora parseFxRate + rango 1000–10000).
- Datos que solo tiene la dueña (F2): tasa real y gastos de importación de DLJ-1202, márgenes, valor de su hora, insumos de pulseras (líneas de la factura ≈1.247.500 COP no disponibles).
- F2.6 (4-dic, aprobado por la dueña): SKU = referencia D'Lujo sin prefijos (único por proveedor); sets = referencias de sus piezas unidas (6403-7358…); código interno automático P00000. Conjuntos con piezas reales (armar descuenta las piezas y el costo es la suma). Ajustes de compra (devolución, diferencia de cambio, material no usado 15.000 COP de estuches, redondeo). Empaques por tipo y producto; publicidad sin definir (ganancia "hasta"); garantía 5 % y lanzamiento 10 % configurables. Ganancia en 6 niveles; dato pendiente nunca = $0. DLJ-1202 (cotización) eliminada. Sets a costo suman US$274,20 vs 274,26 de la conciliación (redondeo por pieza). Producto de prueba QA-CAD-SING archivado (no es mercancía).
- F2.7 (5-dic): compras Amazon 112-1738553-9525053 (US$91,69) y 112-2721188-5265849 (US$47,61) del 28-nov registradas en dólares; impuestos y descuento repartidos por valor y redondeados a centavos (resto mayor): cuadran exacto. Inversión acumulada US$886,36 (D'Lujo 747,06 + Amazon 139,30). Migración 22: materiales con categoría (empaques y presentación / materia prima pulseras / herramientas), unidad de compra vs de uso y RENDIMIENTO (vacío = pendiente: sin costo por cm/tarjeta y sin consumo), existencias por movimientos inmutables, uso suelto, ajuste por conteo, fabricar desde receta (descuenta materiales y suma la pulsera) y preparar pedidos (descuenta empaque). Herramientas (telar, 24 contenedores) aparte: no entran en recetas; vida útil opcional. Cajas y bolsas ligadas a sus materiales (costo con impuesto: US$1,1063 y US$0,5046). Cada hilo/vinilo/cinta se registró como 1 rollo (confirmar con la dueña). Pendiente de la dueña: largo de cada hilo, tarjetas por hoja, rendimiento del vinilo y la cinta, costo de certificados/tarjetas/stickers/envío, % publicidad. Carga en docs/finanzas/carga-amazon-2026-11-28.sql. 53 pruebas SQL + 67 unitarias OK.
- F2.8 entrega 1 (6-dic, plan de 3 entregas aprobado): migración 23. Inversión INICIAL vs ADICIONAL congelada al confirmar cada compra (inicial cerrada al aplicar = US$886,36: D'Lujo 747,06 · empaques 89,57 · hilos 25,85 · herramientas 23,88); compras nuevas = adicional. Gastos operativos (tabla `expenses` existente, ahora con categorías por código, proveedor, factura, moneda + tasa propia congelada, método de pago, comprobante en bucket privado, anular/deshacer sin borrar, aviso anti-duplicado contra Compras y otros gastos). Publicidad = suma de sus gastos (columna spend_usd eliminada, 0 campañas; % de publicidad quitado de la UI — falta sacarlo del cálculo por pieza en la entrega 3). Reserva de garantías: snapshot por pedido (orders.warranty_reserve_cents, se llenará en F3) − gastos "Garantías atendidas". `admin_finance_overview()`: ventas, bruta, neta, recuperado (sin restar otra vez el costo de inversión), disponible para reinvertir. Resumen rediseñado (4 tarjetas). 58 SQL + 70 unitarias OK. Pruebas solo en BD local desechable (nada de prueba en la base real).
- F3 (anotado por pedido de la dueña): ventas manuales por canal (in_person/instagram/whatsapp/web/other ya existen en el enum) usando el MISMO inventario y la reserva de stock existente; al cobrar, congelar warranty_reserve_cents y cerrar automáticamente la inversión inicial si aún estuviera abierta.
- PRUEBA PRIVADA PUBLICADA (4-dic): Vercel gratis, equipo quotronex, proyecto `maxlo-tienda` (sin conexión Git: la cuenta de Vercel es GitHub Mafe0520 y el repo es de nandapareja25-lab → cada actualización se publica a mano con create_deployment gitSource rama claude/dorata-ecommerce-platform-qu0ubx, root `dorata`). URL https://maxlo-tienda.vercel.app (modo Próximamente). Variables: URL + clave publicable Supabase, locale, STORE_PREVIEW_TOKEN (sensible, solo en Vercel). Sin SUPABASE_SECRET_KEY (lista de espera no guarda), Stripe apagado, productos en borrador. Comprobado: Próximamente responde y /admin/login carga (no se probó un inicio de sesión completo en producción).
- 4-dic-2026 · Identidad luminosa aplicada (marfil/marrón/dorado, sin negro) en tienda y panel. Finanzas y tienda: 4 rondas de revisor-visual. Últimas notas: Resumen 31/40·15/20, Gastos 31·15, Publicidad 30·14, Próximamente 29·14 (copy 14), Inicio 27·13 (copy 13) — AÚN BAJO EL GATE (36/16). Para la tienda faltan cosas que solo da la dueña: fotos reales de piezas, FICHA-AVATAR aprobada y confirmar el Instagram oficial (hoy @mariafer_joyeria). Lista de espera en Vercel: falta que la dueña cree SUPABASE_SECRET_KEY en Vercel (no se pide en chat). Vercel Hobby = solo uso no comercial; antes de vender: Pro (US$20/mes) o Cloudflare (repo ya preparado). Auto-deploy: requiere reconectar el login GitHub de Vercel a la cuenta dueña del repo.

## PLAN DE LANZAMIENTO (aprobado por la dueña 4-dic, tras auditoría)
- Etapa 1 · Publicación Cloudflare + "Muy pronto" funcionando (cookies, privacidad, lista de espera).
- Etapa 2 · Indispensables: certificados de autenticidad y garantía · reclamos de garantía · admin de clientas · buscador · consulta/seguimiento de pedido · 7 políticas legales publicadas · baja de correos publicitarios · correos corporativos (Email Routing) + notificaciones (Resend, SPF/DKIM/DMARC) · configuración de impuestos.
- Etapa 3 · Seguridad (avisos Supabase, revisión OWASP), funcionamiento general, limpieza QA, preparación del lanzamiento.
- PENDIENTE por decisión de la dueña (NO borrar código existente): ver/exportar lista de espera, compra de prueba Stripe, cuentas de clientas, carrito abandonado, invitar administradoras.
- Workers Builds: trigger c73fbbb3 → repo SolWave, rama claude/dorata-ecommerce-platform-qu0ubx, raíz /dorata. El auto-despliegue al hacer push requiere que la app de GitHub de Cloudflare tenga acceso al repo SolWave.

## MAXLO v1.0 — alcance cerrado (aprobado 4-dic). Avance: 88 %
- ALOJAMIENTO DEFINITIVO: **Cloudflare** (Worker `mafer-studio`, wrangler.jsonc). Vercel (`maxlo-tienda`) fue SOLO una vista privada de prueba: no se usa para vender ni para la compra de prueba; claves y webhook de Stripe apuntan a Cloudflare.
- Hecho y aplicado en la base real (migraciones 24–27):
  **A · Cobro Stripe**: la base calcula precios/descuento/envío y reserva stock; pedido solo con aviso firmado e idempotente; abandono libera stock; /pedido/gracias; carrito con código y correo; Configuración › Cobros e impuestos (verificar Stripe, sales tax Stripe Tax / no se cobra). Vista previa compra SOLO con clave de prueba.
  **B · Pedidos**: lista con filtros (estado, canal) y páginas; detalle con historial y notas; venta manual por canal con el mismo inventario (pagada o apartada); cobrar, empacar (descuenta insumos con admin_prepare_orders), enviar (guía + costo real), entregar; cancelar (sin pagar) y reembolsar (Stripe para la web, idempotente) con devolución al inventario; reserva de garantía por pedido; Finanzas no cuenta costo de piezas devueltas.
  **C · Finanzas**: balinería 48 meses; publicidad fuera del cálculo por pieza.
  **D · Correos**: confirmación (desde el webhook, una vez) y envío; activos solo con RESEND_API_KEY + EMAIL_FROM; botón "correo de prueba" marca email_ready.
  **E (parcial)**: build OpenNext OK y probado en el motor de Workers local (home 200, checkout 409 tienda cerrada, webhook 503 sin secreto).
- DISEÑO B2 (5-dic, elegido por la dueña tras comparar A/B/C y B1/B2): negro solo en la barra del logo y el "estuche" del inicio/Próximamente; resto blanco; texto casi negro (sin marrón); Jost en la tienda; CTA dorado. Tokens en globals.css, FICHA-ARTE.md actualizada; correos con los mismos tonos. Panel conserva Bodoni+Manrope con los nuevos colores de texto.
- Pruebas: 70 SQL + 80 unitarias. Pantallas nuevas del panel (Pedidos) sin captura: requieren login + MFA real.
- Falta (bloqueado por la dueña): claves de prueba Stripe (sk_test + webhook) y SUPABASE_SECRET_KEY en el servidor → compra e2e; dominio + Resend; acceso a Cloudflare (secretos y publicación); borrar QA (qa-admin@dorata.test, Cadena Singapur) justo antes de abrir; revisión visual de /pedido/gracias en la compra de prueba.
- Horas restantes estimadas: compra e2e de prueba 1 h · correos con dominio 0,5 h · Cloudflare publicación + secretos + seguridad + limpieza QA 2–3 h. Total ≈ 4 h (≈1 sesión).
- v1.1 (no borrar código existente): deshacer fabricación, "cuántas puedo fabricar", rendimientos, simulador de descuentos, ganancia detallada por joya, UI certificados y reclamos de garantía, ficha de clienta, mercado, carrito abandonado, buscador.

## CHECKPOINT 6-dic (auditoría P0/P1/P2 aprobada)
- P0 en código (commit 8315c31, sin desplegar): políticas ES/EN sincronizadas, garantía única (balinería 4 años · joyas 1 año color · defectos 3 m · hilo/neopreno 30 d), USPS solo 48 estados, cookies maxlo_. Migraciones 50–54 SOLO en PRUEBAS; borradores ES/EN cargados en la base real, versiones sin publicar.
- Buzones hola@/pedidos@/garantias@ confirmados por la dueña (pendiente cerrado).
- Oro laminado (dato de la dueña): proveedores colombianos; base metálica + capa antialérgica libre de níquel + tres capas de oro 18K + barniz protector. Sin micras, %, ni "Gold Filled".
- En curso P1: devoluciones desde Mi pedido, correos MAXLO (todos con vista previa en el panel), página de gracias rediseñada (solo muestra éxito con pago confirmado; datos protegidos). Luego P2 (Cartier, piedras, oro laminado, empaque por producto).

## CHECKPOINT 7-dic (correcciones fiscales aprobadas)
- F1+F2 hechas (commits 6950efc migración 62 + 63 aplicadas en PRUEBAS y REAL; 297124c código): impuesto NJ por fecha de cobro (29-dic-2026, sin tocar el registro); antes de esa fecha MAXLO asume y se acumula (no es exenta); recogida Dover → NJ en Stripe Tax sin calle; venta manual (recogida/local/envío, códigos, quién paga, certificado, comprobante); reembolsos separan impuesto; ST-50, declaraciones, pagos, comisiones Stripe Tax, estimación de impuestos sobre ingresos (porcentajes VACÍOS hasta que la dueña los dé), exportes CSV.
- Decisión: NO tocar el pedido #1001 (venta 6403-7437, recogida en efectivo registrada como envío, sin impuesto acumulado $5.30) hasta que la dueña confirme.
- Siguiente: revisor visual + deploy → F3 (envío gratis $89.99 en todos lados, WhatsApp flotante, barra de anuncios EN, ondas) → F4 pruebas + informe.

## CHECKPOINT 7-dic noche (idioma/SEO/cupón/diseño aprobados)
- Hecho en código: detección de idioma SOLO en la portada (ES→ES; inglés y otros→/en; robots y sin cabecera no se redirigen; 307 sin caché), cookie maxlo_lang 1 año + copia local; canonical por idioma + hreflang/x-default + sitemap ES/EN; carrito traduce nombres y conserva código; cupón validado en el carrito con cart_preview (migr. 65 TEST+PROD, reusa _discount_quote; Stripe sigue siendo la autoridad); envío gratis = $89.99 DESPUÉS del descuento (lib/free-shipping + 7 tests); Más vendidos oculto con SHOW_BEST_SELLERS=false; ondas suaves en regalos y pie, bloque-garantia; WhatsApp se esconde si tapa contenido.
- Merchant Center $89.99 lo actualizó la dueña (cerrado). #1001 sin tocar. Stripe Tax sigue 29-dic. Porcentajes de reserva vacíos.
- Pruebas dev: 30/32 en matriz Playwright (las 2 restantes = envío no carga en dev sin clave secreta; se verifica en producción). TEST quedó en store_mode=live + payments_ready=true SOLO para pruebas; datos de prueba PRUEBA20 y nombres EN de 2 productos PRUEBA.
- Siguiente: build → commit → deploy → verificación en producción → revisor-visual → informe.
- 8-dic: idioma/SEO/cupón PUBLICADOS (996ba0c, build 99f05ad2 ✓) y verificados en producción (14/14). Revisor: tienda 26-29/40·11-13/20, panel 25-27/40·12/20 → NO listas (pendiente ronda de diseño con su OK).
- AUDITORÍA ANALÍTICA (sin cambios de código): causa principal = la analítica solo cuenta con "Aceptar todas" (opt-in); quien no toca el aviso o elige esenciales no se registra. Visitas de IG sí llegan con consentimiento pero sin UTM quedan como "social", no "pago". Bug menor: latido tras 30 min crea sesiones vacías (4). Sin "visitantes únicos" (no hay id de visitante). Zona horaria OK. 2 sesiones de prueba campaign='prueba-qa'. Esperando decisión de la dueña sobre conteo anónimo sin cookies.

## CHECKPOINT 8-dic (analítica A+B+C aprobada, en construcción)
- Plan: migr. 66 = tabla agregada analytics_anon_hourly + pulso por minuto (sin ids/cookies/IP; GPC/DNT/dispositivo propio = no cuenta) + track_anon; sesiones con visitor_id (solo con permiso), is_returning, city, is_test (campaña prueba-qa); latido ya no crea sesiones; ad_campaigns.utm_campaign; admin_analytics ampliado; admin_ad_results (atribución SOLO con evidencia: sesión con permiso con esa campaña, mismo visitante ≤7 días, o código de descuento de la campaña). Gasto = expenses.campaign_id (sin duplicar).
- Políticas ES/EN se actualizan ANTES de activar el conteo anónimo. Diseño: carrito (solo total+botón fijos), traducciones, historial vs certificado, desbordes; botones negros se mantienen.

## Sesión 23 (2026-12-08) — correcciones aprobadas (migración 073, aplicada en TEST y PROD)
- Recordatorios: máx. 2 por correo cada 48 h sin importar el dispositivo; prioriza el carrito más reciente (los avisos pendientes de carritos anteriores pasan a 'superseded'); candado contra ejecuciones simultáneas + índice único de pendientes por (tipo, correo) + revisión final antes de enviar. Probado en TEST: 2 avisos solo para el carrito nuevo, 0 para el de 5 días y 0 en la segunda ejecución.
- Variantes traducidas en los correos (product_variant_translations).
- Tarea 'automations-send' (pg_cron + pg_net, cada 10 min) CREADA y APAGADA (active=false). Los 3 correos siguen apagados, no hay dirección comercial y GTM está apagado.
- PENDIENTE: volver a pasar el revisor visual por correos y panel; revisar textos mezclados ES/EN en las plantillas.
- PRUEBA DE ENVÍO $6.99 (aprobada por la dueña): 2026-12-08 → 2027-01-05 (4 semanas). shipping_methods.standard 950→699; FAQ ES/EN v1.3. Sin cambios: precios, 10% bienvenida, gratis ≥$89.99 tras descuento, recogida/entrega local gratis. Merchant Center: la tarifa se cambia a mano en la cuenta de Google (el feed no lleva envío). Medir: embudo carrito→pago y margen (Finanzas › Publicidad: envío cobrado vs etiquetas + empaque).
- 2026-12-09: la dueña autorizó encender GTM. Políticas publicadas (Cookies ES 1.3 / EN 1.2, Privacidad ES 1.3 / EN 1.2) y GTM-W3RL7PMJ activo SOLO con consentimiento de Marketing (verificado en vivo: no carga antes de aceptar; carga gtm.js después). Correos automáticos siguen apagados.
- Google Ads conversión 'Compra (1)': AW-18618187485 / etiqueta fMXuCP_HosgdEN39661F (dato público). La tienda ya envía el evento 'purchase' (value neto sin envío ni impuesto, USD, transaction_id = nº de pedido) solo con pago confirmado por Stripe y consentimiento de Marketing. La etiqueta se crea en la cuenta de GTM de la dueña (sin acceso nuestro). La conversión GA4 'Compra' debe pasar a secundaria.

### Sesión 24 (2026-12-10) · Conversión móvil
- Ficha: foto 4:3 en celular (sin miniaturas; quedan flechas/contador), precio visible sin bajar; barra fija abajo con precio + «Agregar al carrito» cuando el botón principal no se ve (portal a body).
- Carrito: casilla «Escribe tu código postal para continuar» pegada al botón «Finalizar compra» (sincronizada con la del envío).
- Cookies: la franja publica su alto (--cookie-h) y la barra de compra queda encima; el body reserva ese espacio.
- Verificado en vivo iPhone 13: barra visible (608-656 de 664), con cookies queda sobre la franja; ZIP 07801 habilita pagar. Builds 8a0e1636 y b0638e52 OK.
- Ronda 2 (tras revisor 27-28/40): botón negro sin hover pegado en iPhone (@media hover), línea «Envío USPS» sobre el total, barra/cookies opacas (radio 16), foto 4:5 en celular (barra de compra visible desde la 1ª vista), garantía REAL de la pieza bajo el nombre (de su política; sin duración no se muestra). Pendiente menor: `.slide-up` duplicado en globals.css (otros usos dependen de él).
- Etiqueta Google Ads en MODO DE CONSENTIMIENTO AVANZADO (decisión de la dueña 10-dic): script en <head> de [locale]/layout con todo denegado, sin cookies hasta aceptar Marketing; no carga con GPC/DNT ni en dispositivos del equipo (maxlo_no_stats). GTM sigue solo tras consentimiento. Política de cookies ES 1.4 / EN 1.3 publicada. Verificado en vivo.
- Google Ads: 29 de 53 clics pagados (30 días) venían de fuera de EE.UU. (NG, SA, JP…). La dueña está cambiando la ubicación a EE.UU. + opción «Presencia».

## Sesión 25 — Panel «En vivo» (tipo Shopify Live View)
- BD: live_visitors/live_events + live_track/live_purchase/live_snapshot (+ realtime, limpieza 7 días). Migraciones 074–075 (TEST y PROD).
- Tienda: id temporal maxlo_live (30 min, sin huellas); apagado con GPC/DNT, maxlo_no_stats y si rechazan estadísticas; UE/EEE/RU/CH solo con permiso. /api/live. Compras solo vía webhook firmado de Stripe.
- Panel: /admin/en-vivo (Analítica → pestañas En vivo / Historial); contador en Inicio.
- Políticas: cookies ES 1.5 / EN 1.4, privacidad ES 1.4 / EN 1.3 (conteo en vivo).
- Revisor-visual (4 rondas): 28/40 · 12/20 → NO alcanza el umbral 36/16; mejoras aplicadas tras ronda 4 sin re-revisar. Pendiente pulir.
