# Acta de evaluación local · 019 Reportes de ventas del comercio

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17 y Next.js (compilación `nFG1FlCpcr6JWtuIHyIJV`) que el dueño ve en `/gestion` los pedidos cerrados de un rango por fecha de cierre en Lima, con desgloses por día, canal, modalidad, medio y platos, y descarga un CSV sin datos del comprador; la administración ve el resumen por comercio. [Especificación](../../specs/019-reportes-del-comercio/spec.md) · [Tareas](../../specs/019-reportes-del-comercio/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** Corrida conjunta 018–020: **117 de 117 pruebas** (82 de integración y 35 de navegador o contrato HTTP), carga y respaldo en verde. [Salida completa](../../.ayp-local/evidencia-020/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Totales y desgloses | Pasa en local | 3 pedidos cerrados, productos, envíos, comisión solo de la vitrina, desgloses y 1 cancelado; un cierre de ayer queda fuera. [Integración 019](../../tests/integration/reportes.test.mjs) |
| AC-02 · Permisos y rango | Pasa en local | `encargado` y `cocina` reciben 403; `RANGO_INVALIDO` con rango invertido o de más de 92 días; otra sede propia filtra y una ajena da 403. [Integración 019](../../tests/integration/reportes.test.mjs) |
| AC-03 · CSV y administración | Pasa en local | BOM, `;`, una fila por pedido, sin nombre ni contacto; resumen por comercio en `/admin`. [Integración 019](../../tests/integration/reportes.test.mjs) · [CSV](../../.ayp-local/evidencia-019/019-ventas.csv) |
| AC-04 · Navegador | Pasa en local | El dueño abre «Reportes» y descarga el CSV. Sin errores de consola. [E2E 019](../../tests/e2e/reportes.test.mjs) · [Captura](../../.ayp-local/evidencia-019/019-reportes.png) |

## Revisión de código

Consultas parametrizadas y filtradas por el comercio de la sesión; la sede del filtro se comprueba contra el comercio. **Corregido:** el CSV ahora antepone un apóstrofo a una celda que empiece con `=`, `+`, `-` o `@`, para que una hoja de cálculo no la ejecute como fórmula. Hoy las celdas son códigos internos, así que es una defensa previa.

## Límites

- El rango máximo es de 92 días; series más largas requieren otra especificación.
