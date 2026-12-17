# Acta de evaluación local · 035 Endurecimiento para producción y correcciones de la 034

**Corte del 14 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.3.8, Node 24.16.0 y Flutter 3.50.2) la Parte A (correcciones A1–A5: lotes FIFO `wallet_allocations` sin consumo por lotes vencidos, reverso por lote con vencimiento original mínimo de 7 días y tabla `wallet_promo_debts`, liberación idempotente de presupuesto mensual al cancelar o devolver, `QATU_PROXIES_CONFIABLES` en `clienteIp` con valor 0 por defecto, y cookie `qf_dev` HttpOnly firmada con HMAC-SHA256) y la Parte B completa: migración `038-endurecimiento.sql`, límites compartidos en PostgreSQL (`UNLOGGED rate_limits`), cola persistente (`jobs` con `FOR UPDATE SKIP LOCKED`, retroceso exponencial, 5 intentos y reintento desde Admin), elección de líder (`pg_try_advisory_lock`) en el barrido periódico, registro JSON estructurado con enmascaramiento de PII y `X-Request-Id`, `/api/v1/salud`, `/api/v1/salud/lista`, `/api/v1/metricas` (Prometheus con `QATU_METRICAS_TOKEN`), `/api/v1/errores` + `src/app/error.tsx`, cabeceras CSP estricta y HSTS en `next.config.ts`, apagado ordenado en `SIGTERM`/`SIGINT`, `scripts/respaldo-programado.mjs` (retención 7/4/3 y restauración semanal), `Dockerfile`, `.dockerignore`, `docker-compose.ensayo.yml`, pestaña «Sistema» en `/admin`, `sdd/operacion/manual-de-operacion.md` y cliente `x-qf-device` + `reportarErrorCliente` en Flutter (`movil/`).

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios externos. [Especificación](../../specs/035-endurecimiento/spec.md) · [Tareas](../../specs/035-endurecimiento/tasks.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **207 de 207 pruebas** (**158 de integración** con PostgreSQL, incluyendo `saldo-lotes.test.mjs` 3/3, `limites.test.mjs` 2/2 y `cola.test.mjs` 2/2, y **49 de navegador/HTTP**, incluyendo `tests/e2e/sistema.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915 en `/admin` Sistema. Se registraron **0 peticiones externas** y **0 errores** de consola/página.

**Ensayo de carga (`pnpm run test:carga`):**
- **50 compradores simultáneos:** `total: 50`, `referenciasUnicas: 50`, `errores5xx: 0`, `p95PorPasoMs: 287,28 ms`, `duracionTotalMs: 1191,98 ms`.
- **2 instancias compartiendo PostgreSQL (`rate_limits`):** `intentos: 11` (6 en instancia A + 5 en instancia B), `ultimoStatusInstanciaB: 429`.
- **Presupuesto concurrente / Referidos / Franjas / Saldo:** `aplicados: 10` (p95 **175,84 ms**), `referidosRegistrados: 1` (p95 **46,1 ms**), `aceptadosSlot: 4` (p95 **280,51 ms**), `descontadoTotal: 2000`/`saldoFinal: 0` (p95 **204,68 ms**).

**Respaldos:**
- `scripts/ensayar-respaldo.mjs`: `2026-12-15T04-27-23-249Z-4lv0Zp` (`dumpBytes: 292972`, recuperado y verificado en **3192 ms**).
- `scripts/respaldo-programado.mjs --semanal --restaurar-semanal`: `.dump` + `.sha256` (`343358` bytes), restauración temporal verificada (`orders=69`, `jobs=1`, **1779 ms**).

**Seguridad y dependencias:**
- `node scripts/comprobar-publicacion.mjs --env .env.example`: `No lista: 13 bloqueo(s)` (incluye `QATU_PROXIES_CONFIABLES` y `QATU_METRICAS_TOKEN`).
- `pnpm audit --prod`: `9 vulnerabilities found` (6 moderate, 1 high, 2 critical en `next` 16.3.8, corregidas en `>=16.4.1`/`>=16.4.5`; sin añadir ni actualizar dependencias npm en esta fase).
- Docker no está instalado en este equipo: `Dockerfile`, `.dockerignore` y `docker-compose.ensayo.yml` quedan listos para verificación en entorno con Docker.

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio (0 problemas) y `flutter test --no-pub` **29 de 29** aprobadas (`sistema_test.dart` verifica `x-qf-device` persistente y `reportarErrorCliente` a `/api/v1/errores`).

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`035-admin-sistema.png`, `035-admin-cola.png`).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · Parte A (A1–A5) | Pasa en local | Lotes FIFO, reverso por lote y deuda promocional, liberación idempotente de presupuesto, `QATU_PROXIES_CONFIABLES=0` y `qf_dev` HMAC HttpOnly. |
| AC-02 · Límites compartidos entre instancias | Pasa en local | 6 intentos en instancia A + 5 en instancia B producen `429` en el intento 11 mediante `rate_limits`. |
| AC-03 · Líder único en barrido | Pasa en local | `pg_try_advisory_lock` asegura ejecución única entre corredores concurrentes (`cola.test.mjs`). |
| AC-04 · Cola persistente y reintento | Pasa en local | Reintentos exponenciales hasta 5 intentos, paso a `fallido` y reencolado desde `/admin` Sistema. |
| AC-05 · Registro JSON sin PII | Pasa en local | Teléfonos y correos enmascarados en logs y en `client_errors`; cabecera `X-Request-Id` presente. |
| AC-06 · Sonda y métricas protegidas | Pasa en local | `/api/v1/salud` (200), `/api/v1/salud/lista` (200/503), `/api/v1/metricas` (401 sin token, 200 Prometheus con token). |
| AC-07 · Cabeceras de seguridad | Pasa en local | CSP sin `unsafe-eval`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`. |
| AC-08 · Apagado ordenado `SIGTERM` | Implementado en local | `src/lib/db.ts` y `src/avisos/ciclo.ts` detienen el ciclo y cierran el pool limpiamente ante `SIGTERM`/`SIGINT`. |
| AC-09 · Respaldo programado 7/4/3 | Pasa en local | Copia `.dump` + `.sha256`, retención y restauración semanal temporal verificada en **1779 ms**. |
| AC-10 · 50 compradores simultáneos | Pasa en local | 50 referencias únicas, 0 errores 5xx, `p95PorPasoMs = 287,28 ms` (< 400 ms). |
| AC-11 · Docker / Compose | Archivos listos (sin Docker local) | `Dockerfile`, `.dockerignore` y `docker-compose.ensayo.yml` creados; construcción de imagen pendiente por ausencia de Docker en el equipo. |
| AC-12 · Manual de operación y Flutter | Pasa en local | `sdd/operacion/manual-de-operacion.md` completo y `flutter test --no-pub` 29/29 aprobadas. |
