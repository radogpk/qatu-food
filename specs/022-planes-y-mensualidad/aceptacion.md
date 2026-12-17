# Aceptación de planes y mensualidad

## AC-01 · Tarifario y cargos

FR-01 y FR-02. `/api/v1/admin/comercios` lista los cuatro planes con su cuota y su tasa. Cambiar un comercio a Libre deja su tasa en 10 % para los pedidos nuevos; los pedidos anteriores conservan la suya. El administrador activa el acompañamiento y registra la activación delegada; un segundo registro da `ACTIVACION_YA_REGISTRADA`. La auditoría guarda los tres cambios.

## AC-02 · Estado de cuenta

FR-03. Un comercio Negocio con acompañamiento y una venta de vitrina de S/ 40 cerrada en noviembre recibe por noviembre: cuota S/ 99, acompañamiento S/ 100, comisión S/ 1.60, activación S/ 149 y un total de S/ 349.60. La venta de su web propia no suma comisión. Emitir de nuevo noviembre devuelve el mismo estado. Diciembre, en curso, da `MES_ABIERTO`. La activación no vuelve a aparecer en otro mes. Si el comercio pasó de Profesional a Libre dentro del mes, se cobra la cuota de Profesional.

## AC-03 · Pagos

FR-04. Un pago de S/ 200 por Yape deja el estado parcial con saldo de S/ 149.60. Un pago de S/ 500 da `PAGO_EXCEDE_SALDO`. Al pagar el saldo, el estado queda pagado. Anular un pago con motivo devuelve el saldo, y la auditoría lo registra.

## AC-04 · Dueño y permisos

FR-05. El dueño ve su plan y el estado de noviembre con su saldo; los pagos anulados no se le muestran. `encargado` y `cocina` reciben `403`, y cada dueño ve solo los estados de su comercio, porque la consulta no recibe un identificador. En el navegador a 390 px, el administrador emite y registra un pago, y el dueño ve el saldo actualizado en «Plan». Sin errores de consola.
