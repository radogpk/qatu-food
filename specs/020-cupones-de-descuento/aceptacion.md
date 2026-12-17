# Aceptación de los cupones

## AC-01 · Alta y gestión

FR-01. El dueño crea `BIENVENIDA10` (10 %, mínimo S/ 10) y `MENOS5` (S/ 5, 1 uso). Un código repetido da `CUPON_DUPLICADO`, 60 % `VALOR_INVALIDO`, fechas invertidas `VIGENCIA_INVALIDA`. `encargado` recibe `403`. Pausar deja el cupón inválido para comprar y reactivar lo devuelve.

## AC-02 · Revisión

FR-02. Con `bienvenida10` en minúsculas se descuenta el 10 % de los productos y el envío queda igual. Bajo el mínimo, `MINIMO_NO_ALCANZADO`; vencido, `CUPON_VENCIDO`; de otro comercio, `CUPON_INVALIDO`. Un monto mayor que los productos deja los productos en S/ 0.

## AC-03 · Confirmación

FR-03 y FR-04. El pedido guarda el descuento y el canje. El mismo contacto no puede volver a usarlo (`CUPON_YA_USADO`); el reintento del mismo pedido no gasta otro uso. Con 1 uso máximo, el segundo comprador recibe `CUPON_AGOTADO`. La comisión de la vitrina se calcula sobre el importe descontado.

## AC-04 · Recorrido en el navegador

FR-01 a FR-04. El dueño crea un cupón en «Cupones». A 390 px, el comprador escribe el código, ve el descuento en la revisión y confirma; el seguimiento muestra el descuento. Sin errores de consola.
