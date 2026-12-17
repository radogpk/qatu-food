# Resultado de la fase 040 · Apagado sin cortes, piloto mínimo y ensayo público gratis

**Fase cerrada.** Se corrigieron D1, D2 y D3 de la Adenda 2 con sus pruebas nuevas, se liberó el disco `C:` moviendo `docker_data.vhdx` a `D:\Docker\disk` (`C:` pasó de **0,52 GB** libres a **20,44 GB** tras moverlo y **19,32 GB** libres al cierre) y pasaron en verde todas las verificaciones: `pnpm run typecheck` (**0** errores), `pnpm test` completo (**237 de 237**: 184 integración + 53 E2E en 42 suites tras el último cambio de código), `node scripts/ensayo-docker.mjs` completo (`ok: true`, con `docker compose down -v`), compilación y humo `linux/arm64` con `docker stats` (**559,5 MiB** totales) y `scripts/firmar-apk.ps1` firmado con esquema v2 y verificado con `apksigner`.

## 1. Resumen

- **Parte A (A1–A3):** Apagado ordenado con `SIGTERM` (`NEXT_MANUAL_SIG_HANDLE=1`, `/api/v1/salud` y `/api/v1/salud/lista` en `503` al drenar `QATU_DRENAJE_MS`, único manejador en `src/lib/apagado.ts`), `evaluarSaturacionSeguro` post-`COMMIT` en `try/catch` con cola `evaluar_saturacion` y métrica `qatu_saturation_errors_total`, `INSERT` de eventos condicionados a `rowCount > 0`, revisión de `src/gestion/turno.ts` y regla de pool (`QATU_DB_POOL_MAX=20`) en `scripts/comprobar-publicacion.mjs`.
- **Parte B (B1–B6):** Modos del piloto mínimo (`QATU_PROVEEDOR_PAGOS=ninguno`, `QATU_PROVEEDOR_COMPROBANTES=manual`, `QATU_PROVEEDOR_PUSH=ninguno`, `QATU_INGRESO_COMPRADOR=apagado`), PostgreSQL TLS (`ssl=on`, `uselibpqcompat=true&sslmode=require`, sin puertos publicados), `scripts/desplegar.mjs` con migración previa y rollback, `scripts/firmar-apk.ps1`, `.env.produccion.plantilla`, `sdd/operacion/despliegue-vps.md` y `sdd/operacion/decisiones-pendientes.md`.
- **Parte C (C.2–C.4):** `QATU_ENSAYO_PUBLICO=1` (migración `041-ensayo-publico.sql`, franja fija en web/app/correos, código de invitación en compra y `/admin`, etiqueta «Comercio de prueba», bloqueo de `es_prueba` en `comprobar-publicacion.mjs`, `scripts/sembrar-ensayo-publico.mjs` y `scripts/cerrar-ensayo-publico.mjs`), límites de memoria de 12 GB en `docker-compose.ensayo.yml`, `docker-compose.arm64.yml`, `sdd/operacion/despliegue-oracle.md` y `sdd/operacion/despliegue-tunel.md`.
- **Adenda 2 (D1–D3) y traslado de disco Docker:**
  - **D1:** `scripts/comprobar-publicacion.mjs` soporta `--base` / `--consultar-base` / `--entorno-proceso` y consulta `merchants`, `delivery_riders` y `orders` con `es_prueba=true`; si no puede consultar la base con `QATU_ENSAYO_PUBLICO` apagado, bloquea con `"no se pudo verificar datos de prueba"`. `scripts/desplegar.mjs` y `scripts/ensayo-docker.mjs --conservar` lo ejecutan siempre contra la base.
  - **D2:** `scripts/cerrar-ensayo-publico.mjs` respalda primero con `scripts/respaldo-programado.mjs --solo-una-vez` (aborta si falla), elimina `SAVEPOINT` que ocultaba errores usando `to_regclass` con reporte por tabla, y borra todo dato personal ligado a pedidos `es_prueba` o celulares exclusivos de prueba (`buyers`, `buyer_sessions`, `buyer_addresses`, `buyer_codes`, `legal_acceptances` de `comprador`, `wallet_allocations`, `wallet_movements`, `wallet_promo_debts`, `marketing_referrals`, `marketing_referral_codes`, `marketing_stamp_cards`, `marketing_consents`, `marketing_news`, `support_cases`, `support_evidence`, `order_chat_messages`, `order_reviews`, `payment_proofs`, `push_devices`, `delivery_*`, `complaints`, `admin_audit`, `sms_simulado`, `correo_simulado`, `pilot_waitlist`, `rate_limits`).
  - **D3:** `src/app/api/v1/pedidos/route.ts` compara el código de invitación en tiempo constante con `timingSafeEqual` sobre SHA-256 y cuenta únicamente códigos fallidos con `verificarBloqueoFallosUsuario` + `registrarFalloUsuario` (10 en 10 min por IP y por dispositivo `qf_dev`).
  - **Traslado disco Docker (`C:` → `D:\Docker`):** Se movió `docker_data.vhdx` (20,02 GB) a `D:\Docker\disk\docker_data.vhdx` con enlace de unión en `%LOCALAPPDATA%\Docker\wsl\disk` y `DataFolder` en `settings-store.json`, verificando `docker info` (`DockerRootDir: /var/lib/docker`, `29.10.2`) con las imágenes cacheadas intactas:
    - **Antes:** `C:` usado `236,02 GB` / libre **`0,52 GB`** · `D:` usado `35,5 GB` / libre **`896,01 GB`**.
    - **Tras mover:** `C:` usado `216,1 GB` / libre **`20,44 GB`** · `D:` usado `55,55 GB` / libre **`875,97 GB`**.
    - **Al cierre:** `C:` usado `217,22 GB` / libre **`19,32 GB`** · `D:` usado `59,87 GB` / libre **`871,64 GB`**.

