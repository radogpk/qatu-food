# Acta de evaluación local · 010 Despacho de ventas externas (WhatsApp y teléfono)

**Corte del 5 de diciembre de 2026, hora de Lima.** Se verificaron en PostgreSQL 17.11 y Next.js 16.3.8 (`pkef1GEFs8fl61s5s1yFR`) el registro de envíos para ventas cerradas por WhatsApp o teléfono desde el panel (`dueno` y `encargado`), con comisión de captación 0%, reserva atómica de cupo, idempotencia, respeto a pausas de atención, viaje en el portal del aliado, seguimiento privado para el cliente y cierre en la liquidación diaria. También se comprobaron el límite de intentos de ingreso, el QR de acceso por red local y un ensayo de carga local. [Especificación](../../specs/010-despacho-ventas-externas/spec.md) · [Tareas](../../specs/010-despacho-ventas-externas/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada tras la edición final.** `pnpm run typecheck` + `pnpm test` aprobaron **69 de 69 pruebas** sin omisiones (44 de integración con PostgreSQL y 25 de navegador o contrato HTTP), incluidas las dos pruebas de integración y la de navegador de `010`. El ensayo de respaldo y restauración (`2026-12-06T04-25-55-761Z-9jmcbj`, `0,756 s`) restauró la base con la migración `015-despacho-externo.sql`. [Salida completa](../../.ayp-local/evidencia-010/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T04-25-55-761Z-9jmcbj/resultado.json)

**Fallo corregido en el ensayo de carga.** La corrida del 1 de diciembre terminó con `relation "delivery_slots" does not exist` (`scripts/ensayar-carga.mjs:89`). La tabla nunca existió: la capacidad se define por aliado, zona y franja en `delivery_rules` y los cupos ocupados se cuentan en `delivery_trips`. Se corrigió el script (no el esquema) para fijar la capacidad de la regla de la sede `A1` de modo que queden exactamente 2 plazas libres en la fecha cotizada, y se añadió una comprobación previa de `disponibles = 2`.

## Ensayo de carga local

Servidor `next start` en loopback con una base temporal y el límite de peticiones desactivado (`AYP_SIN_LIMITE=1`). Cifras de un solo equipo de desarrollo: sirven para detectar regresiones, no como capacidad de producción. [Resultado](../../.ayp-local/evidencia-010/carga-local.json)

| Escenario | Resultado | Rendimiento |
| --- | --- | --- |
| 80 lecturas de catálogo e imagen, concurrencia 20 | 80 respuestas `200` | 176,6 pet/s · p50 39,6 ms · p95 297,1 ms |
| 10 compras simultáneas por una franja con 2 cupos | 2 aprobadas y 8 `409 SIN_CUPO`, sin sobreventa | p50 180,4 ms · p95 194,9 ms |
| 10 confirmaciones paralelas con el mismo `intento` | 10 respuestas `200` con una sola referencia | p50 31,9 ms · p95 38,9 ms |

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Registro, permisos, validación e idempotencia | Pasa en local | `cocina.a` recibió `403`. Se rechazaron un importe negativo y un vuelto menor al total (`400`), `plin` deshabilitado en la sede (`409 MEDIO_NO_HABILITADO`) y un `intento` reutilizado con otros datos (`409 INTENTO_REUTILIZADO`). Dos envíos simultáneos con el mismo `intento` (encargado y dueño) devolvieron la misma referencia y descontaron un solo cupo, con `comisión = 0`. [Integración 010](../../tests/integration/despacho-externo.test.mjs) |
| AC-02 · Reserva de cupos y pausas de atención | Pasa en local | Con `deliveryPausado` se obtuvo `409 DELIVERY_PAUSADO` y con `pedidosPausados` `409 SEDE_PAUSADA`, ambos sin consumir cupo. Con atención abierta se descontó exactamente un cupo. [Integración 010](../../tests/integration/despacho-externo.test.mjs) |
| AC-03 · Ciclo con aliado, seguimiento y liquidación | Pasa en local | En el navegador (390 px, sin desbordes), `encargado.a` creó el envío desde «Despacho externo (WhatsApp)», abrió el enlace `/seguimiento/[token]` con el detalle y Yape, y `operador.local` vio el medio de pago y aceptó el viaje, tras lo cual se mostró la dirección. En integración, `cocina.a` vio el detalle sin importes, `dueno.b` recibió `404`, el aliado retiró y entregó, y `dueno.a` rindió y cerró el día con comisión S/ 0,00, S/ 55,00 para el comercio y el pago al aliado igual a su tarifa. [E2E 010](../../tests/e2e/despacho-externo.test.mjs) · [Integración 010](../../tests/integration/despacho-externo.test.mjs) |
| T003 · Endurecimiento y acceso desde teléfono | Pasa en local, con límite | Treinta intentos fallidos de ingreso desde una misma IP devolvieron `401` y el siguiente `429`, mientras otra IP ingresó con `200`. Las fotos públicas de carta se sirven con `Cache-Control: public, max-age=31536000, immutable` y las privadas con `no-store`. `scripts/acceso-telefono.mjs` generó los QR `qr-telefono.png` y `qr-polleria.png`. No se observó todavía la apertura desde un teléfono real por la red local. |

## Cambios de esta verificación

- `scripts/ensayar-carga.mjs`: ajuste de capacidad sobre `delivery_rules` y comprobación previa de 2 cupos.
- `src/gestion/sesion.ts`, `src/app/api/v1/gestion/[...ruta]/route.ts` y `src/despacho/externo.ts`: `ErrorGestion` admite un `code` opcional en la respuesta (`DELIVERY_PAUSADO`, `SEDE_PAUSADA`, `SEDE_CERRADA`, `MEDIO_NO_HABILITADO`, `INTENTO_REUTILIZADO`). Las respuestas anteriores no cambian.
- `tests/integration/despacho-externo.test.mjs`: casos de medio no habilitado, pausa de pedidos, cierre de liquidación con pago al aliado y límite de ingreso.

## Siguientes pasos

- Abrir la demostración desde un teléfono por la red local (`scripts/servicio-local.ps1 -RedLocal`) y registrar lo observado.
- Continuar con **011 · Avisos de pedidos nuevos**.
- Ejecutar las pruebas nativas de Flutter cuando el SDK esté instalado en el equipo (`004` `T003` y `006` `T005`).
