# 032 · Soporte, incidencias, devoluciones, saldo Qatu y chat operativo

Implementa el ciclo completo de soporte post-pedido y pre-aceptación (Parte B), junto con las correcciones A1–A5 de la fase 031 (Parte A).

## Requisitos

- FR-01 — Correcciones A1–A5. Límite de peticiones por IP en `/api/v1/mapa/{ruta,distancias,buscar}`, autocompletado offline en Flutter (`BuscadorDireccionFlutter`), capturas E2E `031-seguimiento-eta.png` y `031-repartidor-ruta.png`, reloj central `ahoraLima()` (`src/lib/reloj.ts`) en reemplazo de `cash_night_from=NULL`, y verificación de `datos/mapa/` en respaldo y lista de publicación.
- FR-02 — Cancelación gratuita y vencimiento automático. El comprador cancela sin costo mientras el pedido sigue en `recibido` (`POST /api/v1/seguimiento/[token]/cancelar`); si el comercio no responde en 5 min (`merchant_accept_minutes`), el ciclo automático cancela el pedido (`sistema_timeout`) y revierte el saldo Qatu usado.
- FR-03 — Reporte de incidencias y evidencia WebP sin EXIF. Formulario «¿Problema con tu pedido?» / «¿Problema con tu envío?» con motivos, ítems afectados y hasta 3 fotos convertidas a WebP con `sharp` sin metadatos EXIF.
- FR-04 — Compensación automática, saldo Qatu y devoluciones Yape/Plin. Auto-resolución inmediata a `saldo_qatu` hasta S/ 60 y máx. 3 veces en 30 días por comprador; saldo Qatu concurrente con `pg_advisory_xact_lock` usable en carrito/checkout antes del medio de pago; devoluciones Yape/Plin manuales registradas por Admin con número de operación en `caja_plataforma`.
- FR-05 — Atribución de costos, chat operativo y escalamiento al Libro. Responsable (`comercio`, `operador`, `plataforma`) reflejado en liquidaciones; chat acotado (`comprador_local`, `comprador_repartidor`) con bloqueo de teléfonos/enlaces, aislamiento por rol/sede/operador y anonimización a 90 días; bandeja Admin con alertas de repetición, métricas SLA, reglas editables y escalamiento al Libro de Reclamaciones (013).