## 2. Tareas

| Tarea | Estado | Evidencia |
| --- | --- | --- |
| T001 (A1) | Cerrada | Integración `src/lib/apagado.ts` en verde; en `ensayo-docker.mjs`, parada normal `stop app1` **50/50** referencias únicas en `6472 ms` y parada abrupta **50/50** (`0` errores). |
| T002 (A2, A3) | Cerrada | `tests/integration/piloto-040.test.mjs` (30 compras concurrentes en `capacity_active=4`, 1 evento `pausa_saturacion`, fallo forzado en evaluador, regla de pool). |
| T003 (B1) | Cerrada | `tests/integration/piloto-040.test.mjs` y `tests/e2e/piloto-040.test.mjs` (modos `ninguno`/`manual`/`apagado` + axe 360/412). |
| T004 (B2–B6) | Cerrada | `ensayo-docker.mjs` completo (`ok: true`, Postgres TLS `ssl=on`, `conexionesTls: 4`, `puertoPublicado: false`, `desplegar.mjs` 50/50 + rollback) y `firmar-apk.ps1` verificado con `apksigner` v2. |
| T005 (C.2 + D1–D3) | Cerrada | `tests/integration/piloto-040.test.mjs` (D1 CLI, D2 respaldo previo y 0 coincidencias en todas las columnas texto/jsonb) y `tests/e2e/piloto-040.test.mjs` (D3: 15 válidos pasan, 11 malos dan `429`). |
| T006 (C.3, C.4) | Cerrada | Build y humo de lectura `linux/arm64` en verde (`11938,5 ms`), `docker stats` totales **559,5 MiB** (cabe en 12 GB), `despliegue-oracle.md` y `despliegue-tunel.md`. |
| T007 (Cierre) | Cerrada | `pnpm run typecheck` (0), `pnpm test` (**237/237** tras el último cambio), `ensayo-docker.mjs` (`ok: true`), `arm64`, `firmar-apk.ps1` y `docker compose down -v`. |

## 3. Pruebas

- `pnpm run typecheck`: **0 errores**.
- `pnpm test` completo (corrido una sola vez después del último cambio de código, `task-5130`, finalizado el **16 dic 2026 a las 19:20:40 hora de Lima**):
  - `test:integracion`: **184/184** en verde (`0` fallos; incluye D1 y D2 en `tests/integration/piloto-040.test.mjs`).
  - `pnpm run build`: compilación limpia en verde (`Next.js 16.5.1`).
  - `test:navegador`: **53/53** en verde en **42** suites E2E (`0` fallos; incluye `040 B1` con axe 360/412 y `040 D3`: 15 pedidos válidos pasan con `200`, 10 códigos malos dan `403` y el 11.º da `429 LIMITE_CODIGO_INVITACION`).
