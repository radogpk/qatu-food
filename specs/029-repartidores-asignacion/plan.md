# Plan de 029

- Migración `031-repartidores.sql`: `delivery_riders` (cuenta, estado, capacidad, zona, última ubicación, restricciones de baja anonimizada), `delivery_rider_events`, `delivery_sessions.rider_id`, `delivery_carriers.offer_seconds`, `rider_id` y `unassigned_since` en `delivery_trips` y `parcels`, `delivery_offers` con índices únicos parciales y `delivery_rider_closings`. `032-auditoria-repartidores.sql` admite la entidad «repartidor» en la auditoría.
- `src/despacho/asignacion.ts`: `ofrecer` (ranking y savepoint ante el índice único), `barrerOfertas`, `responderOferta`, `asignarManual`, `retirarOfertas`.
- `src/despacho/repartidores.ts`: altas y acciones, turno, ubicación, clave, cuadre y rendición. `repartidores-admin.ts` para `/admin`.
- Sesión del portal con rol (despachador o repartidor); rutas nuevas en `/api/v1/operador` y `/api/v1/admin/repartidores`. Primera oferta en la misma transacción que crea el pedido, el pedido externo o el Envío.
- UI: `src/app/aliado/despacho.tsx` (equipo, alta, asignación, plazo, rendición), `ofertas.tsx` (oferta con plazo real y cambio de clave), `portal.tsx` por rol; alerta en `/gestion`; vista «Repartidores» en `/admin`; `/demo` con Rosa, Julio y Nilda.
- Pruebas: integración (`repartidores.test.mjs`), E2E con axe (`tests/e2e/repartidores.test.mjs`), carga con asignación concurrente (`scripts/ensayar-carga.mjs`), capturas `.ayp-local/modos/capturar-repartidores.mjs`.
