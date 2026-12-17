# Aceptación de 032

## AC-01 · Correcciones A1–A5 de fase 031
FR-01. Límites por IP en `/api/v1/mapa/*`, buscador Flutter `BuscadorDireccionFlutter`, capturas A3, reloj `ahoraLima()` y verificación de `datos/mapa/` en respaldo y publicación.

## AC-02 · Evidencia WebP sin EXIF
FR-03. Las fotos de evidencia se convierten con `sharp` a `webp` sin metadatos EXIF en `support_evidence`.

## AC-03 · Compensación automática en saldo Qatu
FR-04. Abono inmediato a `saldo_qatu` hasta S/ 60 y máximo 3 veces en 30 días por comprador; el 4.º caso pasa a revisión manual (`abierto`).

## AC-04 · Saldo Qatu y concurrencia
FR-04. El saldo se aplica en carrito/checkout antes del medio de pago; 10 hilos concurrentes nunca sobregiran (`descontadoTotal <= saldo`).

## AC-05 · Devolución Yape/Plin
FR-04. Número de operación obligatorio para devoluciones manuales por Yape/Plin, registradas como egreso en `caja_plataforma`.

## AC-06 · Atribución de costos en liquidaciones
FR-05. Los montos asumidos por `comercio`, `operador` o `plataforma` se reflejan en liquidaciones y métricas.

## AC-07 · Cancelación gratuita y vencimiento 5 min
FR-02. Cancelación sin costo en `recibido` y vencimiento automático por ciclo tras 5 minutos con reverso del saldo usado.

## AC-08 · Chat operativo acotado
FR-05. Canales `comprador_local` y `comprador_repartidor` con bloqueo de teléfonos/enlaces, aislamiento por rol/sede/operador y anonimización > 90 días.

## AC-09 · Bandeja Admin y Libro de Reclamaciones
FR-05. Bandeja Admin con métricas, alertas de repetición, reglas editables y escalamiento independiente al Libro de Reclamaciones.
