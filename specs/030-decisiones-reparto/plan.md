# Plan de 030

- Migración `033-soltar-efectivo-avisos.sql`: `delivery_rider_releases`, `released_at` y `paid_rider_id` en viajes y Envíos, reglas del operador (tope, horario sin efectivo, umbral), funciones `rider_saldo_efectivo` y `carrier_sin_efectivo_ahora`, `cash_cents` en la rendición, `push_subscriptions`, `push_outbox` y disparadores de avisos.
- `src/despacho/asignacion.ts`: `soltarViaje`, reasignación en camino, candidatos sin quien soltó y con tope de efectivo, prioridad de lo soltado. `src/despacho/efectivo.ts`: horario sin efectivo en compras, ventas externas y Envíos.
- `src/despacho/repartidores.ts`: tasas, saldo, reglas, cuadre con ganancia retenida, `liquidacionOperador`.
- `src/avisos/push-servidor.ts` (proveedores, cifrado, VAPID, bandeja), `push-cliente.tsx`, `public/avisos-sw.js`, `src/instrumentation.ts` y `src/avisos/ciclo.ts` (ciclo de fondo). App: `movil/lib/avisos.dart`.
- UI: «Soltar viaje» y avisos en el portal del repartidor; reasignación por incidencia, indicadores, reglas y liquidación en el despacho; aviso en el tablero del local; bandeja en `/admin`.
- Pruebas: `tests/integration/reparto-030.test.mjs`, E2E `tests/e2e/repartidores.test.mjs` (con soltar, reglas y liquidación, axe), `movil/test/avisos_test.dart`, carga y capturas.
