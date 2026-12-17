# Resultado de la fase 034 · Marketing administrable y correcciones de la 033

## 1. Resumen

Se completó en local la fase 034 (`planes/034-marketing.md`), resolviendo primero la Parte A (A1–A3: alineación de franjas programadas a múltiplos de 15 minutos con última franja en `cierre - 15 min`, uso de la ruta real A* de `src/mapa/rutas.ts` en ETA/franjas/liberación y recálculo de ETA al liberar con aviso al comprador si se desplaza más de 15 min) y luego la Parte B completa: banners programados con carrusel accesible en portada, colecciones manuales y automáticas, promociones del local / plataforma / cofinanciadas calculadas exclusivamente en el servidor, presupuesto mensual con alerta al 80 % y corte automático al 100 %, reparto separado en liquidaciones y caja, referidos con antifraude y reverso por devolución, saldo promocional con vencimiento a 60 días gastado antes que el de soporte, tarjeta de sellos por local, novedades con consentimiento Ley 29733 (máx. 1/día, fuera de 21:00–09:00), medición agregada sin datos personales, recorrido en `/demo` y soporte en Flutter (`movil/`). Expediente SDD asignado: `specs/034-marketing/`.

## 2. Tareas

| Punto | Estado | Evidencia |
| --- | --- | --- |
| A1 · Franjas alineadas a 15 min y `cierre - 15 min` | Cerrado | `src/tiempos/calculos.ts` (`400 FRANJA_INVALIDA`), `src/compra-servidor/compras.ts`, `tests/integration/tiempos.test.mjs` |
| A2 · Ruta real A* para tramo local→cliente | Cerrado | `src/compra-servidor/compras.ts`, `src/app/api/v1/comercios/[slug]/franjas/route.ts`, `tests/integration/tiempos.test.mjs` |
| A3 · Recálculo de ETA al liberar programados | Cerrado | `src/tiempos/saturacion.ts` (`order_events` + `push_encolar` si >15 min), `tests/integration/tiempos.test.mjs` |
| B1 · Esquema `037-marketing.sql` | Cerrado | `db/migrations/037-marketing.sql` (14 tablas nuevas + columnas en `orders`, `carts` y `wallet_movements`) |
| B2 · Motor servidor, saldo promocional y liquidaciones | Cerrado | `src/marketing/{banners,promociones,referidos,fidelizacion,novedades,medicion}.ts`, `src/soporte/saldo.ts`, `src/compra-servidor/compras.ts`, `src/despacho/{promocion,operador}.ts`, `src/gestion/turno.ts`, `src/soporte/soporte.ts`, `src/liquidaciones/{modelo,periodo}.ts`, `src/reportes/reportes.ts` |
| B3 · APIs y UI Web | Cerrado | `src/app/api/v1/marketing/{portada,banners/[id]/imagen}/route.ts`, `src/app/api/v1/{cuenta,gestion,admin}/[...ruta]/route.ts`, `src/vitrina/portada.tsx`, `src/compra/{carrito.ts,carta.tsx}`, `src/app/cuenta/cuenta.tsx`, `src/app/gestion/{panel,marketing}.tsx`, `src/app/admin/{panel-admin,marketing}.tsx`, `src/app/demo/demostracion.tsx` |
| B4 · Flutter (`movil/`) | Cerrado | `movil/lib/{compra,marketing_widgets}.dart`, `movil/test/marketing_test.dart` |

## 3. Pruebas

