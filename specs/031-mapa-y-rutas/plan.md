# Plan de implementación 031 · Mapa real de Huamanga, rutas por calle y tiempos estimados

1. **Datos y preparación (`datos/mapa/`, `scripts/mapa/`):**
   - `descargar.mjs`: descarga el extracto OSM de Huamanga desde Overpass API.
   - `preparar.mjs`: genera `grafo.json`, `indice.json`, `teselas/{z}/{x}/{y}.png` (zooms 13–17) con `sharp` y `manifiesto.json` con SHA-256.
2. **Base de datos (`db/migrations/034-mapa-y-rutas.sql`):**
   - Fija `DEFAULT 30000` en `cash_limit_cents` y `DEFAULT '22:00'` / `'05:00'` en `cash_night_from` / `cash_night_to`.
3. **Motor y APIs (`src/mapa/rutas.ts`, `src/app/api/v1/mapa/`):**
   - A* con grilla espacial, caché acotada, respaldo `recorridoM`, `estimarEntregaMin`, `buscarLugares`.
   - Endpoints locales `/api/v1/mapa/teselas/[z]/[x]/[y]`, `/api/v1/mapa/buscar`, `/api/v1/mapa/ruta`, `/api/v1/mapa/distancias`.
   - Integración en `distancia.ts`, `envios.ts`, `posicion.ts`, `asignacion.ts`, `compras.ts`.
4. **Interfaces web y Flutter:**
   - `src/mapa/MapaReal.tsx` (MapLibre GL JS local) y `src/mapa/BuscadorDireccion.tsx` en vitrina, Envíos, seguimiento, repartidor (`geo:`), admin zonas y portada.
   - `movil/lib/mapa_real.dart` (`flutter_map`) en `vistas_envios.dart` y ETA en `vistas_cuenta.dart`.
5. **Verificación:**
   - Integración (`mapa-rutas.test.mjs`), E2E + axe + 0 peticiones externas (`tests/e2e/mapa-rutas.test.mjs`), carga (`ensayar-carga.mjs` con `p95 < 50 ms`), respaldo, Flutter (`analyze` + `test`) y galería actualizada.
