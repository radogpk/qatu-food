# Aceptación de 027

## AC-01 · Identificadores Qatu Food
FR-01. `marca.json` y los archivos de Android, iOS, Dart y npm coinciden (`pe.qatu.food`, `qatu_food`, `qatu-food`); `aplicar-marca.mjs --comprobar` no informa diferencias; `flutter analyze` sin problemas y `flutter test` pasa con el paquete renombrado.

## AC-02 · Referencias QF- y AYP-
FR-01. Los pedidos nuevos llevan `QF-…`; el Libro de Reclamaciones acepta referencias `QF-` y `AYP-`; la siguiente hoja de la plataforma conserva la numeración y se muestra con `QF-`.

## AC-03 · Variables con alias
FR-02. `env("X")` prefiere `QATU_X` y cae a `AYP_X`; la comprobación de publicación bloquea `AYP_X` distinto de `QATU_X` y aplica las reglas a `QATU_*`; ninguna ruta de `src/` lee `process.env.AYP_` salvo `lib/entorno.ts`.

## AC-04 · Promociones desde /admin
FR-04. Sin sesión: 401. Rechaza nombre corto, fechas invertidas o inválidas, zona inexistente, tope 0 y campos extra. Crea, pausa y reactiva con auditoría `promocion_creada`, `promocion_pausada`, `promocion_activada`; la portada solo muestra la vigente.

## AC-05 · El comprador no paga, el aliado cobra completo
FR-04. Con la promoción, la revisión y la confirmación dan envío 0 con `envioPromocion` (lista y monto); el viaje guarda `fee_cents` 0, `carrier_cents` completo y `promo_cents`. En la liquidación: `envio` 0, `promocion` igual a la lista, operador completo, comercio = productos − comisión, plataforma = comisión − operador, esperado = productos. Al cerrar, la caja tiene `promocion_envio` por el monto; `/admin` y el reporte muestran el costo acumulado.

## AC-06 · Tope, mínimo y presupuesto
FR-04. El tope por pedido cobra la diferencia al comprador; un pedido bajo el mínimo no califica; un presupuesto de 1,5 envíos da envío completo, medio y nada; cancelar un viaje libera su parte; una revisión hecha sin promoción falla con `TARIFA_CAMBIO` si al confirmar la promoción vuelve; la base rechaza `promo_cents` sin promoción.

## AC-07 · Despachos externos sin promoción
FR-04. `cotizarEntrega` sin importe de productos no aplica promoción.

## AC-08 · Precio por distancia provisional
FR-05. Las condiciones públicas dicen `provisional`. Cerca: S/ 6,00; lejos: base + km adicionales × S/ 1,50 + recargo grande; fuera del alcance `FUERA_DE_ALCANCE`; mismo punto `MUY_CERCA`; sin destino `UBICACION_REQUERIDA`; se aplica el mínimo; la parte del aliado no se publica.

## AC-09 · Solicitud y seguimiento
FR-05. Exige la declaración, bloquea contenido prohibido, valida teléfonos, medio de pago, monto de pago y tarifa vigente; la referencia es `QF-E…`; un intento repetido no duplica; el seguimiento no expone teléfonos; el remitente cancela antes de que el aliado acepte.

## AC-10 · Aliado, en vivo y liquidación
FR-05. Antes de aceptar el aliado no ve teléfonos; otro aliado no puede actuar; el reintento con el mismo intento es idempotente; tras recoger, el seguimiento muestra al repartidor y la distancia restante; una posición lejana se rechaza; la liquidación de `/admin` deja al aliado su parte, registra `envio_paqueteria` sin comercio y no se repite; un envío rechazado no se liquida.

## AC-11 · Tarifas desde /admin
FR-05. Valida rangos, aliado y campos; guarda con auditoría `tarifa_envios`; el precio cambia en la siguiente cotización; con Envíos pausado la cotización y la solicitud responden `ENVIOS_PAUSADOS`.

## AC-12 · Navegador y app
FR-03, FR-04, FR-05. En la web: la portada enlaza Envíos; los barrios de recojo y entrega dan precio sin tocar el croquis; la solicitud con el croquis, el aliado acepta, recoge, comparte ubicación y entrega; el remitente ve «Paquete en camino» con el repartidor; `/admin` muestra «Tarifas PROVISIONALES» y liquida; axe sin infracciones en `/envios`. En la app: una prueba elige los barrios sin tocar el croquis y otra marca recojo y entrega, ve el total provisional, solicita y sigue en vivo. Las fotos de la demo se ven en la portada y las fichas.
