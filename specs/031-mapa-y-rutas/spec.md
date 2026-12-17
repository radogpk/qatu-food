# 031 · Mapa real de Huamanga, rutas por calle y tiempos estimados

Reemplaza el croquis en cuadrícula y las distancias en línea recta por un mapa real de Huamanga con datos abiertos de OpenStreetMap almacenados localmente, motor de rutas por calles en Node (`src/mapa/rutas.ts`) y tiempos estimados de entrega actualizados, sin dependencias de APIs externas de pago. Mantiene por defecto el tope de efectivo de S/ 300 y activa por defecto el horario nocturno sin efectivo de 22:00 a 05:00 (`America/Lima`).

## Requisitos

- FR-01 — Extracto y preparación OSM local. Descarga única del recuadro de Huamanga (`-13.20,-74.26,-13.12,-74.17`) con origen, fecha y licencia en `datos/mapa/ORIGEN.md`. El script `scripts/mapa/preparar.mjs` genera de forma reproducible el grafo de calles transitables en motocicleta (`grafo.json`), el índice de búsqueda local (`indice.json`) y las teselas raster PNG locales (`teselas/{z}/{x}/{y}.png`).
- FR-02 — Motor de rutas y tiempos en servidor. `src/mapa/rutas.ts` calcula la ruta más rápida con A* respetando sentidos únicos (`oneway`) y velocidades por vía, ajusta puntos a la calle más cercana, usa línea recta × 1,3 como respaldo si falla, cachea rutas frecuentes y calcula el tiempo estimado (`estimarEntregaMin`).
- FR-03 — Uso en tarifas, Envíos, asignación y portada. Reemplaza la línea recta en `tarifaConDistancia` (016), `cotizar` / `seguirEnvio` (027), ordenamiento por tiempo de llegada en `ofrecer` (029) y ordenamiento «Más cerca» en portada.
- FR-04 — Mapa real en web y Flutter. MapLibre GL JS (local, sin CDN) en vitrina, Envíos, seguimiento, portal del repartidor (con enlace `geo:`) y editor de zonas en `/admin`; `flutter_map` en `movil/` con las mismas teselas locales. Todo mapa muestra `© colaboradores de OpenStreetMap` y conserva la alternativa accesible sin mapa.
- FR-05 — Reglas por defecto de efectivo. Tope S/ 300 (`30000` céntimos) y horario nocturno sin efectivo `22:00`–`05:00` activos por defecto en `delivery_carriers` (migración `034-mapa-y-rutas.sql`).
