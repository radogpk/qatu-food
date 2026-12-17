# Acta de evaluación local · 034 Correcciones de la 033 y Marketing administrable

**Corte del 14 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.3.8, Node 24.16.0 y Flutter 3.50.2) la Parte A (correcciones A1–A3 de la fase 033: franjas alineadas a múltiplos de 15 minutos con límite `cierre - 15 min`, uso de `calcularRuta` A* de `src/mapa/rutas.ts` en ETA, franjas y liberación, y recálculo de ETA al liberar programados con aviso al comprador si desplaza >15 min) y la Parte B completa: banners programados con carrusel accesible, colecciones manuales y automáticas, promociones del local / plataforma / cofinanciadas calculadas exclusivamente en servidor, presupuesto mensual con alerta 80 % y corte automático 100 %, reparto separado en liquidaciones y caja, referidos con antifraude y reverso por devolución, saldo promocional con vencimiento a 60 días gastado antes que el de soporte, tarjetas de sellos por local, novedades con consentimiento Ley 29733 (máx. 1/día, fuera de 21:00–09:00), medición agregada sin PII, `/demo` y Flutter (`movil/`).

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios externos. [Especificación](../../specs/034-marketing/spec.md) · [Tareas](../../specs/034-marketing/tasks.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **199 de 199 pruebas** (**151 de integración** con PostgreSQL, incluyendo `tests/integration/tiempos.test.mjs` 6/6 y `tests/integration/marketing.test.mjs` 5/5, y **48 de navegador/HTTP**, incluyendo `tests/e2e/marketing.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915 en portada con carrusel, carrito con promo, `/cuenta` (Invita y gana) y `/admin` Marketing. Se registraron **0 peticiones externas** y **0 errores** de consola/página.

**Ensayo de carga (`pnpm run test:carga`):**
- **Presupuesto concurrente (30 canjes a presupuesto de 10):** `aplicados: 10`, `agotados: 9` (11 confirmados sin promo tras corte), p50 **147,75 ms**, p95 **167,25 ms**.
- **Referidos concurrentes (10 del mismo invitado):** `referidosRegistrados: 1`, `premiosAcreditados: 1`, p50 **36,43 ms**, p95 **38,42 ms**.
- **Franjas concurrentes (20 a capacidad 4):** `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **241,06 ms**, p95 **251,01 ms**.

**Respaldo:** `2026-12-15T03-13-47-019Z-NconbL` (`dumpBytes: 280149`, recuperado y verificado en **3006 ms**).

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **28 de 28** aprobadas (`CarruselMarketing`, `InvitaYGanaCard`, `PanelMarketingLocal`).

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`034-portada-carrusel.png`, `034-carrito-promo.png`, `034-cuenta-invita.png`, `034-local-promociones.png`, `034-admin-marketing.png`).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · Parte A (A1–A3) | Pasa en local | 13:07 rechazada (`400 FRANJA_INVALIDA`), última franja `cierre - 15 min`, `calcularRuta` A* en ETA y liberación con aviso >15 min. |
| AC-02 · Banner programado | Pasa en local | Aparece y desaparece solo en `[starts_at, ends_at]` y respeta `vertical` o `zona`. |
| AC-03 · Promo 2x1 en servidor | Pasa en local | Servidor calcula 2x1 sin confiar en el cliente y lo registra en `promo_local_cents` y liquidación. |
| AC-04 · Promo cofinanciada 50/50 | Pasa en local | `orders`, `liquidaciones` y `reportes` muestran la parte exacta de local y plataforma. |
| AC-05 · Corte al 100 % presupuesto | Pasa en local | Al llegar al 100 % oculta promos y envío gratis de plataforma; las del local continúan. |
| AC-06 · Referidos y antifraude | Pasa en local | S/ 5 al invitado y S/ 5 promocional al entregar; bloquea mismo celular/dispositivo/dirección/previos y revierte al devolver. |
| AC-07 · Saldo promocional 60 días | Pasa en local | Vence a 60 días y se descuenta antes que el de soporte. |
| AC-08 · Tarjeta de sellos | Pasa en local | El 6.º pedido recibe el descuento configurado y reinicia los sellos a 0. |
| AC-09 · Consentimiento y novedades | Pasa en local | Sin consentimiento no envía; fuera de 09:00–21:00 bloquea; máx. 1 aviso/día. |
| AC-10 · Aislamiento por sede | Pasa en local | Un local recibe `403` al intentar ver o editar promociones o métricas de otro local. |
| AC-11 · Medición sin PII | Pasa en local | `marketing_metrics_daily` no contiene teléfono, nombre ni dirección. |
| AC-12 · Flutter | Pasa en local | `flutter analyze` limpio y `flutter test` 28/28 aprobadas. |
