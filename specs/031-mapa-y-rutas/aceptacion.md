# Aceptación de 031

## AC-01 · 5 pares reales de Huamanga en delivery y Envíos
FR-01, FR-02, FR-03. La distancia por ruta es ≥ línea recta y entre 1,0× y 2,0× en 5 pares reales, y se usa en `tarifaConDistancia` y `cotizarEnvio`.

## AC-02 · Sentidos únicos
FR-02. Jr. 9 de Diciembre (`oneway=yes`): la ruta en sentido contrario rodea la manzana.

## AC-03 · Tiempo estimado actualizado
FR-02, FR-03. `etaMin` aparece en carrito, seguimiento y reparto en vivo, y decrece al acercarse el repartidor.

## AC-04 · Asignación automática por tiempo de ruta
FR-03. `ofrecer` ordena candidatos por duración de ruta al local sin romper las pruebas de concurrencia de 029.

## AC-05 · Búsqueda local sin internet
FR-01, FR-02. Buscar «Plaza de Armas», «Mercado Santa Clara» o «Universidad San Cristóbal» devuelve coordenadas sin internet.

## AC-06 · Cero peticiones a hosts externos
FR-01, FR-04. Durante las pruebas y capturas en navegador no hay peticiones fuera de `127.0.0.1` / `localhost`.

## AC-07 · Atribución de OpenStreetMap visible
FR-04. Todo mapa visible en web y Flutter muestra «© colaboradores de OpenStreetMap».

## AC-08 · Alternativa accesible sin usar el mapa
FR-04. Coordenadas escritas, búsqueda por teclado (`combobox`/`option`) y selector de barrios permiten elegir dirección sin usar el mapa.

## AC-09 · Tope S/ 300 y horario sin efectivo 22:00-05:00 activos por defecto
FR-05. Un operador nuevo tiene `cash_limit_cents=30000`, `cash_night_from='22:00'` y `cash_night_to='05:00'`.
