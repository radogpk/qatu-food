# Aceptación de las cuentas de comprador

## AC-01 · Ingreso con código

FR-01 y FR-03. Un celular `12345` responde `400`. `+51 966 111 222` recibe `{enviado: true, venceEnMinutos: 10}` y la base guarda solo la huella. Un código equivocado responde `CODIGO_INCORRECTO` con los intentos restantes. El correcto abre la sesión con una cookie `HttpOnly` y `SameSite=Lax`; reusarlo responde `CODIGO_VENCIDO`. Un segundo ingreso entra a la misma cuenta. Cerrar sesión invalida esa cookie y no la otra.

## AC-02 · Límites

FR-02. Tras 4 fallos, el quinto responde `429 CODIGO_BLOQUEADO` y el código correcto deja de servir. El cuarto código en 10 minutos responde `429 DEMASIADOS_CODIGOS`. Solo queda vigente el último código. Un código vencido responde `CODIGO_VENCIDO`.

## AC-03 · Nombre y direcciones

FR-04. Un nombre de una letra responde `400` y los espacios se normalizan. Una etiqueta de una letra responde `400`. Otra cuenta recibe `404` al borrar una dirección ajena. La undécima dirección responde `LIMITE_DIRECCIONES`.

## AC-04 · Historial e invitado

FR-05 y FR-06. Un pedido con sesión queda asociado y aparece en el historial con comercio, total y productos. Un pedido sin sesión se confirma igual y no se asocia. Otra cuenta no ve ese historial.

## AC-05 · Volver a pedir

FR-07. Otra cuenta recibe `404`. El dueño del pedido obtiene un carrito nuevo con las mismas cantidades y el canal `marketplace`. Con «Papas» agotada, se omite y se avisa. Sin productos disponibles responde `SIN_DISPONIBLES`.

## AC-06 · Bandeja simulada y recorrido en el navegador

FR-08 y FR-05. La administración ve «Tu código de AYP Huamanga es …» y sin sesión recibe `401`. En el navegador, con un celular de 390 px: «Mi cuenta» → código leído de la bandeja simulada → error con código equivocado → ingreso → nombre y dirección guardados → compra con «Usar «Casa»», nombre y contacto propuestos → historial → «Volver a pedir» deja «Papas» en el carrito → cerrar sesión. Sin errores de consola.
