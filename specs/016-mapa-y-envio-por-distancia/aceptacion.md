# Aceptación de la ubicación y el envío por distancia

## AC-01 · Geometría

FR-04. Un punto dentro de un cuadrado se reconoce y uno fuera no. El recorrido de la sede A1 a un punto ficticio a unos 2,3 km en línea recta queda entre 2,5 y 3,5 km.

## AC-02 · Croquis y configuración

FR-01, FR-02 y FR-07. El croquis de A1 trae su ubicación y la zona «Centro», con la tarifa apagada. Una sede inexistente devuelve un croquis vacío. Sin sesión de administración, `401`. Incluidos mayores que el máximo, `400`; aliado inexistente, `404`; polígono de 2 vértices, `POLIGONO_INVALIDO`; zona inexistente, `404`; latitud 200, `400`. Los intentos rechazados no dejan auditoría.

## AC-03 · Sin tarifa por distancia

FR-05. Sin punto, el envío es el de la franja y la entrega no cambia de forma. Un punto fuera de la zona responde `FUERA_DE_COBERTURA` y uno no numérico `UBICACION_INVALIDA`. Con un punto válido el precio sigue siendo el de la franja y el punto queda en la entrega.

## AC-04 · Con tarifa por distancia

FR-04, FR-05, FR-06 y FR-07. Tarifa: 2 km incluidos, S/ 1,50 por km, máximo 3,2 km, 80 % de lo adicional para el aliado; recargos «Lluvia» (S/ 2, todas las franjas) y «Noche» (S/ 3, solo Noche). Una franja inexistente para el recargo responde `400`. Sin punto, `UBICACION_REQUERIDA`. Cerca de la sede solo suma la lluvia. A unos 3 km suma 2 km adicionales y la lluvia, con el desglose. Desactivar la lluvia antes de confirmar da `TARIFA_CAMBIO`; reactivada, la confirmación guarda punto, distancia, desglose, envío y la parte del aliado. Con máximo 2 km, `FUERA_DE_ALCANCE`; con el polígono reducido, `FUERA_DE_COBERTURA`. La auditoría registra cada cambio a nombre de `admin.ayp`.

## AC-05 · Ubicación de la sede

FR-01. La administración ubica B1; una sede inexistente responde `404`; la base impide dejar solo una coordenada.

## AC-06 · Recorrido en el navegador

FR-03 y FR-07. En `/admin` → «Reparto», se activa la tarifa y un recargo. En la vitrina, a 390 px, con delivery: tocar el croquis fuera de la zona avisa; escribir coordenadas dentro elige «Centro» y muestra el estimado; «Usar mi ubicación» con permiso concedido (posición simulada por el navegador de prueba) marca el punto; la revisión muestra el desglose y el pedido se confirma. Sin errores de consola.
