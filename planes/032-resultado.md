# Resultado de la fase 032 · Soporte, incidencias, devoluciones, saldo Qatu y chat operativo

## 1. Resumen

Se completó en local la fase 032 (`planes/032-soporte-e-incidencias.md`), incluyendo la Parte A (correcciones A1–A5 de la fase 031) y la Parte B completa: cancelación gratuita previa a aceptación y vencimiento automático a 5 minutos, reporte de incidencias con fotos WebP sin metadatos EXIF, compensación automática en saldo Qatu (≤ S/ 60 y ≤ 3 en 30 días), billetera de saldo Qatu concurrente usable en carrito y checkout antes del medio de pago, devoluciones manuales por Yape/Plin con número de operación registradas en `caja_plataforma`, atribución de costos (`comercio`, `operador`, `plataforma`) en liquidaciones, chat operativo acotado (`comprador_local` y `comprador_repartidor`) con bloqueo de teléfonos/enlaces y anonimización a 90 días, bandeja Admin con alertas de repetición, métricas SLA, reglas editables y escalamiento al Libro de Reclamaciones, flujos guiados en `/demo` e integración en la app Flutter (`movil/`). Expediente SDD asignado: `specs/032-soporte-e-incidencias/`.

## 2. Tareas

| Punto | Estado | Evidencia |
| --- | --- | --- |
| A1 · Límite por IP en endpoints de mapa | Cerrado | `src/app/api/v1/mapa/{ruta,distancias,buscar}/route.ts`, `src/vitrina/portada.tsx` (`.slice(0, 25)`), `tests/integration/mapa-rutas.test.mjs` (`032 A1`) |
| A2 · Autocompletado de direcciones en Flutter | Cerrado | `BuscadorDireccionFlutter` en `movil/lib/mapa_real.dart`, `movil/lib/vistas_envios.dart`, `movil/test/envios_test.dart` |
| A3 · Capturas de seguimiento con ETA y portal del repartidor | Cerrado | `.ayp-local/modos/031-seguimiento-eta.png`, `.ayp-local/modos/031-repartidor-ruta.png`, `.ayp-local/modos/galeria.html` |
| A4 · Reloj injectable `ahoraLima()` sin tocar tabla de producción en pruebas | Cerrado | `src/lib/reloj.ts` (`QATU_RELOJ_PRUEBA`), `src/despacho/efectivo.ts`, `src/despacho/repartidores.ts`, `scripts/comprobar-publicacion.mjs` |
| A5 · Verificación de `datos/mapa/` en respaldo y lista de publicación | Cerrado | `scripts/ensayar-respaldo.mjs`, `sdd/operacion/lista-de-publicacion.md`, `scripts/comprobar-publicacion.mjs` |
| B1 · Esquema de soporte, evidencia, billetera y chat | Cerrado | `db/migrations/035-soporte-incidencias.sql` (`support_rules`, `support_cases`, `support_evidence`, `wallet_movements`, `order_chat_messages`) |
| B2 · Motor servidor y reglas automáticas/manuales | Cerrado | `src/soporte/{saldo,cancelaciones,chat,soporte}.ts`, `src/avisos/ciclo.ts`, `src/gestion/turno.ts`, `src/compra-servidor/compras.ts`, `src/liquidaciones/{modelo,periodo}.ts` |
| B3 · APIs y UI Web (comprador, cuenta, gestión, aliado, admin, demo) | Cerrado | `src/soporte/{AyudaPedido,ChatPedido}.tsx`, `src/app/admin/soporte.tsx`, `src/compra/{carta,seguimiento}.tsx`, `src/app/cuenta/cuenta.tsx`, `src/app/gestion/panel.tsx`, `src/app/aliado/portal.tsx`, `src/app/demo/demostracion.tsx` |
| B4 · Integración en Flutter (`movil/`) | Cerrado | `movil/lib/{compra,modalidad,vistas_cuenta,vistas_envios}.dart`, `movil/test/soporte_test.dart` |

## 3. Pruebas

