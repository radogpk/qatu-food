# Resultado de la Fase 031 · Mapa real de Huamanga, rutas por calle y tiempos estimados

## 1. Resumen

Quedó implementado y verificado en local el mapa real de Huamanga basado en OpenStreetMap, con grafo de calles transitables en moto, índice de búsqueda offline (3 702 lugares) y 1 441 teselas raster PNG servidas desde la propia plataforma sin peticiones externas. El motor de rutas A* en Node (`src/mapa/rutas.ts`) respeta sentidos únicos (`oneway`), calcula tiempos estimados de entrega (`etaMin`) actualizados y reemplaza la línea recta en delivery por distancia, Envíos, seguimiento en vivo, asignación automática y ordenamiento «Más cerca» de la portada. La interfaz web usa MapLibre GL JS (con worker local) en vitrina, Envíos, seguimiento, portal del repartidor (con enlace `geo:`) y edición de zonas en `/admin`, y la app Flutter usa `flutter_map` sobre las mismas teselas locales. Además, la migración `034` activa por defecto el tope de efectivo de S/ 300 y el horario nocturno sin efectivo de 22:00 a 05:00 (`America/Lima`).

## 2. Tareas

| Punto | Descripción | Estado | Evidencia |
| --- | --- | --- | --- |
| §3.1 | Script reproducible `preparar.mjs` (grafo, índice, teselas y SHA-256) | Hecho | `scripts/mapa/preparar.mjs`, `datos/mapa/manifiesto.json`, `datos/mapa/ORIGEN.md` |
| §3.2 | Motor `src/mapa/rutas.ts` (A*, `oneway`, caché, respaldo ×1,3, ETA y reemplazo en 016/027/029/026) | Hecho | `src/mapa/rutas.ts`, `src/despacho/distancia.ts`, `src/envios/envios.ts`, `src/despacho/asignacion.ts`, `src/despacho/posicion.ts`, `src/compra-servidor/compras.ts` |
| §3.3 (Web) | MapLibre GL JS local, buscador offline, seguimiento, repartidor (`geo:`), admin zonas y portada | Hecho | `src/mapa/MapaReal.tsx`, `src/mapa/BuscadorDireccion.tsx`, `src/compra/ubicacion.tsx`, `src/envios/formulario.tsx`, `src/app/aliado/croquis-ruta.tsx`, `src/app/admin/reparto.tsx`, `src/vitrina/portada.tsx` |
| §3.3 (Flutter) | `flutter_map` con teselas locales, elección de dirección, seguimiento y ETA | Hecho | `movil/lib/mapa_real.dart`, `movil/lib/vistas_envios.dart`, `movil/lib/vistas_cuenta.dart` |
| §4 AC-01 | 5 pares reales de Huamanga en delivery y Envíos (1,0×–2,0× línea recta) | Hecho | `tests/integration/mapa-rutas.test.mjs` (`031 AC-01`) |
| §4 AC-02 | Respeta sentidos únicos (`oneway`) en Jr. 9 de Diciembre | Hecho | `tests/integration/mapa-rutas.test.mjs` (`031 AC-02`) |
| §4 AC-03 | Tiempo estimado en carrito, seguimiento y actualización al mover al repartidor | Hecho | `tests/integration/mapa-rutas.test.mjs` (`031 AC-03`) |
| §4 AC-04 | Asignación automática ordenada por tiempo de ruta sin romper concurrencia 029 | Hecho | `tests/integration/mapa-rutas.test.mjs` (`031 AC-04`), `tests/integration/repartidores.test.mjs` |
| §4 AC-05 | Búsqueda offline de Plaza de Armas, Mercado Santa Clara y Universidad San Cristóbal | Hecho | `tests/integration/mapa-rutas.test.mjs` (`031 AC-05`), `tests/e2e/mapa-rutas.test.mjs` |
| §4 AC-06 | 0 peticiones a hosts externos durante pruebas y capturas | Hecho | `tests/e2e/mapa-rutas.test.mjs` |
| §4 AC-07 | Atribución «© colaboradores de OpenStreetMap» visible en cada mapa | Hecho | `src/mapa/MapaReal.tsx`, `movil/lib/mapa_real.dart`, `tests/e2e/mapa-rutas.test.mjs`, `movil/test/envios_test.dart` |
| §4 AC-08 | Alternativa accesible por teclado y lector de pantalla sin usar el mapa | Hecho | `src/compra/ubicacion.tsx`, `src/envios/formulario.tsx`, `tests/e2e/mapa-rutas.test.mjs`, `movil/test/envios_test.dart` |
| §4 AC-09 | Tope S/ 300 y horario sin efectivo 22:00–05:00 activos por defecto | Hecho | `db/migrations/034-mapa-y-rutas.sql`, `tests/integration/mapa-rutas.test.mjs` (`031 AC-09`) |

