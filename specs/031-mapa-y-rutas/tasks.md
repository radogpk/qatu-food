# Tareas de 031

- [x] T001 Descarga OSM de Huamanga (`datos/mapa/ORIGEN.md`) y script determinista `scripts/mapa/preparar.mjs` (grafo, índice y teselas locales). FR-01. AC-05, AC-06. [Preparación](../../scripts/mapa/preparar.mjs)
- [x] T002 Migración 034: tope de efectivo S/ 300 y horario sin efectivo 22:00-05:00 por defecto en operadores. FR-05. AC-09. [Integración 031](../../tests/integration/mapa-rutas.test.mjs)
- [x] T003 Motor de rutas A* y tiempos estimados (`src/mapa/rutas.ts`) con APIs locales de teselas, búsqueda, ruta y distancias. FR-02. AC-01, AC-02, AC-05. [Integración 031](../../tests/integration/mapa-rutas.test.mjs)
- [x] T004 Reemplazo de línea recta por distancia y tiempo de ruta en tarifas (016), Envíos (027), en vivo (017), carrito/seguimiento y asignación (029). FR-03. AC-01, AC-03, AC-04. [Integración 031](../../tests/integration/mapa-rutas.test.mjs)
- [x] T005 Mapa real MapLibre GL JS en vitrina, Envíos, seguimiento, repartidor (con enlace `geo:`), admin zonas y portada «Más cerca». FR-04. AC-06, AC-07, AC-08. [E2E 031](../../tests/e2e/mapa-rutas.test.mjs)
- [x] T006 Mapa real `flutter_map` en `movil/` y verificación con `flutter analyze --no-pub` y `flutter test --no-pub`. FR-04. AC-07, AC-08. [Cliente móvil](../../movil/lib/mapa_real.dart)
- [x] T007 Revisión, suite completa, carga con latencia de rutas, axe, respaldo, capturas, acta y estado. FR-01, FR-02, FR-03, FR-04, FR-05. AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-07, AC-08, AC-09. [Acta 031](../../sdd/evaluacion/acta-031-mapa-y-rutas.md)
