# Aceptación de proveedores simulados

## AC-01 · Selección de proveedor

FR-01. Sin variables, los tres proveedores son `simulado`. Con `AYP_PROVEEDOR_COMPROBANTES=sunat-real`, emitir un comprobante da `PROVEEDOR_NO_CONFIGURADO` y el pago queda con su comprobante pendiente.

## AC-02 · Comprobantes

FR-02. Al registrar dos pagos de un comercio con RUC salen `F001-00000001` y `F001-00000002`, aceptados. Un comercio sin RUC recibe `B001-00000001`. Con un proveedor que falla, el comprobante queda pendiente; al reintentar queda aceptado con el mismo número. Al anular el segundo pago se emite `FC01-00000001`, que remite a `F001-00000002`. El dueño ve sus comprobantes con la marca «simulado».

## AC-03 · Pasarela simulada

FR-03 y FR-05. El dueño crea una intención por el saldo. Una firma alterada da `401`. El aviso aprobado registra el pago `pasarela` y un comprobante; repetirlo no cambia nada. Un aviso rechazado no registra pago. Una intención vencida da `INTENCION_VENCIDA`. Si el administrador registra un pago antes del aviso, la intención queda en `conflicto`. `encargado` recibe `403`. A 390 px, el dueño paga desde «Plan», aprueba en la pasarela simulada y vuelve con el estado «Pagado».

## AC-04 · Push simulado

FR-04. Un dispositivo registrado recibe un mensaje al confirmar el pedido y otro al marcarlo listo, sin nombre, teléfono ni importes. Un cuarto dispositivo da `409`. Un pedido sin dispositivos no genera mensajes. `flutter test` cubre el registro desde la app.
