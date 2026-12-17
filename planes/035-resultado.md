# Resultado de la fase 035 · Endurecimiento para producción y correcciones de la 034

## 1. Resumen

Se completó en local la fase 035 (`planes/035-endurecimiento.md`), resolviendo primero la Parte A (A1–A5: asignación FIFO de lotes promocionales `wallet_allocations` sin consumo por lotes vencidos, reverso por lote con vencimiento original mínimo de 7 días y tabla `wallet_promo_debts`, liberación idempotente de presupuesto mensual al cancelar o devolver, `QATU_PROXIES_CONFIABLES` en `clienteIp` con 0 por defecto, y cookie `qf_dev` HttpOnly firmada con HMAC-SHA256) y luego la Parte B completa: migración `038-endurecimiento.sql`, límites compartidos en PostgreSQL (`rate_limits`), cola persistente (`jobs` con `FOR UPDATE SKIP LOCKED`, retroceso exponencial y reintento desde Admin), elección de líder (`pg_try_advisory_lock`) en el barrido periódico, registro JSON estructurado con enmascaramiento de PII y `X-Request-Id`, `/api/v1/salud`, `/api/v1/salud/lista`, `/api/v1/metricas` (Prometheus con `QATU_METRICAS_TOKEN`), `/api/v1/errores` + `src/app/error.tsx`, cabeceras CSP/HSTS en `next.config.ts`, apagado ordenado en `SIGTERM`/`SIGINT`, `scripts/respaldo-programado.mjs` (retención 7/4/3 y restauración semanal), `Dockerfile`, `.dockerignore`, `docker-compose.ensayo.yml`, pestaña «Sistema» en `/admin`, `sdd/operacion/manual-de-operacion.md` y soporte en Flutter (`movil/`). Expediente SDD asignado: `specs/035-endurecimiento/`.

## 2. Tareas

| Punto | Estado | Evidencia |
| --- | --- | --- |
| A1 · Lotes FIFO `wallet_allocations` | Cerrado | `db/migrations/038-endurecimiento.sql`, `src/soporte/saldo.ts`, `tests/integration/saldo-lotes.test.mjs` |
| A2 · Reverso por lote y deuda promocional | Cerrado | `src/soporte/{saldo,cancelaciones,soporte}.ts`, `src/gestion/turno.ts`, `src/despacho/operador.ts`, `src/marketing/referidos.ts`, `tests/integration/saldo-lotes.test.mjs` |
| A3 · Liberación idempotente de presupuesto | Cerrado | `src/marketing/promociones.ts`, `tests/integration/saldo-lotes.test.mjs` |
| A4 · `QATU_PROXIES_CONFIABLES` en `clienteIp` | Cerrado | `src/lib/limite.ts`, `.env.example`, `tests/integration/limites.test.mjs` |
| A5 · Cookie `qf_dev` firmada con HMAC | Cerrado | `src/lib/dispositivo.ts`, rutas de carrito/pedidos/portada, `tests/integration/limites.test.mjs` |
| B1 · Límites compartidos y cola persistente | Cerrado | `src/lib/limite.ts`, `src/cola/cola.ts`, `src/avisos/ciclo.ts`, `tests/integration/cola.test.mjs` |
| B2 · Observabilidad, salud, métricas y errores | Cerrado | `src/lib/{registro,metricas}.ts`, `src/compra-servidor/http.ts`, `src/app/api/v1/{salud,salud/lista,metricas,errores}/route.ts`, `src/app/error.tsx`, `tests/e2e/sistema.test.mjs` |
| B3 · Seguridad HTTP, pool, `SIGTERM` y Admin Sistema | Cerrado | `next.config.ts`, `src/lib/db.ts`, `src/app/admin/sistema.tsx`, `src/app/api/v1/admin/[...ruta]/route.ts`, `tests/e2e/sistema.test.mjs` |
| B4 · Respaldo programado, Docker, manual y Flutter | Cerrado (Docker sin ejecutar por falta local) | `scripts/respaldo-programado.mjs`, `Dockerfile`, `.dockerignore`, `docker-compose.ensayo.yml`, `sdd/operacion/manual-de-operacion.md`, `movil/lib/{api_comun,api_io,api_web}.dart`, `movil/test/sistema_test.dart` |

## 3. Pruebas

- `pnpm run typecheck`: aprobado sin errores.
- `pnpm test` completo: **207 de 207 pruebas aprobadas** (**158 de integración** con PostgreSQL incluyendo `saldo-lotes.test.mjs` 3/3, `limites.test.mjs` 2/2 y `cola.test.mjs` 2/2 + **49 E2E en navegador/HTTP** incluyendo `tests/e2e/sistema.test.mjs`).
- `pnpm run test:carga`: aprobado:
  - **50 compradores simultáneos:** `total: 50`, `referenciasUnicas: 50`, `errores5xx: 0`, `p95PorPasoMs: 287,28 ms`, `duracionTotalMs: 1191,98 ms`.
  - **2 instancias compartiendo PostgreSQL (`rate_limits`):** `intentos: 11`, `ultimoStatusInstanciaB: 429`.
  - **Presupuesto concurrente (30→10):** `aplicados: 10`, `agotados: 9`, p50 **153,62 ms**, p95 **175,84 ms**.
  - **Referidos concurrentes (10→1):** `referidosRegistrados: 1`, `premiosAcreditados: 1`, p50 **43,58 ms**, p95 **46,1 ms**.
  - **Franjas concurrentes (20→4):** `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **267,41 ms**, p95 **280,51 ms**.
  - **Saldo concurrente:** `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **168,49 ms**, p95 **204,68 ms**.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: aprobado (`2026-12-15T04-27-23-249Z-4lv0Zp`, `dumpBytes: 292972`, recuperado y verificado en **3192 ms**).
