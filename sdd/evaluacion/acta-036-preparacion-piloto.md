# Acta de evaluación local · 036 Preparación del piloto y correcciones de la 035

**Corte del 15 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.5.1, Node 24.16.0 y Flutter 3.50.2) la Parte A (A1: clave de límite con `qf_dev` o balde global 50× con advertencia cuando no hay IP confiable, bloqueo de `QATU_PROXIES_CONFIABLES=0` en producción en `comprobar-publicacion.mjs`, y límites por objetivo en código por celular, ingreso y soporte; A2: actualización de `next` a `16.5.1` dejando `pnpm audit --prod` en 0 vulnerabilidades; A3: ruta controlada `/prueba-error` con `QATU_PRUEBAS_URL` para capturar `035-error.png`) y la Parte B completa: migración `039-piloto.sql`, polígono de piloto con lista de espera fuera de zona y metas en `/admin`, alta guiada de comercios en 5 pasos (`/alta-comercio`) con importador CSV/XLSX, documentos de repartidores re-codificados WebP sin EXIF y cifrados AES-256-GCM (403 sin Admin, borrado a 30 días en rechazo y capacitación obligatoria), 5 documentos legales versionados (`/legales`) con marcadores verificados por `comprobar-publicacion.mjs`, `scripts/preparar-produccion.mjs`, `scripts/crear-admin.mjs` con TOTP RFC 6238 y códigos de recuperación de un solo uso, adaptadores reales apagados en `src/proveedores/adaptadores-reales.ts` probados contra simulador HTTP local, Caddy en `docker-compose.ensayo.yml`, guías operativas en `sdd/operacion/` y APK de prueba `--debug`.

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios externos. [Especificación](../../specs/036-preparacion-piloto/spec.md) · [Tareas](../../specs/036-preparacion-piloto/tasks.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **218 de 218 pruebas** (**168 de integración** con PostgreSQL, incluyendo `piloto-a1.test.mjs` 3/3 y `piloto.test.mjs` 7/7, y **50 de navegador/HTTP**, incluyendo `tests/e2e/piloto.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915 en `/prueba-error`, `/alta-comercio`, importador CSV, `/alta-repartidor`, `/zona-piloto`, `/legales` y `/admin` Piloto. Se registraron **0 peticiones externas** y **0 errores** inesperados de consola/página.

**Ensayo de carga (`pnpm run test:carga`) con `next@16.5.1` vs `035` (`next@16.3.8`):**
- **50 compradores simultáneos:** `total: 50`, `referenciasUnicas: 50`, `errores5xx: 0`, `p95PorPasoMs: 297,05 ms` (035: `287,28 ms`, ambos `< 400 ms`), `duracionTotalMs: 1313,4 ms` (035: `1191,98 ms`).
- **2 instancias compartiendo PostgreSQL (`rate_limits`):** `intentos: 11`, `ultimoStatusInstanciaB: 429` (igual que 035).
- **Presupuesto concurrente (30→10):** `aplicados: 10`, `agotados: 9`, p50 **155,6 ms**, p95 **173,93 ms** (035: p50 153,62 ms, p95 175,84 ms).
- **Referidos concurrentes (10→1):** `referidosRegistrados: 1`, `premiosAcreditados: 1`, p50 **37,94 ms**, p95 **38,72 ms** (035: p50 43,58 ms, p95 46,1 ms).
- **Franjas concurrentes (20→4):** `aceptadosSlot: 4`, `llenosSlot: 16`, `liberadosSinDuplicados: 4`, p50 **247,61 ms**, p95 **258,5 ms** (035: p50 267,41 ms, p95 280,51 ms).
- **Saldo concurrente:** `descontadoTotal: 2000`, `saldoFinal: 0`, p50 **156,92 ms**, p95 **194,73 ms** (035: p50 168,49 ms, p95 204,68 ms).

**Respaldos y seguridad:**
- `scripts/ensayar-respaldo.mjs`: `2026-12-15T06-10-51-907Z-lljefq` (`dumpBytes: 305426`, recuperado y verificado en **3521 ms**).
- `scripts/respaldo-programado.mjs --semanal --restaurar-semanal`: `390722` bytes (`orders=143`, `jobs=15`, **2645 ms**).
- `node scripts/comprobar-publicacion.mjs --env .env.example`: `No lista: 15 bloqueo(s)` (incluye `QATU_CORREO_ATENCION`, `QATU_LEGALES`, `QATU_PROXIES_CONFIABLES` mín. 1 en producción y `QATU_METRICAS_TOKEN`).
- `pnpm audit --prod`: **No known vulnerabilities found** (0 críticos, 0 altos, 0 moderados).

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio (0 problemas), `flutter test --no-pub` **29 de 29** aprobadas, y `flutter build apk --debug --dart-define=QATU_API=http://127.0.0.1:3000` generó `movil/build/app/outputs/flutter-apk/app-debug.apk` (`162 513 482` bytes).

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`035-error.png`, `036-alta-comercio.png`, `036-importar-carta.png`, `036-alta-repartidor.png`, `036-admin-documentos.png`, `036-fuera-de-zona.png`, `036-legales.png`, `036-admin-2fa.png`).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · A1 límites sin proxy y objetivos | Pasa en local | Dos `qf_dev` no se bloquean con 0 proxies, celular bloqueado al 4.º código pese a rotar IP, y `comprobar-publicacion.mjs` bloquea 0 en producción. |
| AC-02 · A2 Next.js 16.5.1 y audit | Pasa en local | `next@16.5.1`, 218/218 pruebas en verde y `pnpm audit --prod` sin vulnerabilidades. |
| AC-03 · A3 captura `035-error.png` | Pasa en local | Captura generada en `/prueba-error` (solo activa con `QATU_PRUEBAS_URL`). |
| AC-04 · Zona piloto y lista de espera | Pasa en local | Dirección fuera del polígono recibe `409 FUERA_DE_ZONA_PILOTO` y `/zona-piloto` registra lista de espera. |
| AC-05 · Alta comercio 5 pasos y CSV | Pasa en local | CSV de 40 platos con 3 errores muestra vista previa y errores por fila sin escribir en BD hasta confirmar. |
| AC-06 · Bloqueo de repartidor sin habilitar | Pasa en local | Repartidor sin documentos aprobados ni capacitación queda excluido de ofertas y asignación. |
| AC-07 · Documentos cifrados y 403 | Pasa en local | AES-256-GCM en `driver_documents`, 403/401 sin sesión Admin y borrado a 30 días en rechazo. |
| AC-08 · Marcadores legales | Pasa en local | `comprobar-publicacion.mjs` bloquea mientras falten `[RAZÓN SOCIAL]`, `[RUC]`, `[DOMICILIO]` o `[CORREO]`. |
| AC-09 · `preparar-produccion.mjs` | Pasa en local | Crea base limpia con datos maestros y rechaza `QATU_DEMO=1` o comercios de demostración. |
| AC-10 · 2FA TOTP Admin | Pasa en local | RFC 6238 TOTP obligatorio cuando está activo y códigos de recuperación de un solo uso. |
| AC-11 · Adaptadores reales apagados | Pasa en local | Apagados por defecto (`ADAPTADOR_APAGADO`) y los 5 probados contra simulador HTTP local. |
| AC-12 · APK de prueba y guías | Pasa en local | `app-debug.apk` compilado y guías completas en `sdd/operacion/`. |