- `pnpm run typecheck`: aprobado sin errores.
- `pnpm test` completo: **186 de 186 pruebas aprobadas** (**140 de integración** con PostgreSQL, incluyendo `tests/integration/soporte.test.mjs` con 5/5 casos y `tests/integration/mapa-rutas.test.mjs`, + **46 E2E en navegador/HTTP**, incluyendo `tests/e2e/soporte.test.mjs` y `tests/e2e/mapa-rutas.test.mjs`).
- Accesibilidad (`axe-core`): **0 infracciones** a 360×800 y 412×915 en `accesibilidad.test.mjs`, `mapa-rutas.test.mjs` y `soporte.test.mjs` (seguimiento, `/cuenta` con saldo Qatu y `/admin` Soporte).
- Red externa y consola: **0 peticiones externas** y **0 errores** de consola/página en las pruebas y capturas.
- Capturas 412×915 en `.ayp-local/modos/`: `031-seguimiento-eta.png`, `031-repartidor-ruta.png`, `032-seguimiento-soporte.png`, `032-cuenta-saldo.png`, `032-admin-soporte.png` y `.ayp-local/modos/galeria.html`.
- `pnpm run test:carga`: aprobado; concurrencia de saldo Qatu (10 hilos, 10) con `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **128,64 ms**, p95 **148,52 ms**; rutas de Huamanga (50 rutas, concurrencia 5) p50 **12,65 ms**, p95 **24,69 ms** (< 50 ms); asignación concurrente 15/15 Envíos entregados sin dobles ni sobrecapacidad.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: aprobado (`2026-12-14T16-37-22-477Z-y3Sx1a`, `dumpBytes: 241208`, recuperado y verificado en **3013 ms**, incluyendo `support_cases`, `support_evidence`, `wallet_movements`, `order_chat_messages` y `datos/mapa/`).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: ejecutado sin errores de `QATU_RELOJ_PRUEBA` ni `datos/mapa/` (solo los 11 bloqueos esperados de variables de entorno de ejemplo).
- App Flutter (`movil/`): `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **25 de 25** aprobadas.
- SDD: `sdd/actualizar-estado.ps1` y `sdd/verificar.ps1` ejecutados en el cierre.

## 4. Archivos principales

- `db/migrations/035-soporte-incidencias.sql`
- `src/lib/reloj.ts`, `src/soporte/{saldo,cancelaciones,chat,soporte,AyudaPedido,ChatPedido}.ts*`
- `src/compra-servidor/compras.ts`, `src/gestion/turno.ts`, `src/avisos/ciclo.ts`, `src/liquidaciones/{modelo,periodo}.ts`
- `src/app/api/v1/seguimiento/[token]/{cancelar,soporte,chat}/route.ts`, `src/app/api/v1/envios/seguimiento/[token]/{soporte,chat}/route.ts`
- `src/app/api/v1/{carritos/revisar,cuenta/[...ruta],gestion/[...ruta],operador/[...ruta],admin/[...ruta]}/route.ts`
- `src/compra/{carrito.ts,carta.tsx,seguimiento.tsx}`, `src/envios/seguimiento.tsx`, `src/app/cuenta/cuenta.tsx`, `src/app/gestion/panel.tsx`, `src/app/aliado/portal.tsx`, `src/app/admin/{panel-admin,soporte}.tsx`, `src/app/demo/demostracion.tsx`
- `movil/lib/{mapa_real,vistas_envios,compra,modalidad,vistas_cuenta}.dart`
- `tests/integration/soporte.test.mjs`, `tests/e2e/soporte.test.mjs`, `tests/e2e/mapa-rutas.test.mjs`, `movil/test/{envios_test,soporte_test}.dart`, `scripts/ensayar-carga.mjs`, `scripts/ensayar-respaldo.mjs`
- `specs/032-soporte-e-incidencias/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-032-soporte-e-incidencias.md`, `ESTADO_DEL_PROYECTO.md`

## 5. Desviaciones del plan

Ninguna desviación funcional. En `src/app/api/v1/cuenta/[...ruta]/route.ts` (`GET /api/v1/cuenta/sesion`) se incluyó `saldoCentimos` directamente en la respuesta de sesión para evitar una petición extra al cargar la carta/carrito del comprador como invitado.

## 6. Problemas abiertos

Ninguno bloqueante en local. Queda pendiente la validación manual en teléfono físico con lector de pantalla y la confirmación comercial de los topes de auto-compensación por el fundador antes de cualquier publicación.

## 7. Decisiones tomadas

- Se asignó el expediente `specs/032-soporte-e-incidencias/`.
- `ahoraLima()` (`src/lib/reloj.ts`) acepta `QATU_RELOJ_PRUEBA` únicamente fuera de producción o cuando corre el servidor aislado de pruebas E2E (`QATU_PRUEBAS_URL`), manteniendo bloqueo estricto en producción real y en `scripts/comprobar-publicacion.mjs`.
- `confirmOrder` solo incluye `saldoUsadoCentimos` y `porPagarCentimos` cuando `saldoUsadoCentimos > 0` para preservar compatibilidad exacta de idempotencia y contratos previos.

## 8. Datos descargados

Ninguno.
