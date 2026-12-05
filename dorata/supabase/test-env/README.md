# Entorno de pruebas «maxlo-pruebas»

Proyecto Supabase **independiente y gratuito** (ref `dedxtahpsnpdttvumnww`, us-east-1), creado con autorización de la dueña (5-dic-2026).
Producción es otro proyecto (`rsjbhvlfqlpqethplawp`) y **no se toca** desde aquí.

## Qué tiene
- Las 30 migraciones del repositorio + `supabase/seed.sql` (el mismo esquema y las mismas reglas de acceso que producción; 100 tablas, todas con RLS).
- `seed-pruebas.sql`: datos **ficticios** (productos «PRUEBA …», SKU `PR-…`, clientas `…@example.com`, 6 pedidos en distintos estados,
  1 reembolso parcial, 1 cancelación, 1 devolución, 2 cupones Instagram, 1 reclamo de garantía). Se niega a correr si la tienda no se llama «Maxlo PRUEBAS».

## Separación garantizada
| Área | Producción | Pruebas |
|---|---|---|
| Base de datos, inventario y contabilidad | `rsjbhvlfqlpqethplawp` | `dedxtahpsnpdttvumnww` (otra base: nada se mezcla) |
| Fotos (Storage) | buckets de producción | buckets propios del proyecto de pruebas |
| Pagos | Stripe apagado (catálogo) | **sin claves de Stripe**; solo se usarán claves de *modo prueba* (`sk_test_…`) |
| Correos | Resend (cuando se configure) | **sin `RESEND_API_KEY`** → no sale ningún correo; además todas las direcciones son `@example.com` (dominio reservado, nunca llega a nadie) |
| Publicación | Cloudflare (maxlojewelry.com) | solo en local, nunca se publica |

## Cómo abrir la tienda contra pruebas (local)
```
NODE_USE_ENV_PROXY=1 NEXT_PUBLIC_SUPABASE_URL=https://dedxtahpsnpdttvumnww.supabase.co \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<clave publicable del proyecto de pruebas> \
STRIPE_SECRET_KEY= RESEND_API_KEY= npx next dev -p 3200
```
(La clave publicable es pública por diseño; la clave secreta del proyecto de pruebas NO se guarda en el repositorio.)