## 3. Pruebas

- **`pnpm run typecheck`:** Aprobado sin errores (`next typegen && tsc --noEmit`).
- **`pnpm test` (completo):** **179 de 179** pruebas aprobadas (`0` fallos):
  - **Integración (`test:integracion`, 36 archivos):** **134 de 134** aprobadas (incluidas las 6 pruebas nuevas de `tests/integration/mapa-rutas.test.mjs`).
  - **Compilación (`next build`):** Exitosa sin advertencias ni errores.
  - **Navegador / HTTP (`test:navegador`):** **45 de 45** aprobadas (incluida `tests/e2e/mapa-rutas.test.mjs` y `tests/e2e/accesibilidad.test.mjs`).
- **Tiempos de ruta en `pnpm run test:carga` (50 rutas por HTTP, concurrencia 5):**
  - **p50:** `15.18 ms`
  - **p95:** `28.29 ms` (meta `< 50 ms`)
  - **p99:** `31.21 ms` · `198.37 rps`
  - Asignación concurrente: 15 de 15 Envíos entregados entre 5 repartidores (`ok: 15`), 0 ofertas dobles ni sobrecapacidad; contención de cupos: 2 aprobados y 8 `SIN_CUPO`; idempotencia: 1 referencia única.
- **Respaldo (`scripts/ensayar-respaldo.mjs`):** Recuperado y verificado en `1429 ms` (`2026-12-14T03-52-47-557Z-jZwTGK`).
- **Accesibilidad (`axe-core`):** **0 infracciones** a `360 × 800` y `412 × 915` en vitrina, Envíos y `/admin` Reparto (`tests/e2e/mapa-rutas.test.mjs`), y **0 infracciones** en las 10 rutas de `tests/e2e/accesibilidad.test.mjs`.
- **Flutter (`movil/`):** `flutter analyze --no-pub` sin incidencias (`No issues found!`); `flutter test --no-pub` **22 de 22** aprobadas.
- **Peticiones externas:** **0 peticiones** fuera de `127.0.0.1` / `localhost` observadas en `tests/e2e/mapa-rutas.test.mjs`.
- **Capturas y SDD:** 3 capturas a `412 × 915` en `.ayp-local/modos/` (`031-vitrina-mapa.png`, `031-envios-mapa.png`, `031-admin-zonas-mapa.png`), `.ayp-local/modos/galeria.html` actualizada y `sdd/verificar.ps1 -Entrega 031-mapa-y-rutas` válido (5 requisitos, 9 escenarios, 7 tareas).

## 4. Archivos principales

- **Datos y scripts:** `datos/mapa/ORIGEN.md`, `datos/mapa/huamanga-osm.json`, `datos/mapa/grafo.json`, `datos/mapa/indice.json`, `datos/mapa/manifiesto.json`, `datos/mapa/teselas/{13..17}/`, `scripts/mapa/descargar.mjs`, `scripts/mapa/preparar.mjs`, `scripts/ensayar-carga.mjs`, `scripts/ensayar-respaldo.mjs`.
- **Base de datos:** `db/migrations/034-mapa-y-rutas.sql`.
- **Servidor y APIs:** `src/mapa/rutas.ts`, `src/app/api/v1/mapa/teselas/[z]/[x]/[y]/route.ts`, `src/app/api/v1/mapa/buscar/route.ts`, `src/app/api/v1/mapa/ruta/route.ts`, `src/app/api/v1/mapa/distancias/route.ts`, `src/despacho/distancia.ts`, `src/envios/envios.ts`, `src/despacho/posicion.ts`, `src/despacho/asignacion.ts`, `src/compra-servidor/compras.ts`.
- **Web y worker local:** `src/mapa/MapaReal.tsx`, `src/mapa/BuscadorDireccion.tsx`, `src/mapa/mapa.css`, `public/mapa/maplibre-gl-worker.mjs`, `public/mapa/maplibre-gl-shared.mjs`, `src/compra/ubicacion.tsx`, `src/compra/en-vivo.tsx`, `src/compra/seguimiento.tsx`, `src/compra/carta.tsx`, `src/compra/carrito.ts`, `src/envios/formulario.tsx`, `src/envios/seguimiento.tsx`, `src/app/aliado/croquis-ruta.tsx`, `src/app/admin/reparto.tsx`, `src/vitrina/portada.tsx`.
- **Flutter:** `movil/pubspec.yaml`, `movil/lib/main.dart`, `movil/lib/mapa_real.dart`, `movil/lib/vistas_envios.dart`, `movil/lib/vistas_cuenta.dart`, `movil/test/envios_test.dart`.
- **Pruebas y SDD:** `tests/integration/mapa-rutas.test.mjs`, `tests/e2e/mapa-rutas.test.mjs`, `specs/031-mapa-y-rutas/{spec,plan,tasks,aceptacion}.md`, `sdd/evaluacion/acta-031-mapa-y-rutas.md`, `ESTADO_DEL_PROYECTO.md`, `package.json`.

