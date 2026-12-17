# Acta de evaluación local · 018 Reseñas de pedidos

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17 y Next.js (compilación `nFG1FlCpcr6JWtuIHyIJV`) que el comprador califica su pedido cerrado desde el seguimiento, que el comercio responde una vez desde `/gestion` y que la web del comercio publica el promedio desde 3 reseñas, con moderación auditada en `/admin`. [Especificación](../../specs/018-resenas-de-pedidos/spec.md) · [Tareas](../../specs/018-resenas-de-pedidos/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó. La corrida completa conjunta de 018, 019 y 020 pasó **117 de 117 pruebas**: 82 de integración con PostgreSQL y 35 de navegador o contrato HTTP. Carga: 2 aprobados y 8 `SIN_CUPO`, una referencia idempotente, p95 de 31 ms en caliente y 269 ms en frío. El respaldo con `022-resenas.sql` se restauró y verificó en 996 ms (`2026-12-06T22-33-57-846Z-FSV0Ae`).

[Salida completa](../../.ayp-local/evidencia-020/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T22-33-57-846Z-FSV0Ae/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Calificar | Pasa en local | `PEDIDO_NO_CERRADO`, `CALIFICACION_INVALIDA`, `DATOS_PERSONALES` (celular, correo, enlace), `RESENA_DUPLICADA`, `RESENA_VENCIDA` a los 15 días; reparto solo con aliado. [Integración 018](../../tests/integration/resenas.test.mjs) |
| AC-02 · Respuesta del comercio | Pasa en local | El dueño responde una vez (`YA_RESPONDIDA`); `cocina` recibe 403; otro comercio no la ve. [Integración 018](../../tests/integration/resenas.test.mjs) |
| AC-03 · Público y moderación | Pasa en local | Sin promedio con 2, con 3 sí; sin datos del comprador; ocultar exige motivo, deja de contar y queda en la auditoría. [Integración 018](../../tests/integration/resenas.test.mjs) |
| AC-04 · Navegador | Pasa en local | A 390 px el comprador califica, el dueño responde y la web muestra la opinión. Sin errores de consola. [E2E 018](../../tests/e2e/resenas.test.mjs) · [Comprador](../../.ayp-local/evidencia-018/018-comprador-resena.png) · [Gestión](../../.ayp-local/evidencia-018/018-gestion-resenas.png) · [Web](../../.ayp-local/evidencia-018/018-web-opiniones.png) |

## Revisión de código

Se revisaron consultas, permisos y salidas de `src/resenas/resenas.ts` y sus rutas. Todas las consultas van parametrizadas; la respuesta pública no trae nombre, contacto ni referencia; React escapa el texto. El encargado ve las reseñas de todo su comercio, como fija FR-03. Sin cambios necesarios.

## Hallazgo durante la verificación

- La primera corrida conjunta falló en `AC-13` de 001: con el texto al 200 % a 360 px, el campo del cupón (020) desbordaba el ancho. Se corrigió en `publico.css` y la segunda corrida pasó completa.

## Límites

- El filtro de datos personales reconoce celulares peruanos, correos y enlaces; otros datos (un nombre propio) dependen de la moderación.
