# Rentabilidad de pulseras tejidas MAXLO · versión 3 · 6 dic 2026

**Estado: propuesta.** No se cambió ningún precio. Reemplaza a la versión 2.

## Datos registrados en producción (6 dic, con autorización de la dueña)

| Dato | Valor | Dónde se edita |
|---|---|---|
| Valor hora (mano de obra) | $20.00 (propuesto, editable) | Finanzas › Ajustes |
| Minutos por pulsera | 10 en las 7 recetas → $3.33 | Finanzas › Precios › (pulsera) |
| Certificado + tarjeta impresos | $0.10 **por pedido** (provisional) | Finanzas › Empaques › Certificado de garantía |
| Tarjeta promocional | $0 aparte (incluida en los $0.10) | — |

El papel Koala 260 g cuesta $17.90 por 100 hojas, es decir $0.179 por hoja. De cada hoja salen 10 certificados o unas 20 tarjetas, impresos solo con tinta. Los $0.10 por pedido incluyen papel, tinta y desperdicio.

## Empaque sin duplicar

- **Por joya:** solo la **cajita** ($1.10625). Cada pieza va en su cajita.
- **Por pedido:** certificado + tarjeta ($0.10), una sola vez aunque el pedido traiga varias joyas.
- **Ajuste en el empaque estándar:** el «Empaque estándar MAXLO» (migración 58, ya en el entorno de prueba y pendiente en producción) ya no incluye el certificado ni la tarjeta. Así se evita contarlos una vez por cada joya.
- **En el sistema:** el empaque por defecto está en $0 y ninguna receta incluye la cajita.
- **En contabilidad:** solo entra lo que sale del inventario al empacar. Hoy eso es la cajita.

## Ganancia por pulsera (pedido de 1 pieza)

**Costo** = materiales + hilo $0.20 (estimado provisional del inventario) + cajita $1.11 + mano de obra $3.33 + impresos $0.10.
**Stripe:** 2,9% + $0.30.

| Pulsera | Costo | Precio | Stripe | Ganancia | Margen | Con −10% | Stripe | Ganancia | Margen |
|---|---|---|---|---|---|---|---|---|---|
| Neopreno 5 diamantados ⚠️ | $7.41 | $49.99 | $1.75 | $40.83 | 81.7% | $44.99 | $1.60 | $35.98 | 80.0% |
| Hilo 7 lisos | $7.21 | $54.99 | $1.89 | $45.89 | 83.4% | $49.49 | $1.74 | $40.54 | 81.9% |
| Hilo 7 diamantados | $8.75 | $59.99 | $2.04 | $49.20 | 82.0% | $53.99 | $1.87 | $43.37 | 80.3% |
| Guadalupe ⚠️ | $7.68 | $64.99 | $2.18 | $55.12 | 84.8% | $58.49 | $2.00 | $48.81 | 83.5% |
| Trébol ⚠️ | $10.62 | $69.99 | $2.33 | $57.04 | 81.5% | $62.99 | $2.13 | $50.24 | 79.8% |
| San Benito ⚠️ | $13.56 | $74.99 | $2.47 | $58.95 | 78.6% | $67.49 | $2.26 | $51.67 | 76.6% |
| **Corona** ✅ | $26.24 | $79.99 | $2.62 | $51.13 | 63.9% | $71.99 | $2.39 | $43.36 | 60.2% |

⚠️ = receta con materiales pendientes. La ganancia real será menor que la de la tabla.

Si un pedido trae varias joyas, los $0.10 de impresos y los $0.30 fijos de Stripe se pagan una sola vez, así que la ganancia por pieza sube un poco.

## Conclusión

- **Ninguna pulsera da pérdida** con los precios propuestos, ni con el 10% de bienvenida.
- **Corona:** es la de menor margen (60.2% con descuento), pero deja la mayor ganancia en dólares entre las de material completo. Es coherente como pieza premium.
- **Con los materiales pendientes,** San Benito, Trébol y Guadalupe bajarán. Como referencia, 16 balines lisos de 4 mm cuestan $5.65.

## Pendientes de receta (no se inventaron)

1. San Benito, Trébol y Guadalupe: tipo, medida y cantidad de balines; ¿llevan neopreno?
2. Neopreno 5 diamantados: color, medida y cantidad del neopreno; ¿lleva hilo?
3. Hilo: medir cuántas pulseras salen por rollo (hoy se usa el estimado de $0.20).
4. Cuando la dueña apruebe, aplicar los precios: Neopreno 5 $49.99 · Hilo 7 lisos $54.99 · Hilo 7 diamantados $59.99 · Guadalupe $64.99 · Trébol $69.99 · San Benito $74.99 · Corona $79.99.
