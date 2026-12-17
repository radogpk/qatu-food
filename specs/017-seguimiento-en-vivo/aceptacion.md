# Aceptación del seguimiento en vivo

## AC-01 · Envío de puntos por el aliado

FR-02 y FR-04. Un viaje solicitado responde `VIAJE_NO_EN_CURSO` y el de otro aliado `VIAJE_DESCONOCIDO`. Ya aceptado: coordenadas no numéricas, `UBICACION_INVALIDA`; un punto en Lima, `UBICACION_IMPROBABLE`. El primer punto se guarda con la precisión redondeada y el segundo dentro de 5 s se ignora. El aliado ve el punto marcado por el comprador. Con el viaje aceptado, el comprador todavía no ve al repartidor.

## AC-02 · Lo que ve el comprador

FR-03. En camino y sin puntos, nada. Con un punto, el seguimiento trae repartidor, destino, sede y la distancia restante (entre 1 y 2,5 km en el ensayo). Un punto de más de 10 minutos deja de mostrarse y uno nuevo vuelve a mostrarse. Al entregar desaparece y el aliado ya no puede enviar. Sin punto del comprador, se muestra el repartidor sin distancia restante.

## AC-03 · Retención

FR-05. Recién cerrado, no se borra nada. A las 25 horas del cierre, se borra el punto de ese viaje y no el de un viaje en curso de 30 horas. A las 49 horas, se borra también ese.

## AC-04 · Recorrido en el navegador

FR-01 y FR-03. Compra con punto marcado a 390 px. El comercio deja el pedido listo. En `/aliado`, con posición simulada por el navegador de prueba, el aliado acepta, ve el punto del comprador, retira y comparte, y aparece «Ubicación enviada». El comprador ve «En camino», el croquis y «de tu dirección». Tras la entrega, el croquis desaparece. Sin errores de consola.
