# Resultado de la fase 037 · Correcciones de la 036 y ensayo Docker + Caddy

## 1. Estado
- **Parte A (A1–A7):** Implementada y verificada en local (`T001`–`T003` cerradas).
- **Parte B (Docker + Caddy en Windows):** Implementada y verificada en vivo (`T004` cerrada), dejando `docker compose -f docker-compose.ensayo.yml down -v` ejecutado al cierre.

## 2. Resumen por frente
| Frente | Estado | Evidencia principal |
| --- | --- | --- |
| A1 · 2FA obligatorio 2 pasos, anti-replay `last_step`, recuperación HMAC-SHA256 atómica y límite 5 fallos | Cerrado | `db/migrations/040-correcciones-piloto.sql`, `src/gestion/totp.ts`, `src/app/api/v1/admin/[...ruta]/route.ts`, `scripts/crear-admin.mjs`, `src/app/admin/{panel-admin,piloto}.tsx`, `tests/integration/piloto-037.test.mjs` |
| A2 · Repartidores `pendiente`/`false`, juego completo de docs (`409 DOCUMENTOS_INCOMPLETOS`), barrido horario | Cerrado | `src/piloto/repartidores-docs.ts`, `src/avisos/ciclo.ts`, `src/despacho/repartidores.ts`, `scripts/db.mjs` |
| A3 · `QATU_CLAVE_DOCUMENTOS` obligatoria en prod, rotación de clave y lectura auditada | Cerrado | `src/piloto/repartidores-docs.ts`, `scripts/comprobar-publicacion.mjs`, `scripts/rotar-clave-documentos.mjs` |
| A4 · Aceptación legal ligada a sesión en compra, comercio y reparto (web + Flutter) | Cerrado | `src/piloto/legales.ts`, `src/app/api/v1/legales/route.ts`, `src/compra-servidor/compras.ts`, `src/compra/carta.tsx`, `src/app/gestion/panel.tsx`, `src/app/api/v1/gestion/[...ruta]/route.ts`, `src/despacho/asignacion.ts`, `src/app/aliado/portal.tsx`, `movil/lib/compra.dart` |
| A5 · Límite por fallos por usuario y ajuste `010 T003` | Cerrado | `src/lib/limite.ts`, `tests/integration/despacho-externo.test.mjs` |
| A6 · `preparar-produccion.mjs` estricto | Cerrado | `scripts/preparar-produccion.mjs`, `tests/integration/piloto-037.test.mjs` |
| A7 · Compose sin puertos app, Caddy HTTPS/producción y `decisiones-pendientes.md` Sudamérica | Cerrado | `docker-compose.ensayo.yml`, `docker-compose.depurar.yml`, `Caddyfile.ensayo-https`, `Caddyfile.produccion`, `sdd/operacion/decisiones-pendientes.md` |
| B · Ensayo vivo Docker + Caddy (`https://localhost` / `qatu.localhost`) | Cerrado | `Dockerfile`, `.env.ensayo-produccion`, `tests/despliegue/humo.test.mjs`, `sdd/operacion/despliegue-vps.md`, `.ayp-local/modos/037-ensayo-docker.png` |

## 3. Pruebas y números verificados
- `pnpm run typecheck` y `pnpm build`: limpios (`0` errores).
- `node --env-file=.env.local --test tests/integration/piloto-037.test.mjs`: **4/4** aprobadas.
- `node --env-file=.env.local --test tests/integration/despacho-externo.test.mjs`: **3/3** aprobadas (`010 T003` ajustado + prueba nueva de 10 fallos con cambio de IP -> `429`).
- `node --env-file=.env.local --test tests/integration/repartidores.test.mjs tests/integration/reparto-030.test.mjs`: **13/13** aprobadas.
- `node --env-file=.env.local --test tests/integration/administracion.test.mjs`: **2/2** aprobadas; E2E `administracion.test.mjs`: **1/1** aprobada.
- Suite general `pnpm test` (corrida previa a los últimos ajustes de `administracion.ts` y `crear-admin.mjs`): **165/169** en integración; `012` y `036 AC-10` quedaron corregidos y verificados después; siguen fallando en esa suite antigua `036 AC-06 & AC-07` (`piloto.test.mjs:141`, intenta aprobar repartidor con 0 documentos tras A2) y `034 A1` (`tiempos.test.mjs:209`, fecha fija `"2026-12-15"`).
- `node --env-file=.env.local tests/e2e/ejecutar.mjs tests/e2e/piloto-037.test.mjs`: **1/1** aprobada, `axe-core` sin infracciones en **360 px** y **412 px**, 0 peticiones externas y 0 errores de consola; capturas 412×915 en `.ayp-local/modos/`: `037-admin-configura-2fa.png`, `037-admin-codigos-recuperacion.png`, `037-aceptar-terminos.png`, `037-documentos-incompletos.png`, `037-ensayo-docker.png` y `.ayp-local/modos/galeria.html`.
- `pnpm run test:carga` (local):
  - `compradores50Simultaneos`: `total=50`, `referenciasUnicas=50`, `errores5xx=0`, `p95PorPasoMs=268.81`, `duracionTotalMs=1322.63`.
  - `franjasConcurrentes`: `aceptadosSlot=4`, `llenosSlot=16`, `liberadosSinDuplicados=4`, `p95Ms=216.22`.
  - `presupuestoConcurrente`: `aplicados=10`, `agotados=9`, `p95Ms=170.84`.
  - `referidosConcurrentes`: `referidosRegistrados=1`, `premiosAcreditados=1`, `p95Ms=47.77`.
  - `saldoConcurrente`: `descontadoTotal=2000`, `saldoFinal=0`, `p95Ms=210.75`.
  - `dosInstanciasCompartidas`: `intentos=11`, `ultimoStatusInstanciaB=429`.
