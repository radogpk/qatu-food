# Origen de los datos abiertos del mapa · Huamanga

- **Fuente:** OpenStreetMap (consulta Overpass API `https://overpass-api.de/api/interpreter`).
- **Fecha de descarga:** 13 de diciembre de 2026 (22:22 hora de Lima / 2026-12-14T03:22Z).
- **Recuadro (bbox):** `south=-13.20, west=-74.26, north=-13.12, east=-74.17` (cubre Huamanga, Carmen Alto, San Juan Bautista, Jesús Nazareno y Andrés Avelino Cáceres).
- **Archivo fuente local:** `datos/mapa/huamanga-osm.json` (9.43 MB, 88 165 elementos OSM; SHA-256 `e2d15f96738a66c5ea68f7d26608cef58cb2241fce83ebcc4b62ec99e2e4c9d6`).
- **Licencia de los datos:** Open Database License (ODbL) — © colaboradores de OpenStreetMap (`https://www.openstreetmap.org/copyright`).
- **Productos generados localmente por `scripts/mapa/preparar.mjs`:**
  - `datos/mapa/grafo.json` — grafo de calles transitables en motocicleta.
  - `datos/mapa/indice.json` — índice local de calles, plazas y puntos de referencia con nombre.
  - `datos/mapa/teselas/{z}/{x}/{y}.png` — teselas raster generadas localmente desde el extracto OSM (sin peticiones a servidores externos).
- **Atribución obligatoria:** Todo mapa visible muestra «© colaboradores de OpenStreetMap».