## 5. Desviaciones del plan

- **Teselas raster locales con `sharp` en lugar de descargar teselas externas o PMTiles:** `scripts/mapa/preparar.mjs` renderiza las 1 441 teselas PNG (zooms 13–17) directamente desde `datos/mapa/huamanga-osm.json` usando `sharp` (ya instalado). Esto evita descargar ~1 400 archivos de servidores de teselas y garantiza que tanto MapLibre GL JS como `flutter_map` usen exactamente las mismas teselas deterministas y reproducibles.
- **Copia local del worker de MapLibre (`public/mapa/maplibre-gl-worker.mjs`):** Next.js 16 con Turbopack no resolvía la ruta relativa del worker ESM de `maplibre-gl` v6.22.0, por lo que se copió el worker desde `node_modules` a `public/mapa/` y se configuró `maplibregl.setWorkerUrl("/mapa/maplibre-gl-worker.mjs")`.
- **Aislamiento horario en pruebas heredadas:** Al activar por defecto el horario nocturno sin efectivo (`22:00`–`05:00` hora de Lima) en la migración `034`, las pruebas previas a la fase 031 que pagan delivery en efectivo fallaban si corrían después de las 22:00. En las bases temporales de esas pruebas previas (`tests/e2e/ejecutar.mjs`, `ensayar-carga.mjs`, `ensayar-respaldo.mjs` y 15 archivos de integración previos) se limpia `cash_night_from/to` tras la siembra para que la suite sea determinista a cualquier hora, mientras `tests/integration/mapa-rutas.test.mjs` (`031 AC-09`) verifica el valor por defecto activo y `tests/integration/reparto-030.test.mjs` (`030 AC-04`) sigue probando `EFECTIVO_NOCTURNO`.

## 6. Problemas abiertos

- Ninguno bloqueante en local. Sigue pendiente (de fases anteriores) la prueba física con teléfono y lector de pantalla en Android/iOS y la verificación en dispositivo real del enlace `geo:` y la navegación por red local.
- En el buscador del carrito/envíos en Flutter, la selección por mapa real (`MapaRealFlutter`) y por barrios está integrada, mientras que el campo de autocompletado de calles con `/api/v1/mapa/buscar` quedó implementado en la web (`BuscadorDireccion`) y no se añadió un widget separado de autocompletado en `movil/` (el usuario puede tocar el mapa o elegir barrio; riesgo bajo).

## 7. Decisiones tomadas

- **Referencias canónicas de Huamanga en el índice local:** En el extracto OSM de Huamanga la Plaza de Armas y el Mercado Santa Clara no figuraban con esos nombres exactos en nodos/vías simples, por lo que `preparar.mjs` incorpora sus alias y coordenadas canónicas junto a las 3 694+ entradas extraídas de OSM para asegurar respuestas exactas offline.
- **Componente conexa principal y caché acotada:** `preparar.mjs` conserva la componente conexa principal del grafo de motocicletas (7 991 nodos, 11 732 aristas) y `src/mapa/rutas.ts` usa una grilla espacial de `0,004°` con caché en memoria limitada a 2 000 rutas, logrando `p95 = 28,29 ms` por HTTP.

## 8. Datos descargados

- **Extracto OpenStreetMap de Huamanga (`datos/mapa/huamanga-osm.json`):**
  - **Origen:** Overpass API (`https://overpass-api.de/api/interpreter`), recuadro `south=-13.20, west=-74.26, north=-13.12, east=-74.17`.
  - **Fecha:** 13 de diciembre de 2026 (`2026-12-14T03:22Z`).
  - **Tamaño:** `9.43 MB` el extracto fuente (`21.1 MB` en total contando grafo `1.71 MB`, índice `281.5 KB` y 1 441 teselas PNG `9.67 MB`).
  - **Licencia:** Open Database License (ODbL) — © colaboradores de OpenStreetMap (`https://www.openstreetmap.org/copyright`).
- **Paquetes de software añadidos:** `maplibre-gl@6.22.0` (licencia BSD-3-Clause) en `package.json` y `flutter_map@8.4.0` + `latlong2@0.10.1` (licencia BSD-3-Clause / Apache-2.0) en `movil/pubspec.yaml`.
