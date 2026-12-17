# Resultado de la fase 033 · Tiempos de preparación, pedidos programados y saturación

## 1. Resumen

Se completó en local la fase 033 (`planes/033-tiempos-y-programados.md`), resolviendo primero la Parte A (corrección grave A1 de seguridad del saldo Qatu y correcciones A2–A4) y luego la Parte B completa: tiempos de preparación por sede, plato y ajuste al aceptar (`+5/+10/+15`), rango de ETA de 10 min redondeado a 5, botón «Estoy ocupado» con etiqueta «Alta demanda», saturación automática al 100 % y 150 % de capacidad, pausa automática por 2 pedidos vencidos seguidos, pausa manual con duración y reapertura automática, pedidos programados en franjas de 15 minutos (hoy y 2 días siguientes, máx. 4 por franja con bloqueo asesor, liberación atómica en el ciclo de 3 s), fechas especiales (Semana Santa ficticia precargada), alertas por retraso (`+15/+20` min), métricas de 7 días en `/gestion` y `/admin`, recorridos en `/demo` y soporte en Flutter (`movil/`). Expediente SDD asignado: `specs/033-tiempos-y-programados/`.

## 2. Tareas

| Punto | Estado | Evidencia |
| --- | --- | --- |
| A1 · Saldo Qatu exclusivo con sesión verificada | Cerrado | `src/compra-servidor/compras.ts` (`403 SALDO_REQUIERE_SESION`), `src/app/api/v1/{carritos/revisar,pedidos}/route.ts`, `tests/integration/soporte.test.mjs` |
| A2 · Límites IP en rutas nuevas de seguimiento | Cerrado | `src/app/api/v1/seguimiento/[token]/{cancelar,soporte,chat}/route.ts`, `src/app/api/v1/envios/seguimiento/[token]/{soporte,chat}/route.ts`, `tests/integration/soporte.test.mjs` |
| A3 · Bloqueo de `QATU_PRUEBAS_URL` en comprobación previa | Cerrado | `scripts/comprobar-publicacion.mjs`, `sdd/operacion/lista-de-publicacion.md` |
| A4 · Filtro normalizado de teléfonos en chat | Cerrado | `contieneTelefonoOculto` en `src/soporte/chat.ts`, `tests/integration/soporte.test.mjs` (3 bloqueados + 3 permitidos) |
| B1 · Esquema de tiempos, programados y saturación | Cerrado | `db/migrations/036-tiempos-y-programados.sql` (`branch_special_dates`, `branch_status_events`, columnas en `products`, `branches`, `carts`, `orders`), `scripts/db.mjs` |
| B2 · Motor servidor e integración en ciclo y compra | Cerrado | `src/tiempos/{calculos,saturacion}.ts`, `src/compra-servidor/compras.ts`, `src/gestion/turno.ts`, `src/avisos/ciclo.ts`, `src/soporte/{cancelaciones,soporte}.ts`, `src/despacho/efectivo.ts`, `src/catalogo/catalogo.ts` |
| B3 · APIs y UI Web | Cerrado | `src/app/api/v1/comercios/[slug]/franjas/route.ts`, `src/app/api/v1/{gestion,admin}/[...ruta]/route.ts`, `src/compra/{carrito.ts,carta.tsx,seguimiento.tsx}`, `src/vitrina/portada.tsx`, `src/app/gestion/{panel,tiempos}.tsx`, `src/app/admin/{panel-admin,tiempos}.tsx`, `src/app/demo/demostracion.tsx` |
| B4 · Flutter (`movil/`) | Cerrado | `movil/lib/{compra,modalidad,tiempos_local}.dart`, `movil/test/tiempos_test.dart` |

## 3. Pruebas

