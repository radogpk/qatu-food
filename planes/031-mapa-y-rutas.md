# Fase 031 · Mapa real de Huamanga, rutas por calle y tiempos estimados

**Autor del plan:** Claude · **Fecha:** 14 dic 2026 · **Implementa:** Antigravity · **Resultado en:** `planes/031-resultado.md`

## 1. Contexto

Qatu Food (antes AYP) está en `F:\PROYECTOS\AYP`: Next.js 16 + PostgreSQL local, pnpm, Node 24, Windows; cliente Flutter en `movil/` (paquete `qatu_food`, id `pe.qatu.food`). Lee primero `AGENTS.md`, `ESTADO_DEL_PROYECTO.md`, `planes/README.md` y las actas `sdd/evaluacion/acta-016-*`, `acta-017-*`, `acta-027-*`, `acta-029-*` y `acta-030-*`.

Hoy el mapa es un croquis en cuadrícula y las distancias son en línea recta. Las apps grandes (Uber Eats, DiDi Food, Rappi, PedidosYa) usan un mapa real, cobran el envío por distancia de ruta y muestran un tiempo estimado que se actualiza. Esta fase lleva eso a Qatu Food sin depender de servicios de pago.

## 2. Decisiones ya tomadas (no volver a preguntar)

| Tema | Decisión | Base |
| --- | --- | --- |
| Tope de efectivo por repartidor | Se mantiene **S/ 300** por defecto, configurable por operador | Práctica de las plataformas con pago contra entrega: un tope bajo reduce riesgo de robo y de deuda |
| Horario nocturno sin efectivo | **Activo por defecto de 22:00 a 05:00** (America/Lima), configurable por operador y desactivable | PedidosYa en Uruguay dejó de aceptar efectivo de noche por seguridad (2026) |
| Fuente del mapa | **OpenStreetMap**, datos guardados en el proyecto, sin API de pago | Uso libre con atribución (ODbL); funciona sin internet y sin costo por consulta |
| Motor de rutas | **Propio, en Node**, sobre el grafo de calles de Huamanga | La ciudad es pequeña; evita instalar OSRM/Docker en Windows |
| Atribución | Texto visible «© colaboradores de OpenStreetMap» en todo mapa | Obligatorio por la licencia ODbL |

Aplica también las dos primeras decisiones en esta fase si no están ya así (revisa `scripts`, semilla y valores por defecto del operador).

**Descarga autorizada en esta fase:** solo datos abiertos de OpenStreetMap para el recuadro de Huamanga (aprox. lat −13.20 a −13.12, lon −74.26 a −74.18, ajústalo para cubrir Huamanga, Carmen Alto, San Juan Bautista, Jesús Nazareno y Andrés Avelino Cáceres), y teselas o estilos de mapa con licencia libre. Tamaño total esperado: menos de 60 MB. Guarda origen, fecha y licencia en `datos/mapa/ORIGEN.md`. Nada más se descarga ni se envía fuera del equipo.

## 3. Alcance

### 3.1 Datos del mapa
- Script `scripts/mapa/preparar.mjs` que, a partir del extracto OSM guardado en `datos/mapa/`, genere:
  - el grafo de calles transitables en moto (respeta sentido único `oneway`, excluye `footway`, `steps`, `path` salvo que sean la única vía al destino; velocidades por tipo de vía);
  - un índice de búsqueda de calles, plazas y puntos de referencia con nombre (mercados, parques, iglesias, universidades) para buscar direcciones sin internet;
  - las teselas del mapa para el recuadro (PMTiles vectoriales o raster) servidas por la propia plataforma.
- El script es reproducible: misma entrada, misma salida, con huella SHA-256 anotada.

### 3.2 Rutas y tiempos (servidor)
- Módulo `src/mapa/rutas.ts`: ruta más rápida entre dos puntos (A* o Dijkstra) con distancia en metros, duración estimada y la polilínea. Ajusta cada punto a la calle más cercana.
- Tiempo estimado de entrega = espera en el local (tiempo de preparación del pedido o estimado de la sede) + ruta repartidor→local + ruta local→cliente. Se recalcula al aceptar, al recoger y con cada ubicación nueva del repartidor (017).
- Reemplaza la línea recta en: tarifa de delivery por distancia (016), tarifa de Envíos (027), cercanía en la asignación automática (029) y filtro «Más cerca» de la portada (026). Si la ruta falla, usa la línea recta × 1,3 y registra el caso.
- Caché de rutas frecuentes en memoria con límite de tamaño.
- Meta de rendimiento: p95 < 50 ms por ruta en este equipo; mídelo en `scripts/ensayar-carga.mjs`.

