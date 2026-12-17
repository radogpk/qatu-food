# Aceptación de medios de pago locales

## AC-01 · Configurar medios de pago por comercio y rol

FR-01. El dueño de la sede A actualiza sus medios habilitados (por ejemplo desactiva `plin` o `efectivo`) y el cambio se refleja en los canales públicos de A sin afectar a B. Intentar dejar cero medios habilitados devuelve error `400`. Encargado y cocina reciben `403` al intentar modificar la configuración.

## AC-02 · Elegir Yape, Plin o Efectivo con vuelto en ambos canales

FR-02. Desde `/r/polleria` y desde `/vitrina/polleria`, un comprador puede elegir `Yape` o `Plin` para recojo o delivery (sin campo de vuelto) o elegir `Efectivo` indicando que pagará con `S/ 100.00` para recibir el cálculo de vuelto exacto antes de confirmar. Un monto en efectivo menor al total, un vuelto enviado con `Yape`/`Plin`, o un medio deshabilitado por la sede se rechazan con conflicto o error de validación sin generar pedido ni cargo.

## AC-03 · Continuación, reintentos e histórico ante desactivación posterior

FR-03. Un carrito iniciado en la web propia con `Yape` o `Efectivo` con vuelto conserva su selección al continuar en la vitrina común y mantiene el origen `directo`. Al perder la respuesta HTTP y reintentar la confirmación con la misma clave `intento`, se recupera el mismo pedido con el medio y vuelto originales, incluso si el dueño deshabilitó ese medio después de confirmarse el pedido. Si lo deshabilitó entre la revisión y una confirmación nueva, el servidor exige revisar nuevamente.

## AC-04 · Aislamiento en cocina, cierre de recojos, despacho del aliado y liquidación

FR-04 y FR-05. En gestión, `cocina.a` no recibe `medioPago`, `pagaConCentimos` ni `vueltoCentimos` al consultar pedidos; `encargado.a` y `dueno.a` sí los ven y pueden cerrar recojos en efectivo y en Yape/Plin viendo el desglose por medio en el cierre. En `/aliado`, `operador.local` ve el medio de pago y el vuelto necesario en la tarjeta de viaje sin ver datos personales antes de aceptar, y confirma la entrega. En `/gestion/liquidaciones`, `dueno.a` visualiza el medio de pago por entrega y descarga una constancia JSON con el detalle y subtotales por medio manteniendo `totales` cuadrados.
