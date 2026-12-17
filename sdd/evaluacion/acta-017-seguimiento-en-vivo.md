# Acta de evaluación local · 017 Seguimiento del repartidor en vivo

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17 y Next.js (compilación `QIe88wI1HbdgUMohyuzki`) que el aliado comparte la ubicación de su navegador desde `/aliado` mientras el viaje está aceptado o en camino, y que el comprador ve en su seguimiento un croquis propio con el local, su dirección y el último punto del repartidor, con la distancia restante. No se usan teselas ni servicios de mapas externos. [Especificación](../../specs/017-seguimiento-en-vivo/spec.md) · [Tareas](../../specs/017-seguimiento-en-vivo/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó. En la corrida completa pasaron **105 de 105 pruebas**: 73 de integración con PostgreSQL y 32 de navegador o contrato HTTP. Entre ellas están las 3 de integración y la de navegador de `017`.

El ensayo de carga dio 2 aprobados y 8 `SIN_CUPO`, con una sola referencia idempotente; p95 de 47 ms en caliente y 488 ms en frío. El respaldo con la migración `021-seguimiento-en-vivo.sql` se restauró y verificó en 933 ms (`2026-12-06T20-43-06-530Z-Rp5xNK`).

[Salida completa](../../.ayp-local/evidencia-017/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T20-43-06-530Z-Rp5xNK/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Envío de puntos | Pasa en local | Viaje solicitado, `VIAJE_NO_EN_CURSO`; de otro aliado, `VIAJE_DESCONOCIDO`; coordenadas no numéricas, `UBICACION_INVALIDA`; un punto en Lima, `UBICACION_IMPROBABLE`. Se guarda el primer punto con la precisión redondeada y se ignora el segundo dentro de 5 s. El aliado ve el punto del comprador. [Integración 017](../../tests/integration/seguimiento-en-vivo.test.mjs) |
| AC-02 · Lo que ve el comprador | Pasa en local | Sin puntos, nada; con un punto, repartidor, sede, destino y distancia restante (1 a 2,5 km). Un punto de más de 10 minutos deja de mostrarse. Al entregar desaparece y el aliado ya no puede enviar. [Integración 017](../../tests/integration/seguimiento-en-vivo.test.mjs) |
| AC-03 · Retención | Pasa en local | Recién cerrado no se borra nada; a las 25 h del cierre se borra ese viaje y no uno en curso de 30 h; a las 49 h, todo. [Integración 017](../../tests/integration/seguimiento-en-vivo.test.mjs) |
| AC-04 · Recorrido en el navegador | Pasa en local | A 390 px, compra con punto marcado; el aliado, con posición simulada por el navegador de prueba, acepta, ve el punto del comprador, retira y comparte («Ubicación enviada»). El comprador ve «En camino», el croquis y «de tu dirección»; tras la entrega el croquis desaparece. Sin errores de consola. [E2E 017](../../tests/e2e/seguimiento-en-vivo.test.mjs) · [Aliado](../../.ayp-local/evidencia-017/017-aliado-comparte.png) · [Comprador](../../.ayp-local/evidencia-017/017-comprador-en-vivo.png) |

## Hallazgo durante la verificación

- `scripts/verificacion-completa.sh` lanzado desde PowerShell con `bash` abrió el bash de WSL, donde `node` no existe: la carga y el respaldo dieron `exit=127`. Se repitieron con el `node` de Windows y su salida quedó anexada al mismo archivo. Desde PowerShell debe usarse el bash de Git (`C:\Program Files\Git\bin\bash.exe`).

## Límites

- La ubicación se comparte desde el navegador del aliado y solo mientras la página está abierta: no hay seguimiento en segundo plano ni app nativa del repartidor.
- Falta observar en un teléfono real el permiso de ubicación, el consumo de batería y la precisión en calles de Huamanga.