- `pnpm run typecheck`: aprobado sin errores.
- `pnpm test` completo: **199 de 199 pruebas aprobadas** (**151 de integración** con PostgreSQL incluyendo `tests/integration/marketing.test.mjs` 5/5 y `tests/integration/tiempos.test.mjs` 6/6 + **48 E2E en navegador/HTTP** incluyendo `tests/e2e/marketing.test.mjs`).
- `pnpm run test:carga`: aprobado; **presupuesto concurrente** (30 canjes paralelos a presupuesto de 10): `aplicados: 10`, `agotados: 9` (11 confirmados sin promo tras corte), p50 **147,75 ms**, p95 **167,25 ms**; **referidos concurrentes** (10 intentos paralelos del mismo invitado): `referidosRegistrados: 1`, `premiosAcreditados: 1`, p50 **36,43 ms**, p95 **38,42 ms**; **franjas concurrentes**: `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **241,06 ms**, p95 **251,01 ms**; **saldo concurrente**: `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **154,32 ms**, p95 **185,95 ms**.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: aprobado (`2026-12-15T03-13-47-019Z-NconbL`, `dumpBytes: 280149`, recuperado y verificado en **3006 ms**).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: 11 bloqueos esperados de ejemplo, sin nuevos bloqueos inesperados.
- `axe-core` a 360×800 y 412×915: **0 infracciones** en portada con carrusel accesible (pausable y navegable con teclado), carrito con promo, `/cuenta` (Invita y gana) y `/admin` Marketing; **0 peticiones externas** y **0 errores** de consola/página.
- Capturas 412×915 en `.ayp-local/modos/`: `034-portada-carrusel.png`, `034-carrito-promo.png`, `034-cuenta-invita.png`, `034-local-promociones.png`, `034-admin-marketing.png` y `.ayp-local/modos/galeria.html`.
- `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **28 de 28** aprobadas.
- SDD: `sdd/actualizar-estado.ps1 -GuardarCorte`, `-Comprobar` y `sdd/verificar.ps1 -Entrega 034-marketing` ejecutados al cierre.

## 4. Archivos principales

- `db/migrations/037-marketing.sql`
- `src/marketing/{banners,promociones,referidos,fidelizacion,novedades,medicion}.ts`
- `src/tiempos/{calculos,saturacion}.ts`, `src/soporte/saldo.ts`, `src/compra-servidor/compras.ts`, `src/despacho/{promocion,operador}.ts`, `src/gestion/turno.ts`, `src/soporte/soporte.ts`, `src/liquidaciones/{modelo,periodo}.ts`, `src/reportes/reportes.ts`
- `src/app/api/v1/marketing/{portada,banners/[id]/imagen}/route.ts`, `src/app/api/v1/comercios/[slug]/franjas/route.ts`, `src/app/api/v1/{cuenta,gestion,admin}/[...ruta]/route.ts`
- `src/vitrina/portada.tsx`, `src/compra/{carrito.ts,carta.tsx}`, `src/app/cuenta/cuenta.tsx`, `src/app/gestion/{panel,marketing}.tsx`, `src/app/admin/{panel-admin,marketing}.tsx`, `src/app/demo/demostracion.tsx`
- `movil/lib/{compra,marketing_widgets}.dart`, `movil/test/marketing_test.dart`
- `tests/integration/{tiempos,marketing}.test.mjs`, `tests/e2e/marketing.test.mjs`, `scripts/ensayar-carga.mjs`
- `specs/034-marketing/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-034-marketing.md`, `ESTADO_DEL_PROYECTO.md`

## 5. Desviaciones del plan

Ninguna.

## 6. Problemas abiertos

Ninguno bloqueante en local. Queda pendiente que el fundador confirme el presupuesto promocional mensual y los montos de referidos en `/admin` Marketing antes de cualquier publicación.

## 7. Decisiones tomadas

- Se asignó el expediente `specs/034-marketing/`.
- Se mantuvo `importes()` de `src/liquidaciones/modelo.ts` con sus campos originales para preservar compatibilidad con liquidaciones previas, exponiendo el detalle de promociones/sellos/referidos en `Linea` y `importesMarketing()`.
- En `confirmOrder`, el referido se evalúa primero con `soloEvaluar: true` y se inserta en `marketing_referrals` inmediatamente después de crear la fila en `orders` (bajo bloqueo asesor por invitado) para respetar la clave foránea `order_id`.

## 8. Datos descargados

Ninguno.
