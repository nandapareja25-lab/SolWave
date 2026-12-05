-- Preguntas frecuentes (BORRADOR, no publicado): aquí vive la explicación del oro laminado que salió de la portada.
-- Solo datos ya confirmados por la dueña; garantía y envíos remiten a sus propias páginas. Se publica desde el panel.
update public.page_translations t set body_md = x.body
  from public.pages p, (values
('es', $md$## ¿Qué es el oro laminado 18K?
Es una capa de oro de 18 quilates sobre una base metálica resistente. Te da el brillo y la calidez del oro en piezas pensadas para usarse todos los días.

## ¿Mis joyas tienen garantía?
Sí. Cada pieza tiene garantía de color según su tipo. Encuentra todos los detalles en **Autenticidad y garantías**.

## ¿Cómo llega mi pedido?
Cada joya llega en su cajita de joyería, con su certificado de autenticidad y garantía, sin costo adicional.

## ¿Puedo enviarla como regalo?
¡Claro! Al finalizar tu compra puedes agregar nuestra bolsa de regalo con lazo de satén rosa, una por cada joya.

## ¿Qué formas de pago aceptan?
Tarjeta de crédito o débito, Apple Pay y Google Pay, a través de Stripe. No necesitas crear una cuenta.

## ¿Hacen envíos fuera de Estados Unidos?
Por ahora enviamos solo dentro de Estados Unidos. Verás el costo y el tiempo de entrega antes de pagar.

## ¿Cómo sigo mi pedido?
En **Mi pedido** con tu número de orden y tu correo. También te escribimos cuando tu pedido vaya en camino.
$md$),
('en', $md$## What is 18K gold-layered jewelry?
It's a layer of 18-karat gold over a durable metal base, giving you the glow and warmth of gold in pieces made to wear every day.

## Is my jewelry covered by a warranty?
Yes. Every piece includes a color warranty based on its type. You'll find the full details under **Authenticity & Warranty**.

## How will my order arrive?
Every piece comes in its own jewelry box with a certificate of authenticity and warranty, at no extra cost.

## Can I send it as a gift?
Absolutely! At checkout you can add our gift bag with a pink satin bow — one per piece.

## What payment methods do you accept?
Credit or debit cards, Apple Pay, and Google Pay, processed securely by Stripe. No account needed.

## Do you ship outside the United States?
For now, we ship within the United States only. You'll see shipping costs and delivery times before you pay.

## How can I track my order?
Go to **My order** and enter your order number and email. We'll also email you as soon as your order ships.
$md$)) as x(locale, body)
 where p.id = t.page_id and p.kind = 'faq' and p.region_code is null and t.locale = x.locale
   and coalesce(t.body_md, '') = '';
