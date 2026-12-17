# Acta de evaluación local · 009 Horarios de atención y pausa temporal por sede

**Corte del 1 de diciembre de 2026, hora de Lima.** Se verificaron en PostgreSQL 17.11 y Next.js 16.3.8 (`zymnegVT0kYKB7_af3e_V`) la configuración del horario semanal por sede en zona `America/Lima`, la pausa temporal de pedidos o únicamente de delivery desde el panel de gestión (`dueno` y `encargado`), la visibilidad en catálogo/web/vitrina, el rechazo en servidor (`SEDE_PAUSADA`, `SEDE_CERRADA`, `DELIVERY_PAUSADO`) sin reservar cupos ni afectar pedidos ya confirmados, y la compatibilidad del contrato móvil. [Especificación](../../specs/009-horarios-y-pausa-de-sede/spec.md) · [Tareas](../../specs/009-horarios-y-pausa-de-sede/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada tras la edición final.** `pnpm run typecheck` + `pnpm test` aprobaron **66 de 66 pruebas** sin omisiones (42 de integración con PostgreSQL y 24 de navegador o contrato HTTP), incluyendo las nuevas pruebas de integración y E2E de `009`. El ensayo independiente de respaldo y restauración (`2026-12-01T06-43-49-976Z-KXejug`, `0,726 s`) verificó la restauración completa junto con la migración `014-horarios-y-pausa.sql`. [Salida completa](../../.ayp-local/evidencia-009/verificacion-completa.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-01T06-43-49-976Z-KXejug/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Configurar horarios y pausa por rol y sede | Pasa en local | `cocina.a` recibió `403` en `GET`/`PATCH /api/v1/gestion/atencion`. `encargado.a` pausó pedidos y delivery con motivo visible (`403` si intentó editar horarios semanales). `dueno.a` editó horarios semanales y se rechazaron rangos `apertura >= cierre`, días incompletos y motivos `> 160` caracteres (`400`), manteniendo aislada a `B1`. [Integración 009](../../tests/integration/horarios-pausa.test.mjs) · [E2E 009](../../tests/e2e/horarios-pausa.test.mjs) |
| AC-02 · Pausa total y cierre por horario en ambos canales | Pasa en local | Con `pedidosPausados: true` o el día actual cerrado en `America/Lima`, la vitrina mostró el motivo y deshabilitó el botón de compra (`Pausado`), y el servidor rechazó nuevos carritos, revisiones o confirmaciones con `409 SEDE_PAUSADA` / `409 SEDE_CERRADA`. [Integración 009](../../tests/integration/horarios-pausa.test.mjs) · [E2E 009](../../tests/e2e/horarios-pausa.test.mjs) |
| AC-03 · Pausa solo de delivery manteniendo recojo | Pasa en local | Con `deliveryPausado: true`, `reviewCart` / `confirmOrder` con delivery devolvieron `409 DELIVERY_PAUSADO` sin consumir cupos, mientras en `polleria.test` el radio `Delivery a domicilio` quedó deshabilitado y el comprador completó el pedido en `Recojo en el local`. [Integración 009](../../tests/integration/horarios-pausa.test.mjs) · [E2E 009](../../tests/e2e/horarios-pausa.test.mjs) |
| AC-04 · Continuidad de pedidos confirmados e inmutabilidad | Pasa en local | Un pedido confirmado antes de activar la pausa/cierre conservó su reintento idempotente, seguimiento privado y avance de estados en el panel (`confirmado`) aun con la sede pausada. [Integración 009](../../tests/integration/horarios-pausa.test.mjs) · [E2E 009](../../tests/e2e/horarios-pausa.test.mjs) |

## Siguientes pasos

- Continuar con **endurecimiento técnico + prueba de carga** (caché de catálogo/imágenes, *rate limiting* y benchmark de concurrencia local) o **`010` (despacho de ventas externas WhatsApp/teléfono)**.
- Ejecutar pruebas nativas de Flutter cuando el SDK esté instalado en el equipo (`004` `T003` y `006` `T005`).