- `node scripts/ensayo-docker.mjs` completo (`2026-12-16T23-08-03-979Z.json`, `"ok": true`, con `docker compose down -v`):
  - Arranque Docker + Caddy TLS con CA local: `92695 ms`.
  - Humo Docker + Caddy HTTPS: `5699 ms`.
  - Carga por Caddy (`pool=20`, `QATU_PROXIES_CONFIABLES=2`): `compradores50Simultaneos` **50/50** referencias únicas, `0` errores 5xx, **`p95PorPasoMs: 914,03 ms`** (`duracionTotalMs: 2760,09 ms`); `dosInstanciasCompartidas.ultimoStatusInstanciaB: 429`.
  - `memoriaDocker`: `ayp-caddy-1` `24,73 MiB`, `ayp-app2-1` `168,1 MiB`, `ayp-app1-1` `146,5 MiB`, `ayp-postgres-1` `237,8 MiB`, `ayp-respaldo-1` `5,535 MiB`.
  - Resistencia caída abrupta (`stop -t 1 app1`): **50/50** exitosas, `deltaOrders: 50`, `0` errores.
  - Parada normal (`stop app1`): **50/50** exitosas, `apagadoMs: 6472 ms`.
  - Despliegue sin cortes (`scripts/desplegar.mjs`): `ok: true`, `app1Ms: 19962`, `app2Ms: 20078`, `50/50` compras exitosas; rollback simulado (`rollback: true`, `fallo_salud_simulado`).
  - PostgreSQL TLS: `ssl: on`, `conexionesTls: 4`, `puertoPublicado: false`; reinicio Postgres recuperado en `4343 ms`; parada `app2` `sigtermMs: 6286`.
  - Verificación XFF normal: `429`; respaldo y restauración en contenedor: `dumpBytes: 399053`, conteos idénticos (`orders: 232`, `merchants: 4`, `products: 7`, `delivery_riders: 6`, `platform_admins: 2`, `admin_audit: 8`).
- Compilación y humo `linux/arm64` (`docker buildx build --platform linux/arm64` + `docker-compose.arm64.yml` + `node scripts/ensayo-docker.mjs --conservar`, informe `2026-12-16T23-24-57-215Z.json`, seguido de `docker compose ... down -v`):
  - `comprobar-publicacion` contra base + `humoSoloLectura` (`--conservar`): `11938,5 ms` (`ok: true`), `pg_dump` `dumpBytes` OK.
  - `docker stats --no-stream` en `linux/arm64`: `ayp-app1-1` `243,7 MiB`, `ayp-app2-1` `216,7 MiB`, `ayp-postgres-1` `79,55 MiB`, `ayp-caddy-1` `16,62 MiB`, `ayp-respaldo-1` `2,918 MiB` (**559,5 MiB** totales, dentro del límite de 12 GB).
- Firma APK de release (`scripts/firmar-apk.ps1` con keystore temporal `.ayp-local/ensayo-keystore.jks` eliminado al terminar junto con `movil/android/key.properties`):
  - `app-release.apk`: `54 992 224` bytes (`52,4 MB`), SHA-256 `21BA1F924DE54F9DDC1F5D7A58F916B8218FAAA9970A3F5F74F71ECB1D85230C`.
  - `apksigner.bat verify --verbose --print-certs`: `Verifies`, esquema v2 (`true`), `Signer #1 certificate DN: CN=Qatu Food Ensayo, O=AYP, L=Huamanga, C=PE`.
- Flutter (`movil/`): `flutter analyze --no-pub` limpio y `flutter test --no-pub --concurrency=1` **31/31** en verde (sin cambios posteriores en `movil/`).
- Respaldos locales: `ensayar-respaldo.mjs` (`305 963` bytes, `3889 ms`) y `respaldo-programado.mjs --solo-una-vez` (`418 357` bytes).

## 4. Archivos principales