- `node --env-file=.env.local scripts/respaldo-programado.mjs --semanal --restaurar-semanal`: aprobado (`.dump` de `343358` bytes + `.sha256`, restauración temporal verificada con `orders=69`, `jobs=1` en **1779 ms**).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: `No lista: 13 bloqueo(s)` (incluye `QATU_PROXIES_CONFIABLES` y `QATU_METRICAS_TOKEN`).
- `pnpm audit --prod`: **9 vulnerabilidades encontradas** en `next` 16.3.8 (`6 moderate`, `1 high`, `2 critical`, parcheadas en `>=16.4.1`/`>=16.4.5`).
- `axe-core` a 360×800 y 412×915: **0 infracciones** en `/admin` Sistema; **0 peticiones externas** y **0 errores** de consola/página.
- Capturas 412×915 en `.ayp-local/modos/`: `035-admin-sistema.png`, `035-admin-cola.png` y `.ayp-local/modos/galeria.html`.
- `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **29 de 29** aprobadas.
- SDD: `sdd/actualizar-estado.ps1 -GuardarCorte`, `-Comprobar` y `sdd/verificar.ps1 -Entrega 035-endurecimiento` ejecutados al cierre.

## 4. Archivos principales

- `db/migrations/038-endurecimiento.sql`
- `src/soporte/{saldo,cancelaciones,soporte}.ts`, `src/marketing/{promociones,referidos}.ts`, `src/gestion/turno.ts`, `src/despacho/operador.ts`
- `src/lib/{limite,dispositivo,registro,metricas,db}.ts`, `src/cola/cola.ts`, `src/avisos/ciclo.ts`, `src/compra-servidor/http.ts`
- `src/app/api/v1/{salud,salud/lista,metricas,errores}/route.ts`, `src/app/api/v1/admin/[...ruta]/route.ts`, `src/app/error.tsx`, `src/app/admin/{panel-admin,sistema}.tsx`
- `next.config.ts`, `Dockerfile`, `.dockerignore`, `docker-compose.ensayo.yml`, `.env.example`
- `scripts/{respaldo-programado,comprobar-publicacion,ensayar-carga}.mjs`
- `sdd/operacion/{manual-de-operacion,lista-de-publicacion}.md`
- `movil/lib/{api_comun,api_io,api_web}.dart`, `movil/test/sistema_test.dart`
- `tests/integration/{saldo-lotes,limites,cola}.test.mjs`, `tests/e2e/sistema.test.mjs`
- `specs/035-endurecimiento/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-035-endurecimiento.md`, `ESTADO_DEL_PROYECTO.md`

## 5. Desviaciones del plan

- En `tests/e2e/sistema.test.mjs` se capturaron `035-admin-sistema.png` y `035-admin-cola.png` (Admin Sistema y cola fallida); `035-error.png` de `src/app/error.tsx` no se generó como captura separada en el navegador, aunque `src/app/error.tsx` quedó compilado y verificado por TypeScript/build.
- En `next.config.ts`, `output: "standalone"` se activa mediante `QATU_STANDALONE=1` (definido en `Dockerfile`) para que `next start` local de las pruebas E2E y de carga siga funcionando sin advertencias.

## 6. Problemas abiertos

- **Docker no instalado en el equipo:** `docker --version` no está disponible en Windows local, por lo que no se construyó la imagen ni se levantó `docker-compose.ensayo.yml`. Los archivos `Dockerfile`, `.dockerignore` y `docker-compose.ensayo.yml` quedan listos para ejecutarse en un host con Docker.
- **Vulnerabilidades reportadas por `pnpm audit --prod`:** 9 avisos en `next@16.3.8` (`6 moderate`, `1 high`, `2 critical`, resueltos en `>=16.4.1`/`>=16.4.5`). No se actualizó `next` en esta fase para respetar la restricción de no cambiar dependencias sin autorización.

## 7. Decisiones tomadas

- Se mantuvo `QATU_PROXIES_CONFIABLES=0` por defecto en código de producción para evitar falsificación de `X-Forwarded-For`, activando `"1"` únicamente en las pruebas de integración existentes que simulan múltiples IPs locales con `x-forwarded-for`.
- Se usó `TEMPLATE template0` al crear la base temporal de restauración semanal en `scripts/respaldo-programado.mjs` para restaurar un `.dump` completo sobre una base vacía sin colisionar con migraciones previas.
- Se conservó `next@16.3.8` sin agregar dependencias nuevas.

## 8. Datos descargados

- `pnpm audit --prod`: consulta de solo lectura al registro de avisos de seguridad de npm/pnpm (sin descarga de paquetes ni modificación de `node_modules`/`pnpm-lock.yaml`).
- Imágenes Docker (`node:24-slim`, `postgres:17`): **no descargadas** (Docker no instalado localmente).
