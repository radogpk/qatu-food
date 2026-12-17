# Aceptación de 029

## AC-01 · Alta con datos mínimos
FR-01. Celular inválido, moto sin placa, usuario ya usado (también el del despachador) o campos extra: rechazo. El alta devuelve una clave temporal; la lista muestra el documento enmascarado y nunca el número completo.

## AC-02 · Cuenta del repartidor
FR-01, FR-02. Entra con su clave temporal y no recibe nada hasta crear la suya (`CLAVE_TEMPORAL`); no accede a lo del despachador (`SOLO_DESPACHADOR`).

## AC-03 · Oferta, rechazo, vencimiento y alerta
FR-02, FR-03, FR-04. Sin nadie disponible el viaje queda sin repartidor; al ponerse disponible el más cercano recibe la oferta con 60 s y sin el contacto del comprador; si rechaza pasa al siguiente más cercano; si vence, al siguiente; sin nadie más, alerta al despacho y al local. La asignación manual es idempotente, cada repartidor ve solo lo suyo y con capacidad 1 no recibe más.

## AC-04 · Concurrencia
FR-05. Diez envíos y ocho barridos en paralelo: una oferta pendiente por repartidor y por envío; aceptar mientras el despachador asigna deja un solo repartidor; dos ofertas pendientes al mismo envío son imposibles.

## AC-05 · Suspensión y baja
FR-01. No se suspende con viajes en curso; suspender exige motivo, cierra sesiones y retira ofertas; la baja desde `/admin` anonimiza y queda auditada sin datos personales.

## AC-06 · Dinero por repartidor
FR-06. Pedido en efectivo y Envío con Yape: ganancia y efectivo del repartidor correctos; rendición con diferencia exige nota, repetirla no duplica y otro monto se rechaza; la suma por repartidor coincide con lo del operador y con la liquidación.

## AC-07 · Cupo lleno por asignación manual
FR-04, FR-05. Si el despachador asigna otro viaje a quien tenía una oferta pendiente, esa oferta pasa al acto a otro repartidor.

## AC-08 · En el teléfono, accesible
FR-01, FR-02, FR-03, FR-07. Alta desde el portal, cambio de clave, oferta con «Responde en N segundos», aceptación con contacto visible, «En viaje» en el despacho, «Sin repartidor» en el local y en el despacho, vista en `/admin`; axe sin infracciones.

## AC-09 · Carga con asignación concurrente
FR-05. Cinco repartidores y quince Envíos por HTTP, aceptando y asignando a la vez: todos entregados, cada uno con un solo repartidor, sin sobrecapacidad ni ofertas dobles.