- A1–A3: `src/lib/apagado.ts`, `src/lib/db.ts`, `src/instrumentation.ts`, `src/app/api/v1/salud/route.ts`, `src/app/api/v1/salud/lista/route.ts`, `src/compra-servidor/http.ts`, `src/compra-servidor/compras.ts`, `src/tiempos/saturacion.ts`, `src/gestion/turno.ts`, `src/avisos/ciclo.ts`, `src/lib/metricas.ts`, `Dockerfile`, `docker-compose.ensayo.yml`.
- B1–B6: `src/proveedores/{proveedores,comprobantes,push}.ts`, `src/planes/mensualidad.ts`, `src/app/gestion/{plan,panel}.tsx`, `src/app/admin/mensualidades.tsx`, `src/webs/identidad.tsx`, `src/app/cuenta/cuenta.tsx`, `src/compra/carta.tsx`, `scripts/comprobar-publicacion.mjs`, `scripts/docker/pg-tls-entrypoint.sh`, `scripts/desplegar.mjs`, `scripts/firmar-apk.ps1`, `.env.produccion.plantilla`, `sdd/operacion/despliegue-vps.md`, `sdd/operacion/decisiones-pendientes.md`.
- C.2–C.4 + D1–D3: `db/migrations/041-ensayo-publico.sql`, `src/piloto/{ensayo-publico,zona}.ts`, `src/app/layout.tsx`, `src/app/api/v1/piloto/route.ts`, `src/app/api/v1/pedidos/route.ts`, `src/catalogo/{catalogo,inicio}.ts`, `src/vitrina/portada.tsx`, `src/reclamaciones/libro.ts`, `movil/lib/main.dart`, `scripts/sembrar-ensayo-publico.mjs`, `scripts/cerrar-ensayo-publico.mjs`, `scripts/ensayo-docker.mjs`, `docker-compose.arm64.yml`, `sdd/operacion/despliegue-oracle.md`, `sdd/operacion/despliegue-tunel.md`.
- Pruebas: `tests/integration/piloto-040.test.mjs`, `tests/e2e/piloto-040.test.mjs`.

## 5. Desviaciones del plan

- En `src/app/gestion/panel.tsx` se añadió un `useEffect` de recarga cuando `ocupado` vuelve a `false` en la vista `Cierre` para evitar que al cambiar rápido a `Cierre` mientras `Confirmar` sigue en curso se muestre un resumen previo (`tests/e2e/medios-pago.test.mjs`).
- En `scripts/desplegar.mjs` se reemplazó la ejecución de `preparar-produccion.mjs` (diseñada solo para base vacía) por `migrate()` de `scripts/db.mjs`, ya que todo despliegue rotativo sobre una base viva tiene pedidos previos.
- En `scripts/ensayo-docker.mjs` se ajustó `capacity_active=100` (el máximo de `branches_capacity_active_check`), se cerraron pedidos activos previos entre ráfagas de resistencia, se precalentaron las rutas de carrito/pedido antes de la carga y se recreó `postgres` sin `docker-compose.carga.yml` aceptando `:0` en `docker compose port`.
- El keystore temporal `.ayp-local/ensayo-keystore.jks` y `movil/android/key.properties` fueron eliminados en `finally`; ninguna clave quedó en el repositorio ni en este informe.

## 6. Problemas abiertos

- Ninguno en local. Quedan pendientes únicamente las decisiones del fundador en `sdd/operacion/decisiones-pendientes.md` para ejecutar un despliegue real fuera del equipo.

## 7. Decisiones tomadas

- Piloto mínimo sin pasarela (`ninguno`), comprobantes `manual` (SEE-SOL), push `ninguno` e ingreso con código `apagado` (compra como invitado).
- Alojamiento gratuito recomendado para ensayo público: Oracle Cloud Always Free (Ampere A1 2 OCPU / 12 GB ARM64 en Santiago), con Túnel de Cloudflare desde PC como respaldo.

## 8. Datos descargados

- Dentro de la imagen Docker (`x64` y `linux/arm64`) se instalaron únicamente las dependencias declaradas en `pnpm-lock.yaml` mediante `pnpm install --frozen-lockfile` (incluyendo binarios nativos `linux-arm64` para `@next/swc-linux-arm64-gnu@16.5.1`, `@img/sharp-linux-arm64@0.35.5` y `@img/sharp-libvips-linux-arm64@1.3.4/1.3.5`). Docker Desktop ya incluía soporte de emulación QEMU/binfmt para `linux/arm64`, por lo que no fue necesario descargar `tonistiigi/binfmt`.
