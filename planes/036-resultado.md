# Resultado de la fase 036 · Preparación del piloto y correcciones de la 035

## 1. Resumen

Se completó en local la fase 036 (`planes/036-preparacion-piloto.md`), resolviendo primero la Parte A (A1: clave de límite con `qf_dev` o balde global 50× con advertencia cuando `QATU_PROXIES_CONFIABLES=0`, bloqueo de `0` en producción en `comprobar-publicacion.mjs`, y límites por objetivo para códigos por celular, login y soporte; A2: actualización de `next` a `16.5.1` dejando `pnpm audit --prod` con 0 vulnerabilidades; A3: ruta controlada `/prueba-error` para generar `035-error.png`) y luego la Parte B completa: migración `039-piloto.sql`, polígono de piloto con lista de espera fuera de zona y metas en `/admin`, alta guiada de comercios en 5 pasos (`/alta-comercio`) con importador CSV/XLSX y plantilla, documentos de repartidores WebP sin EXIF cifrados con AES-256-GCM (acceso exclusivo Admin, rechazo con borrado a 30 días y capacitación obligatoria), 5 documentos legales versionados (`/legales`) con marcadores bloqueados por `comprobar-publicacion.mjs`, `scripts/preparar-produccion.mjs`, `scripts/crear-admin.mjs` con 2FA TOTP RFC 6238 y códigos de recuperación de un solo uso, adaptadores reales apagados en `src/proveedores/adaptadores-reales.ts` probados contra simulador HTTP local, Caddy en `docker-compose.ensayo.yml`, guías operativas en `sdd/operacion/` y APK de prueba `--debug`. Expediente SDD asignado: `specs/036-preparacion-piloto/`.

## 2. Tareas

| Punto | Estado | Evidencia |
| --- | --- | --- |
| A1 · Límites sin proxy, `qf_dev` y objetivos | Cerrado | `src/lib/{limite,dispositivo}.ts`, `scripts/comprobar-publicacion.mjs`, `src/app/api/v1/{cuenta,gestion,operador,seguimiento}/`, `tests/integration/piloto-a1.test.mjs` |
| A2 · Actualización Next.js `16.5.1` y audit | Cerrado | `package.json`, `pnpm-lock.yaml`, `pnpm audit --prod` (0 vulnerabilidades) |
| A3 · Captura `035-error.png` | Cerrado | `src/app/prueba-error/page.tsx`, `tests/e2e/piloto.test.mjs`, `.ayp-local/modos/035-error.png` |
| B1 · Zona piloto, lista de espera y metas | Cerrado | `db/migrations/039-piloto.sql`, `src/piloto/zona.ts`, `src/compra-servidor/compras.ts`, `src/app/zona-piloto/page.tsx`, `src/app/admin/piloto.tsx` |
| B2 · Alta guiada comercios e importador CSV/XLSX | Cerrado | `src/piloto/alta-comercio.ts`, `src/app/api/v1/piloto/alta-comercio/route.ts`, `src/app/alta-comercio/{page,alta-comercio}.tsx` |
| B3 · Documentos repartidores cifrados y capacitación | Cerrado | `src/piloto/repartidores-docs.ts`, `src/despacho/asignacion.ts`, `src/app/api/v1/{operador,admin}/[...ruta]/route.ts`, `src/app/alta-repartidor/page.tsx` |
| B4 · Legales versionados y marcadores | Cerrado | `src/piloto/legales.ts`, `src/app/legales/page.tsx`, `src/app/api/v1/legales/route.ts`, `scripts/comprobar-publicacion.mjs` |
| B5 · `preparar-produccion.mjs`, `crear-admin.mjs` y 2FA | Cerrado | `scripts/preparar-produccion.mjs`, `scripts/crear-admin.mjs`, `src/gestion/totp.ts`, `src/app/admin/panel-admin.tsx` |
| B6 · Adaptadores reales apagados y simulador | Cerrado | `src/proveedores/adaptadores-reales.ts`, `tests/integration/piloto.test.mjs` |
| B7 · Caddy, guías y APK debug | Cerrado (compose sin ejecutar por falta de Docker local) | `Caddyfile.ensayo`, `docker-compose.ensayo.yml`, `sdd/operacion/{proveedores,despliegue-vps,ensayo-piloto,decisiones-pendientes}.md`, `movil/build/app/outputs/flutter-apk/app-debug.apk` |

## 3. Pruebas

