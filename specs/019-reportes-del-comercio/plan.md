# Plan técnico de los reportes de ventas

Sin migración: se calcula sobre `orders`, `order_events` (fecha de cierre), `order_items`, `delivery_trips` (envío) y la tasa congelada en el pedido (`rate_bps`).

- `src/reportes/reportes.ts`: `leerRango`, `reporteComercio`, `csvComercio` y `reporteAdmin`. La comisión estimada usa la misma regla que el cierre (`total × rate_bps / 10000`, redondeo al céntimo) y solo para la vitrina.
- API: `GET /api/v1/gestion/reportes?desde=&hasta=[&filtroSede=]`, `GET /api/v1/gestion/reportes.csv?...` y `GET /api/v1/admin/reportes?desde=&hasta=`.
- Interfaz: vista «Reportes» en `src/app/gestion/reportes.tsx` (solo `dueno`) y en `/admin`.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
