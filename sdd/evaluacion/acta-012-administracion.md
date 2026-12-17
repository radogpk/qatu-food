# Acta de evaluación local · 012 Alta de comercios y administración de la plataforma

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17.11 y Next.js 16.3.8 (`65GM3bv9f5RQ0tZSqGttX`) la consola `/admin`. Con ella el equipo de AYP da de alta comercios, sedes y personal sin JSON ni scripts, publica o despublica con validación, cambia planes y restablece o desactiva accesos, y cada cambio queda en una auditoría que la base no permite modificar. [Especificación](../../specs/012-administracion-de-plataforma/spec.md) · [Tareas](../../specs/012-administracion-de-plataforma/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` + `pnpm test` aprobaron **75 de 75 pruebas** (48 de integración con PostgreSQL y 27 de navegador o contrato HTTP), incluidas 2 de integración y 1 de navegador de `012`. Ensayo de carga: 2 aprobados y 8 `SIN_CUPO`, una referencia idempotente, p95 de lectura en caliente 38 ms y en frío 350 ms. El respaldo con la migración `016-administracion.sql` se restauró en `0,736 s` (`2026-12-06T18-52-13-774Z-Xp23KM`). [Salida completa](../../.ayp-local/evidencia-012/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T18-52-13-774Z-Xp23KM/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Acceso exclusivo y separado | Pasa en local | Sin sesión y con clave incorrecta: `401`. La cookie de `dueno.a` no abre `/api/v1/admin` y la de `admin.ayp` no abre `/api/v1/gestion`. El listado no contiene `scrypt` ni `password`. La creación por consola rechazó una clave corta y aceptó `fundador`. [Integración 012](../../tests/integration/administracion.test.mjs) |
| AC-02 · Alta web atómica y primer ingreso | Pasa en local | Se rechazaron con `400` un identificador con espacios, un plan inexistente y un rol desconocido, y con `409` un usuario repetido, sin dejar comercio a medias. El alta válida quedó en borrador, con `caldos-dona-rosa.test`, tasa de 200 puntos básicos y clave temporal `XXXX-XXXX-XXXX-XXXX`, fuera de la vitrina. El dueño recibió `403 CAMBIO_CLAVE_REQUERIDO` hasta cambiar la clave. En el navegador, el alta desde «Nuevo comercio» y el formulario «Cambia tu clave» funcionaron sin JSON. [Integración 012](../../tests/integration/administracion.test.mjs) · [E2E 012](../../tests/e2e/administracion.test.mjs) · [Captura](../../.ayp-local/evidencia-012/012-alta-comercio.png) |
| AC-03 · Publicación, plan, sedes y personal | Pasa en local | Publicar sin platos devolvió `409 NO_LISTO_PARA_PUBLICAR` («al menos un plato disponible»). Con la carta cargada por el dueño, el comercio apareció en la vitrina y en `/tienda/caldos-e2e`. El plan pasó de Profesional (2%) a Negocio (4%). Se crearon una sede `<comercio>-2` y una cuenta de cocina. Despublicar sin motivo devolvió `400` y, con motivo, retiró el comercio de la vitrina. [Integración 012](../../tests/integration/administracion.test.mjs) · [E2E 012](../../tests/e2e/administracion.test.mjs) |
| AC-04 · Accesos y auditoría | Pasa en local | Restablecer cerró 1 sesión (`401` posterior), invalidó la clave anterior y volvió a exigir el cambio. Desactivar al único dueño de un comercio publicado devolvió `409 SIN_DUENO`. Desactivar a cocina cerró su sesión y bloqueó su ingreso. La auditoría listó en orden las 10 acciones con actor, antes y después y motivo, sin claves ni hashes. `UPDATE` y `DELETE` sobre `admin_audit` fallaron en la base. [Integración 012](../../tests/integration/administracion.test.mjs) · [Captura](../../.ayp-local/evidencia-012/012-auditoria.png) |

## Hallazgos durante la verificación

- La auditoría se ordenaba por el identificador convertido a texto, con lo que «10» quedaba antes que «9». La prueba lo detectó y se corrigió con orden numérico.
- **p95 de catálogo (pedido por el coordinador).** Con la misma compilación, el p95 de las 80 lecturas varió entre 246 y 531 ms en tres corridas. Lo determinaba el primer lote, con el servidor recién iniciado (compilación JIT y conexiones nuevas al pool). No hay regresión de la `011`, que no toca esas rutas. `scripts/ensayar-carga.mjs` ahora mide aparte un `arranqueEnFrio` de 20 lecturas. En caliente, el p95 quedó entre 30 y 211 ms en cuatro corridas, según la carga del equipo. [Corridas](../../.ayp-local/evidencia-carga/)

## Límites

- La primera cuenta real de administración se crea por consola local (`pnpm run admin:crear <usuario>` con `AYP_CLAVE_ADMIN`). No hay recuperación de clave del administrador por correo.
- La clave temporal se entrega en persona: no se envía por SMS ni por correo.
- El alta de aliados de reparto sigue fuera de la web (ver `022`).