- `pnpm run typecheck`: aprobado sin errores.
- `pnpm test` completo: **191 de 191 pruebas aprobadas** (**144 de integración** con PostgreSQL incluyendo `tests/integration/tiempos.test.mjs` 4/4 y `tests/integration/soporte.test.mjs` 5/5 + **47 E2E en navegador/HTTP** incluyendo `tests/e2e/tiempos.test.mjs`).
- `pnpm run test:carga`: aprobado; **franjas concurrentes** (20 checkouts paralelos a una franja con capacidad 4): `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **232,75 ms**, p95 **246,66 ms**; **saldo Qatu concurrente** (10 hilos): `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **183,53 ms**, p95 **208,51 ms**; **rutas Huamanga**: p50 **14,96 ms**, p95 **28,57 ms**.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: aprobado (`2026-12-14T19-07-08-785Z-n0PPMM`, `dumpBytes: 249052`, recuperado y verificado en **3971 ms** incluyendo `branch_special_dates` y `branch_status_events`).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: 11 bloqueos esperados de ejemplo y bloqueo confirmado de `QATU_PRUEBAS_URL`.
- `axe-core` a 360×800 y 412×915: **0 infracciones** en carrito con programado, panel del local (`Tiempos`) y seguimiento; **0 peticiones externas** y **0 errores** de consola/página.
- Capturas 412×915 en `.ayp-local/modos/`: `033-carrito-programar.png`, `033-vitrina-alta-demanda.png`, `033-local-ocupado.png`, `033-local-programados.png`, `033-admin-sedes.png` y `.ayp-local/modos/galeria.html`.
- `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **27 de 27** aprobadas.
- SDD: `sdd/actualizar-estado.ps1 -GuardarCorte`, `-Comprobar` y `sdd/verificar.ps1 -Entrega 033-tiempos-y-programados` ejecutados al cierre.

## 4. Archivos principales

- `db/migrations/036-tiempos-y-programados.sql`, `scripts/db.mjs`
- `src/tiempos/{calculos,saturacion}.ts`, `src/compra-servidor/compras.ts`, `src/soporte/{chat,cancelaciones,soporte}.ts`, `src/despacho/efectivo.ts`, `src/gestion/turno.ts`, `src/avisos/ciclo.ts`, `src/catalogo/catalogo.ts`
- `src/app/api/v1/comercios/[slug]/franjas/route.ts`, `src/app/api/v1/{pedidos,carritos/revisar,gestion/[...ruta],admin/[...ruta]}/route.ts`, `src/app/api/v1/seguimiento/[token]/{cancelar,soporte,chat}/route.ts`, `src/app/api/v1/envios/seguimiento/[token]/{soporte,chat}/route.ts`
- `src/compra/{carrito.ts,carta.tsx,seguimiento.tsx}`, `src/vitrina/portada.tsx`, `src/app/gestion/{panel,tiempos}.tsx`, `src/app/admin/{panel-admin,tiempos}.tsx`, `src/app/demo/demostracion.tsx`
- `movil/lib/{compra,modalidad,tiempos_local}.dart`, `movil/test/tiempos_test.dart`
- `tests/integration/{tiempos,soporte}.test.mjs`, `tests/e2e/tiempos.test.mjs`, `scripts/ensayar-carga.mjs`, `scripts/ensayar-respaldo.mjs`, `scripts/comprobar-publicacion.mjs`
- `specs/033-tiempos-y-programados/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-033-tiempos-y-programados.md`, `ESTADO_DEL_PROYECTO.md`

## 5. Desviaciones del plan

Ninguna.

## 6. Problemas abiertos

Ninguno bloqueante en local. Queda pendiente la validación física con lector de pantalla y la confirmación comercial de capacidades por defecto con comercios reales antes de cualquier publicación.

## 7. Decisiones tomadas

- Se asignó el expediente `specs/033-tiempos-y-programados/`.
- Se mantuvo `auto_busy_extra_minutes` separado de `busy_extra_minutes` en `branches` para que el levantamiento automático de saturación no borre el modo ocupado manual del comercio.
- Las franjas programadas usan `pg_advisory_xact_lock(hashtext('slot:' || branch_id || ':' || fecha_hora))` y la liberación atómica usa `UPDATE orders ... WHERE status='programado' AND release_at <= $1 RETURNING ...`.

## 8. Datos descargados

Ninguno.
