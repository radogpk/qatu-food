# Acta de evaluación local · 016 Ubicación de entrega y envío por distancia

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17.11 y Next.js 16.3.8 (`ao1Ppyf9nv1-Ag1ehEWDs`) lo siguiente:

- la ubicación de entrega en un croquis propio, marcada con un toque, con las coordenadas escritas o con la ubicación del teléfono;
- las zonas como polígonos;
- el envío por distancia con recargos;
- la configuración desde `/admin`, con auditoría.

No se usan teselas ni servicios de mapas externos. [Especificación](../../specs/016-mapa-y-envio-por-distancia/spec.md) · [Tareas](../../specs/016-mapa-y-envio-por-distancia/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó. En la corrida completa pasaron **101 de 101 pruebas**: 70 de integración con PostgreSQL y 31 de navegador o contrato HTTP. Entre ellas están las 5 de integración y la de navegador de `016`.

El ensayo de carga dio 2 aprobados y 8 `SIN_CUPO`, con una sola referencia idempotente. El p95 fue de 216 ms en caliente y 1.480 ms en frío. Es mayor que en `015` (85 ms y 566 ms) porque la corrida coincidió con el análisis de Flutter en el mismo equipo, y debe volver a medirse en la próxima corrida. El respaldo con la migración `020-reparto-por-distancia.sql` se restauró en `3,496 s` (`2026-12-06T20-05-22-963Z-euhcS2`).

[Salida completa](../../.ayp-local/evidencia-016/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T20-05-22-963Z-euhcS2/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Geometría | Pasa en local | Punto en polígono y recorrido estimado (línea recta × 1,3) entre 2,5 y 3,5 km para el punto ficticio lejano. [Integración 016](../../tests/integration/reparto-distancia.test.mjs) |
| AC-02 · Croquis y configuración | Pasa en local | El croquis trae la sede y la zona «Centro», con la tarifa apagada. Se comprobaron estas validaciones: sin sesión, `401`; incluidos mayores que el máximo, `400`; aliado o zona inexistente, `404`; polígono de 2 vértices, `POLIGONO_INVALIDO`; latitud fuera de rango, `400`. Los rechazos no dejan auditoría. [Integración 016](../../tests/integration/reparto-distancia.test.mjs) |
| AC-03 · Sin tarifa por distancia | Pasa en local | La compra sin ubicación queda igual que antes y la forma de la entrega no cambia. Un punto fuera de la zona da `FUERA_DE_COBERTURA` y uno no numérico `UBICACION_INVALIDA`. [Integración 016](../../tests/integration/reparto-distancia.test.mjs) |
| AC-04 · Con tarifa por distancia | Pasa en local | Sin ubicación, `UBICACION_REQUERIDA`. Cerca del local solo suma la lluvia; el recargo de noche no aplica a otras franjas. A unos 3 km suma 2 km adicionales. Si el recargo cambia antes de confirmar, `TARIFA_CAMBIO`. El viaje guarda el punto, la distancia, el desglose y la parte del aliado (80 % de lo adicional). Otras respuestas: `FUERA_DE_ALCANCE` y `FUERA_DE_COBERTURA`, ambas con polígono reducido. Auditoría a nombre de `admin.ayp`. [Integración 016](../../tests/integration/reparto-distancia.test.mjs) |
| AC-05 · Ubicación de la sede | Pasa en local | La administración ubica B1. Una sede inexistente da `404` y la base impide dejar una sola coordenada. [Integración 016](../../tests/integration/reparto-distancia.test.mjs) |
| AC-06 · Recorrido en el navegador | Pasa en local | En `/admin` → «Reparto» se activaron la tarifa y la «Lluvia». En la vitrina, a 390 px, un toque fuera de la zona avisa. Las coordenadas escritas muestran «incluidos». «Usar mi ubicación», con la posición simulada por el navegador de prueba, muestra km adicionales. La revisión trae el desglose y el pedido se confirma sin errores de consola. [E2E 016](../../tests/e2e/reparto-distancia.test.mjs) · [Admin](../../.ayp-local/evidencia-016/016-admin-reparto.png) · [Compra](../../.ayp-local/evidencia-016/016-compra-desglose.png) |

## Hallazgo durante la verificación

- La auditoría de `/admin` solo admitía comercios, sedes, personal y administradores. La migración `020` amplía la restricción a aliados, zonas y recargos.

## Límites

- El recorrido es una estimación (línea recta × 1,3) y no sigue las calles. Para rutas reales hace falta un servicio de rutas, que es decisión del fundador.
- El croquis no muestra calles. Un mapa con teselas (OpenStreetMap u otro proveedor) implica pedir datos a un tercero desde el navegador del comprador y queda como decisión del fundador.
- Los polígonos se escriben como coordenadas en `/admin`; no hay editor gráfico.