- `pnpm run typecheck`: aprobado sin errores.
- `pnpm test` completo: **218 de 218 pruebas aprobadas** (**168 de integración** con PostgreSQL incluyendo `piloto-a1.test.mjs` 3/3 y `piloto.test.mjs` 7/7 + **50 E2E en navegador/HTTP** incluyendo `tests/e2e/piloto.test.mjs`).
- `pnpm run test:carga` con `next@16.5.1` (comparado vs 035 en `next@16.3.8`):
  - **50 compradores simultáneos:** `total: 50`, `referenciasUnicas: 50`, `errores5xx: 0`, `p95PorPasoMs: 297,05 ms` (035: `287,28 ms`), `duracionTotalMs: 1313,4 ms` (035: `1191,98 ms`).
  - **2 instancias compartiendo PostgreSQL:** `intentos: 11`, `ultimoStatusInstanciaB: 429` (igual que 035).
  - **Presupuesto concurrente (30→10):** `aplicados: 10`, `agotados: 9`, p50 **155,6 ms**, p95 **173,93 ms** (035: p50 153,62 ms, p95 175,84 ms).
  - **Referidos concurrentes (10→1):** `referidosRegistrados: 1`, `premiosAcreditados: 1`, p50 **37,94 ms**, p95 **38,72 ms** (035: p50 43,58 ms, p95 46,1 ms).
  - **Franjas concurrentes (20→4):** `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **247,61 ms**, p95 **258,5 ms** (035: p50 267,41 ms, p95 280,51 ms).
  - **Saldo concurrente:** `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **156,92 ms**, p95 **194,73 ms** (035: p50 168,49 ms, p95 204,68 ms).
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: aprobado (`2026-12-15T06-10-51-907Z-lljefq`, `dumpBytes: 305426`, recuperado y verificado en **3521 ms**).
- `node --env-file=.env.local scripts/respaldo-programado.mjs --semanal --restaurar-semanal`: aprobado (`390722` bytes, `orders=143`, `jobs=15`, **2645 ms**).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: `No lista: 15 bloqueo(s)` (incluye `QATU_CORREO_ATENCION`, `QATU_LEGALES`, `QATU_PROXIES_CONFIABLES` mín. 1 en producción y `QATU_METRICAS_TOKEN`).
- `pnpm audit --prod`: **No known vulnerabilities found** (0 críticos, 0 altos, 0 moderados).
- `axe-core` a 360×800 y 412×915: **0 infracciones** en `/prueba-error`, `/alta-comercio`, importador CSV, `/alta-repartidor`, `/zona-piloto`, `/legales` y `/admin` Piloto; **0 peticiones externas** y **0 errores** inesperados de consola.
- Capturas 412×915 en `.ayp-local/modos/`: `035-error.png`, `036-alta-comercio.png`, `036-importar-carta.png`, `036-alta-repartidor.png`, `036-admin-documentos.png`, `036-fuera-de-zona.png`, `036-legales.png`, `036-admin-2fa.png` y `.ayp-local/modos/galeria.html`.
- `flutter analyze --no-pub` limpio (0 problemas), `flutter test --no-pub` **29 de 29** aprobadas y `flutter build apk --debug --dart-define=QATU_API=http://127.0.0.1:3000` (`app-debug.apk`, `162 513 482` bytes).
- SDD: `sdd/actualizar-estado.ps1 -GuardarCorte`, `-Comprobar` y `sdd/verificar.ps1 -Entrega 036-preparacion-piloto` ejecutados al cierre.

## 4. Archivos principales

- `db/migrations/039-piloto.sql`
- `src/lib/{limite,dispositivo}.ts`, `src/gestion/totp.ts`, `src/proveedores/adaptadores-reales.ts`
- `src/piloto/{zona,alta-comercio,repartidores-docs,legales}.ts`
- `src/compra-servidor/compras.ts`, `src/despacho/asignacion.ts`
- `src/app/api/v1/{piloto/route,piloto/alta-comercio/route,legales/route,admin/[...ruta]/route,operador/[...ruta]/route,cuenta/[...ruta]/route,gestion/[...ruta]/route,seguimiento/[token]/soporte/route}.ts`
- `src/app/{prueba-error/page,alta-comercio/page,alta-comercio/alta-comercio,alta-repartidor/page,zona-piloto/page,legales/page,admin/panel-admin,admin/piloto}.{ts,tsx}`
- `scripts/{comprobar-publicacion,preparar-produccion,crear-admin,ensayar-carga}.mjs`, `Caddyfile.ensayo`, `docker-compose.ensayo.yml`, `.env.example`
- `sdd/operacion/{proveedores,despliegue-vps,ensayo-piloto,decisiones-pendientes}.md`
- `tests/integration/{piloto-a1,piloto,limites,publicacion,tiempos,mapa-rutas}.test.mjs`, `tests/e2e/{piloto,mapa-rutas}.test.mjs`
- `specs/036-preparacion-piloto/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-036-preparacion-piloto.md`, `ESTADO_DEL_PROYECTO.md`

## 5. Desviaciones del plan

- Se elevó el límite por objetivo de login por usuario (`gestion-login-usuario` y `operador-login-usuario`) a `35` intentos cada `10` minutos para no romper el ensayo existente `010 T003` (que realiza 30 intentos fallidos seguidos), manteniendo protección frente a rotación de IPs.
- Se cargó `sharp` de forma diferida dentro de `subirDocumentoRepartidor` para evitar que los hooks de resolución ESM/CJS de las pruebas de integración existentes intercepten `detect-libc`.

## 6. Problemas abiertos

- **Docker no instalado en el equipo:** `docker-compose.ensayo.yml` (con Caddy) y `Dockerfile` quedan listos para probar en un host con Docker; no se levantaron en este equipo por ausencia de Docker.

## 7. Decisiones tomadas

- Se mantuvo `Caddyfile.ensayo` en HTTP (`:80`) para pruebas locales y se documentó el dominio HTTPS automático en `sdd/operacion/despliegue-vps.md`.
- Se implementó TOTP RFC 6238 y cifrado AES-256-GCM usando exclusivamente `node:crypto` sin añadir dependencias npm.
- Se mantuvo `QATU_PROVEEDORES_REALES_ACTIVOS=0` por defecto en código y `.env.example`.

## 8. Datos descargados

- **Actualización npm (`pnpm add next@16.5.1`):**
  - `next@16.5.1` (`45.51 MB`)
  - `@next/swc-win32-x64-msvc@16.5.1` (`38.53 MB`)
  - `@img/sharp-win32-x64@0.35.6` (`8.67 MB`)
- **Artefactos de Android/Gradle para APK de prueba (`flutter build apk --debug`):**
  - `CMake 3.22.1` (`C:\Users\luisg\AppData\Local\Android\Sdk\cmake\3.22.1`, descargado automáticamente por Gradle durante `assembleDebug`)
  - Salida local compilada: `movil/build/app/outputs/flutter-apk/app-debug.apk` (`162 513 482` bytes).