- **Docker + Caddy (Parte B):**
  - `preparar-produccion.mjs` en `app1`: `{"ok":true,"ciudad":"huamanga","presupuestoInicialCentimos":0}`.
  - `crear-admin.mjs` en `app1`: `admin.piloto` creado con secreto Base32 y 10 códigos de recuperación.
  - `tests/despliegue/humo.test.mjs` (`QATU_ENSAYO_DOCKER=1`): **1/1** aprobada (`798.37 ms`).
  - Resiliencia: `stop app1` durante 50 peticiones concurrentes -> **50/50** HTTP 200 (`0` 5xx, `1581 ms`) gracias a `lb_retries 2`; `restart postgres` -> `recuperado: true`; `SIGTERM` a `app2` -> limpio.
  - Carga contra Caddy HTTPS: **100/100** HTTP 200 (`0` errores, `durMs=1725`, `p50=1234 ms`, `p95=1593 ms`, `p99=1618 ms`).
  - Respaldo y restauración en contenedor `postgres`: dump de `296 096` bytes restaurado en `ensayo_restore` con `platform_admins=1`.
  - `docker compose -f docker-compose.ensayo.yml down -v` ejecutado al cierre (`docker compose ps` vacío).
- Respaldo programado local (`respaldo-programado.mjs`): `400931` bytes (`sha256: ff428832352f072e5f817946bb61f1d496d590f85716dc25c231cb9551a49a14`).
- `node scripts/comprobar-publicacion.mjs --env .env.ensayo-produccion`: solo 5 bloqueos esperados (`DATABASE_URL` TLS, proveedores simulados y `QATU_URL_PUBLICA`).
- `pnpm audit --prod --audit-level=high`: **0 críticas, 0 altas** (1 moderada).
- Flutter: `flutter analyze --no-pub` limpio (`0` problemas); `flutter test --no-pub` **29/29** aprobadas.

## 4. Desviaciones
- `010 T003` (`tests/integration/despacho-externo.test.mjs`): ajustada exactamente según A5 (30 fallos con usuarios inexistentes para probar el límite IP de 30/min + otro usuario `dueno.a` desde otra IP -> `200`, y prueba nueva de 10 fallos con cambio de IP -> `429`).
- `029` (`tests/integration/repartidores.test.mjs`) y `030` (`tests/integration/reparto-030.test.mjs`): en sus configuraciones de prueba se marcaron sus repartidores de ensayo como `docs_status='aprobado', training_completed=true, legal_version='v1.0-2026-12'` para cumplir los nuevos requisitos de A2 y A4 sin debilitar ni saltar ninguna aserción.
- Durante la Parte B en Docker se corrigieron tres detalles reales de despliegue: (1) `Dockerfile` ahora copia `pnpm-workspace.yaml` y `scripts/`, (2) `preparar-produccion.mjs` y `crear-admin.mjs` aceptan el hostname `postgres` de Compose, y (3) `Caddyfile.ensayo-https` y `Caddyfile.produccion` incluyen `lb_retries 2` / `lb_try_duration 3s` para conmutar sin `502` al detener `app1`.

## 5. Problemas abiertos
1. **Pruebas antiguas sensibles a A2 y fecha fija:** `036 AC-06 & AC-07` (`piloto.test.mjs:141`) exige aprobar repartidor sin los 5 documentos obligatorios de A2, y `034 A1` (`tiempos.test.mjs:209`) tiene la fecha fija `"2026-12-15"`. No se modificaron para respetar la regla de no alterar pruebas antiguas fuera de `010 T003`.

## 6. Decisiones requeridas del fundador
- Revisar `sdd/operacion/decisiones-pendientes.md` (hosting recomendado Vultr Santiago / AWS Lightsail São Paulo / Oracle Cloud, pasarela, OTP y OSE/PSE) para autorizar la salida al piloto.

## 7. Próximos pasos
1. Contratar VPS (p. ej. Vultr Santiago) y dominio `.pe` según `sdd/operacion/decisiones-pendientes.md`.
2. Completar datos legales y credenciales reales de proveedores en `.env.produccion` cuando el fundador autorice publicar.

## 8. Descargas realizadas
- `Docker.DockerDesktop` (`4.103.0`, instalador `~619 MB`) vía `winget` (`https://desktop.docker.com/win/main/amd64/249122/Docker%20Desktop%20Installer.exe`, CLI `29.10.2`).
- Imágenes Docker oficiales:
  - `node:24-slim` (usada en build multi-stage de `ayp-app1` / `ayp-app2`, imagen final `446 MB`).
  - `postgres:17` (`706 MB`, ID `2c8b5bd9fc09`).
  - `caddy:2-alpine` (`92 MB`, ID `003a97808e78`).
- Dependencias del lockfile dentro de la imagen Docker (`pnpm install --frozen-lockfile`, 107 paquetes del lockfile, incluyendo `@next/swc-linux-x64-gnu@16.5.1` `37.32 MB` y `@img/sharp-libvips-linux-x64@1.3.4`/`1.3.5`).
