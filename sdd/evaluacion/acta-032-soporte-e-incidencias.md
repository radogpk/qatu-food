# Acta de evaluación local · 032 Soporte, incidencias, devoluciones, saldo Qatu y chat operativo

**Corte del 14 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.3.8, Node 24.16.0 y Flutter 3.50.2) la Parte A (correcciones A1–A5 de la fase 031) y la Parte B completa: cancelación gratuita pre-aceptación y vencimiento automático a 5 minutos, reporte de incidencias con fotos WebP sin EXIF, compensación automática en saldo Qatu (≤ S/ 60, ≤ 3 en 30 días), billetera de saldo Qatu concurrente usable en carrito/checkout, devoluciones manuales por Yape/Plin registradas en `caja_plataforma`, atribución de costos en liquidaciones, chat operativo acotado con bloqueo de teléfonos/enlaces y anonimización a 90 días, bandeja Admin con alertas de repetición, métricas y escalamiento al Libro de Reclamaciones, flujos guiados en `/demo` e integración en `movil/`.

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios externos. [Especificación](../../specs/032-soporte-e-incidencias/spec.md) · [Tareas](../../specs/032-soporte-e-incidencias/tasks.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **186 de 186 pruebas** (**140 de integración** con PostgreSQL y **46 de navegador/HTTP**, incluyendo `tests/integration/soporte.test.mjs` y `tests/e2e/soporte.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915. Se registraron **0 peticiones externas** y **0 errores** de consola/página.

**Ensayo de carga (`pnpm run test:carga`):**
- **Saldo Qatu concurrente (10 hilos, 10):** p50 **128,64 ms**, p95 **148,52 ms**, `descontadoTotal: 2000`, `saldoFinal: 0` (sin sobregiro).
- **Rutas de Huamanga (50 rutas, concurrencia 5):** p50 **12,65 ms**, p95 **24,69 ms** (< 50 ms), p99 **27,04 ms**, 229,42 rps.
- **Asignación concurrente:** 5 repartidores y 15 Envíos entregados en 4 rondas (`ok: 15`).

**Respaldo:** `2026-12-14T16-37-22-477Z-y3Sx1a` (`dumpBytes: 241208`, recuperado y verificado en **3013 ms** incluyendo `support_cases`, `support_evidence`, `wallet_movements`, `order_chat_messages` y `datos/mapa/`).

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **25 de 25** aprobadas (`BuscadorDireccionFlutter`, `Saldo Qatu`, `cancelarPedidoActual`, `reportarSoporte`, `Modalidad`).

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`031-seguimiento-eta.png`, `031-repartidor-ruta.png`, `032-seguimiento-soporte.png`, `032-cuenta-saldo.png`, `032-admin-soporte.png`), [carga](../../.ayp-local/evidencia-010/carga-local.json).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · Correcciones A1–A5 | Pasa en local | Límites por IP en mapa, buscador Flutter, capturas A3, `ahoraLima()` y verificación de `datos/mapa/` en respaldo y publicación. |
| AC-02 · Evidencia WebP sin EXIF | Pasa en local | Conversión con `sharp` a `webp` sin metadatos EXIF almacenada en `support_evidence`. |
| AC-03 · Auto-compensación ≤ S/ 60 | Pasa en local | Abono inmediato a `saldo_qatu` hasta S/ 60; 4.º caso en 30 días pasa a revisión manual (`abierto`). |
| AC-04 · Saldo Qatu y concurrencia | Pasa en local | Descuento en carrito/checkout antes del medio de pago; bloqueo asesor sin sobregiro bajo 10 hilos. |
| AC-05 · Devolución Yape/Plin | Pasa en local | Número de operación obligatorio y registro de egreso en `caja_plataforma`. |
| AC-06 · Atribución en liquidaciones | Pasa en local | Descuentos `comercio` / `operador` / `plataforma` reflejados en liquidaciones y métricas. |
| AC-07 · Cancelación y vencimiento 5 min | Pasa en local | Cancelación gratuita en `recibido` y vencimiento automático por ciclo con reverso de saldo. |
| AC-08 · Chat operativo | Pasa en local | Bloqueo de teléfonos/enlaces, aislamiento por sede/operador y anonimización > 90 días. |
| AC-09 · Admin y Libro | Pasa en local | Bandeja Admin, reglas editables, alertas de repetición y escalamiento independiente al Libro. |
