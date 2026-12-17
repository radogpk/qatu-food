# Aceptación de horarios de atención y pausa temporal por sede

## AC-01 · Configurar horarios y pausa por rol y sede

FR-01. El dueño de la sede A configura el horario semanal válido en `America/Lima` y se rechazan rangos inválidos (`apertura >= cierre`, formato no `HH:MM`, días faltantes) con `400`. El encargado de A puede pausar pedidos o solo delivery y registrar un motivo (`403` si intenta cambiar horarios semanales o si `cocina.a` intenta pausar). La sede B mantiene su configuración intacta.

## AC-02 · Pausa total y cierre por horario en ambos canales

FR-02 y FR-03. Cuando la sede A activa `pedidosPausados` (o está fuera de horario en `America/Lima`), tanto la web directa como la vitrina muestran el aviso con el motivo y bloquean la confirmación. En el servidor, revisar o confirmar un carrito abierto devuelve `409` (`SEDE_PAUSADA` o `SEDE_CERRADA`) sin crear pedido ni duplicar reserva de cupos.

## AC-03 · Pausa solo de delivery manteniendo recojo

FR-02 y FR-03. Cuando el encargado activa `deliveryPausado = true` manteniendo `pedidosPausados = false`, el servidor rechaza revisar/confirmar con delivery (`409 DELIVERY_PAUSADO`), mientras la web y la vitrina deshabilitan la opción de delivery con aviso claro y permiten completar un pedido con recojo en local.

## AC-04 · Continuidad de pedidos confirmados e inmutabilidad

FR-04 y FR-05. Un pedido confirmado antes de activar la pausa o cierre conserva su reintento idempotente, avanza normalmente por cocina, aliado, recojo/entrega y liquidación, y el cliente móvil recarga el catálogo al recibir `SEDE_PAUSADA`, `SEDE_CERRADA` o `DELIVERY_PAUSADO`.
