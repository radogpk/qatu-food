# Acta de evaluación local · 031 Mapa real de Huamanga, rutas por calle y tiempos estimados

**Corte del 13 de diciembre de 2026, hora de Lima.** Se implementó y verificó en local (PostgreSQL 17.11, Next.js 16.3.8, Node 24.16.0 y Flutter 3.50.2) el mapa real de Huamanga con datos abiertos de OpenStreetMap almacenados localmente, motor de rutas por calles en Node (`src/mapa/rutas.ts`) y tiempos estimados de entrega actualizados, junto con los valores por defecto de S/ 300 de tope de efectivo y horario nocturno sin efectivo de 22:00 a 05:00 (`America/Lima`).

Todo el trabajo se mantuvo en el equipo local: sin commits, sin push, sin publicación ni servicios de mapas de pago. [Especificación](../../specs/031-mapa-y-rutas/spec.md) · [Tareas](../../specs/031-mapa-y-rutas/tasks.md) · [Origen de datos](../../datos/mapa/ORIGEN.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó sin errores. En la corrida completa de `pnpm test` pasaron **179 de 179 pruebas** (**134 de integración** con PostgreSQL y **45 de navegador/HTTP**, incluyendo `tests/integration/mapa-rutas.test.mjs` y `tests/e2e/mapa-rutas.test.mjs`). `axe-core` no encontró infracciones a 360×800 y 412×915 en vitrina, Envíos ni `/admin` Reparto, ni en `accesibilidad.test.mjs`. Se registraron **0 peticiones externas** durante las pruebas y capturas.

**Ensayo de carga (`pnpm run test:carga`):**
- **Rutas de Huamanga (50 rutas, concurrencia 5):** p50 **15,18 ms**, p95 **28,29 ms** (meta < 50 ms), p99 **31,21 ms**, 198,37 rps.
- **Asignación concurrente:** 5 repartidores y 15 Envíos entregados en 4 rondas (`ok: 15`), sin ofertas dobles ni sobrecapacidad.
- **Contención de cupos e idempotencia:** 2 aprobados y 8 `SIN_CUPO`; 1 referencia única bajo 10 reintentos.

**Respaldo:** `2026-12-14T03-52-47-557Z-jZwTGK` (recuperado y verificado en **1429 ms**).

**App Flutter (`movil/`):** `flutter analyze --no-pub` limpio y `flutter test --no-pub` **22 de 22** aprobadas con `flutter_map` y la atribución visible de OpenStreetMap.

**Evidencia:** [capturas y galería](../../.ayp-local/modos/galeria.html) (`031-vitrina-mapa.png`, `031-envios-mapa.png`, `031-admin-zonas-mapa.png`), [carga](../../.ayp-local/evidencia-010/carga-local.json).

## Resultados por criterio

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · 5 pares reales de Huamanga | Pasa en local | Distancia por ruta ≥ línea recta y entre 1,0× y 2,0× en 5 pares reales; usada en `tarifaConDistancia` y `cotizarEnvio`. |
| AC-02 · Sentidos únicos | Pasa en local | Jr. 9 de Diciembre (`oneway=yes`): ida y vuelta difieren y el sentido contrario rodea la manzana. |
| AC-03 · Tiempo estimado | Pasa en local | `etaMin` aparece en carrito, seguimiento y reparto en vivo, y decrece al acercarse el repartidor. |
| AC-04 · Asignación por ruta | Pasa en local | `ofrecer` ordena candidatos por `duracionS` de ruta al local sin romper las pruebas de concurrencia de 029. |
| AC-05 · Búsqueda local | Pasa en local | «Plaza de Armas», «Mercado Santa Clara» y «Universidad San Cristóbal» devuelven coordenadas sin internet. |
| AC-06 · Cero peticiones externas | Pasa en local | Playwright interceptó todas las solicitudes en vitrina, Envíos y `/admin`: 0 hosts externos. |
| AC-07 · Atribución OSM | Pasa en local | «© colaboradores de OpenStreetMap» visible en web y Flutter. |
| AC-08 · Alternativa accesible | Pasa en local | Coordenadas escritas, búsqueda por teclado (`combobox`/`option`) y selector de barrios funcionan sin usar el mapa. |
| AC-09 · Efectivo por defecto | Pasa en local | Tope S/ 300 (`30000`) y horario sin efectivo `22:00`–`05:00` activos por defecto en `delivery_carriers`. |