### 3.3 Interfaz
- **Web (vitrina, Envíos, seguimiento, portal del repartidor, despacho, admin):** mapa real con MapLibre GL JS (licencia BSD, empaquetado local, sin CDN) usando las teselas locales. Marcadores con la identidad v2, ruta dibujada, botón «Mi ubicación».
- **Elegir dirección:** buscador con autocompletado del índice local + mover el pin + «Usar mi ubicación»; confirma la dirección con calle y referencia. Mantén la alternativa accesible por barrio (027) para teclado y lector de pantalla.
- **Seguimiento del comprador:** repartidor en el mapa sobre la ruta y «Llega en ~N min».
- **Repartidor:** ruta al local y luego al cliente; botón para abrir la navegación del teléfono como alternativa (enlace `geo:`), sin enviar datos a terceros desde el servidor.
- **Admin:** dibujar y editar zonas de cobertura sobre el mapa real.
- **App Flutter:** mapa con `flutter_map` (o el paquete libre equivalente) usando las mismas teselas locales; elegir dirección, seguimiento y ruta. Configuración de VS Code existente debe seguir funcionando.

### 3.4 Fuera de alcance
Tráfico en tiempo real, geocodificación por número exacto de puerta, servicios de mapas de pago y navegación giro a giro propia.

## 4. Criterios de aceptación

1. La tarifa de delivery y la de Envíos usan la distancia por calle. Con al menos 5 pares de puntos reales de Huamanga documentados en la prueba, la distancia por ruta es ≥ la distancia en línea recta y razonable (entre 1,0 y 2,0 veces).
2. La ruta respeta sentidos únicos: hay una prueba con una calle de un solo sentido.
3. El tiempo estimado aparece en carrito, seguimiento y portal del repartidor, y cambia al mover al repartidor.
4. La asignación automática ordena por tiempo de llegada al local por ruta, sin romper las pruebas de concurrencia de 029.
5. Buscar «Plaza de Armas», «Mercado Santa Clara» o «Universidad San Cristóbal» devuelve resultados sin internet.
6. Durante las pruebas y capturas hay **0 peticiones** a hosts fuera del equipo (verifícalo como en 027 y 030).
7. Atribución de OpenStreetMap visible en cada mapa.
8. Teclado y lector de pantalla pueden elegir dirección sin usar el mapa.
9. Valores por defecto: tope de efectivo S/ 300 y horario sin efectivo 22:00–05:00 activos, con pruebas.

## 5. Verificación obligatoria

- `pnpm run typecheck` y `pnpm test` completos (integración + build + navegador), ensayo de carga (con la medición de rutas) y `scripts/ensayar-respaldo.mjs`: todo en verde.
- Pruebas nuevas de integración y de navegador para rutas, tarifas, tiempo estimado, búsqueda de direcciones y zonas; añádelas a `package.json`.
- axe sin infracciones a 360 y 412 px en las pantallas con mapa.
- `flutter analyze --no-pub` y `flutter test --no-pub` en `movil/`.
- Capturas a 412 × 915 de cada pantalla con mapa en `.ayp-local/modos/` y galería actualizada.
- Revisión de código y seguridad (validación de coordenadas, límites de tamaño, sin inyección en consultas, sin datos personales en registros).
- `specs/031-mapa-y-rutas/` con spec, plan, tasks y aceptación; acta `sdd/evaluacion/acta-031-mapa-y-rutas.md`; `ESTADO_DEL_PROYECTO.md` y cuadro regenerado con `powershell.exe`.

## 6. Formato del resultado (`planes/031-resultado.md`)

Escríbelo en español, con estas secciones en este orden:

1. **Resumen** (3–5 líneas): qué quedó funcionando.
2. **Tareas**: tabla con cada punto de §3 y §4, estado (Hecho / Parcial / No hecho) y evidencia (archivo, prueba o captura).
3. **Pruebas**: números exactos de cada suite, tiempos de ruta (p50 y p95), resultado de axe y de Flutter, y peticiones externas observadas.
4. **Archivos principales** cambiados o creados.
5. **Desviaciones del plan** y por qué.
6. **Problemas abiertos** y riesgos.
7. **Decisiones tomadas** durante la implementación.
8. **Datos descargados**: origen, tamaño y licencia.

Si te bloqueas en un punto más de 15 minutos, anótalo en «Problemas abiertos» y sigue con el resto.
