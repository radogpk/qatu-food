# Plan técnico de planes y mensualidad

- `src/lib/planes.ts`: tarifario de cuatro planes (`TASAS_PLAN`, `CUOTAS_PLAN`), `ACOMPANAMIENTO_CENTIMOS` (10 000) y `ACTIVACION_CENTIMOS` (14 900). Los planes Negocio y Profesional conservan sus tasas.
- `db/migrations/024-planes.sql`:
  - `merchants.accompaniment` (booleano);
  - `merchant_charges`: cargos únicos, con una sola activación por comercio;
  - `statements`: un estado por comercio y mes (`UNIQUE(merchant_id, period)`), con el plan, la cuota, el acompañamiento, la comisión, los cargos y el total congelados;
  - `statement_payments`: pagos con anulación por motivo y sin borrado;
  - `plan_changes`: historial de cambios de plan del dueño o del administrador. La cuota del mes es la mayor entre los planes vigentes durante el mes.
- `src/planes/mensualidad.ts`:
  - `emitirEstado`: idempotente, con bloqueo del comercio. La comisión sale de las ventas de vitrina cerradas en el mes en hora de Lima, con la misma regla que el reporte 019 y la tasa congelada en cada pedido. Toma los cargos aún no facturados.
  - `registrarPago`, `anularPago`, `estadosAdmin` y `planComercio`.
  - El saldo se calcula a partir de los pagos vigentes.
- API de administración: `PATCH comercios/<id>/acompanamiento`; `POST comercios/<id>/activacion`; `GET/POST estados`; `POST estados/<id>/pagos`; `POST pagos/<id>/anulacion`. Todo queda en `admin_audit`.
- API de gestión: `GET plan`, solo para el dueño.
- Interfaz: la vista «Mensualidades» en `/admin`, la vista «Plan» en `/gestion` y la cuota en el selector de plan.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
