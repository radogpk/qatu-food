# Acta de evaluación local · 033 Correcciones de la 032, tiempos de preparación, pedidos programados y saturación

**Corte del 14 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.3.8, Node 24.16.0 y Flutter 3.50.2) la Parte A (correcciones A1–A4 de la fase 032: saldo Qatu exclusivo de sesión verificada, límites por IP en seguimiento, bloqueo de `QATU_PRUEBAS_URL` en comprobación previa y normalización de filtro telefónico en chat) y la Parte B completa: preparación base/por plato/`+5..+15` al aceptar, rango ETA de 10 min redondeado a 5, botón «Estoy ocupado» con etiqueta «Alta demanda», saturación automática 100%/150%, pausa por 2 pedidos vencidos seguidos, pausa manual con duración y reapertura automática, pedidos programados en franjas de 15 min (máx. 4, bloqueo asesor), liberación atómica en el ciclo de 3 s, fechas especiales (Semana Santa ficticia precargada), alertas por retraso (+15/+20 min), métricas de 7 días en local y Admin, `/demo` y Flutter (`movil/`).

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios externos. [Especificación](../../specs/033-tiempos-y-programados/spec.md) · [Tareas](../../specs/033-tiempos-y-programados/tasks.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **191 de 191 pruebas** (**144 de integración** con PostgreSQL, incluyendo `tests/integration/tiempos.test.mjs` y `tests/integration/soporte.test.mjs`, y **47 de navegador/HTTP**, incluyendo `tests/e2e/tiempos.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915 en carrito con programado, panel del local y seguimiento. Se registraron **0 peticiones externas** y **0 errores** de consola/página.

**Ensayo de carga (`pnpm run test:carga`):**
- **Franjas concurrentes (20 checkouts a una franja de capacidad 4):** `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **232,75 ms**, p95 **246,66 ms**.
- **Saldo Qatu concurrente (10 hilos, 10):** `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **183,53 ms**, p95 **208,51 ms**.
- **Rutas de Huamanga (50 rutas, concurrencia 5):** p50 **14,96 ms**, p95 **28,57 ms**.

**Respaldo:** `2026-12-14T19-07-08-785Z-n0PPMM` (`dumpBytes: 249052`, recuperado y verificado en **3971 ms** incluyendo `branch_special_dates` y `branch_status_events`).

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **27 de 27** aprobadas (`Modalidad` con programado/Alta demanda y `PanelTiemposLocal`).

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`033-carrito-programar.png`, `033-vitrina-alta-demanda.png`, `033-local-ocupado.png`, `033-local-programados.png`, `033-admin-sedes.png`), [carga](../../.ayp-local/evidencia-010/carga-local.json).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · Seguridad de saldo Qatu | Pasa en local | Invitado o sesión ajena recibe `403 SALDO_REQUIERE_SESION`; saldo ajeno intacto; sesión dueña gasta sin sobregiro. |
| AC-02 · A2–A4 | Pasa en local | Límites IP (`429`) en seguimiento, bloqueo de `QATU_PRUEBAS_URL` en `comprobar-publicacion.mjs`, filtro telefónico normalizado en chat (6 casos). |
| AC-03 · Rango ETA y modo ocupado | Pasa en local | Rango de 10 min redondeado a 5 sube +20 min al activar ocupado en vitrina y carrito. |
| AC-04 · Saturación 100%/150% | Pasa en local | +10 min al 100% y pausa de 15 min al 150%; ambos se levantan solos al bajar carga o avanzar reloj. |
| AC-05 · Pausa por 2 vencidos | Pasa en local | 2 pedidos vencidos seguidos pausan la sede 30 min (`sin_respuesta`) y alertan en Admin. |
| AC-06 · Liberación única | Pasa en local | Pedido programado queda en `programado` hasta `release_at` y dos barridos concurrentes lo liberan 1 sola vez. |
| AC-07 · Capacidad 4 y feriados | Pasa en local | 5.º pedido en franja llena recibe `409 FRANJA_LLENA`; fecha especial cerrada no ofrece franjas. |
| AC-08 · Cancelación programado | Pasa en local | Gratis antes de liberación; después de aceptar rige 032. |
| AC-09 · Efectivo nocturno en franja | Pasa en local | Validado contra la hora de la franja programada, no la hora de compra. |
| AC-10 · Retraso +20 min | Pasa en local | Alerta a los +15 min y compensación por demora habilitada a los +20 min. |
| AC-11 · Métricas 7 días | Pasa en local | Visibles en `/gestion` Tiempos y `/admin` Tiempos con datos de ensayo. |
| AC-12 · Flutter | Pasa en local | Selector de programado, rango ETA/Alta demanda y modo restaurante probados en `tiempos_test.dart`. |
