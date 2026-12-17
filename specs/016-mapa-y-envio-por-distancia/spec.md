# 016 · Ubicación de entrega, zonas en el croquis y envío por distancia

Hasta ahora el comprador elegía una zona de una lista y el envío costaba lo mismo en toda la zona. Esta entrega añade la ubicación de entrega (un punto en el croquis, la ubicación del teléfono o las coordenadas escritas), dibuja las zonas como polígonos, cobra el envío según la distancia con recargos (lluvia, noche…) y guarda el punto en el viaje para el reparto y el seguimiento de `017`. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

**Decisión de mapa.** No se usa Leaflet ni teselas de OpenStreetMap: cargarlas supone pedir imágenes a un servidor externo desde el navegador del comprador, y el trabajo es local y sin servicios externos. El croquis se dibuja en SVG con las coordenadas propias (zonas, local y punto). Si el fundador decide usar un mapa con calles, el componente admite cambiar el fondo sin tocar el cálculo (ver [Plan](plan.md)).

- FR-01 — Cada sede tiene una ubicación (latitud y longitud, WGS 84) que fija la administración. Cada zona del aliado puede tener un polígono de 3 a 200 vértices.
- FR-02 — `GET /api/v1/despacho/mapa?sede=` devuelve la ubicación de la sede, los polígonos de las zonas de su aliado y, si la tarifa por distancia está activa, sus parámetros y recargos vigentes. No expone datos del aliado ni de otras sedes.
- FR-03 — En la compra con delivery, el comprador marca la ubicación tocando el croquis, con «Usar mi ubicación» (geolocalización del navegador, solo con su permiso) o escribiendo latitud y longitud. La zona que contiene el punto se elige sola. Se muestra el recorrido estimado y el envío estimado.
- FR-04 — El recorrido se estima como la distancia en línea recta por 1,3 (factor de calles). Con la tarifa activa: envío = tarifa de la franja + km adicionales (por km iniciado sobre los incluidos) × precio por km + recargos activos de esa franja o de todas. El aliado recibe su parte de la franja más el porcentaje configurado de lo adicional.
- FR-05 — Con la tarifa activa, la ubicación es obligatoria (`UBICACION_REQUERIDA`). Más allá del máximo, `FUERA_DE_ALCANCE`. Si hay polígonos, un punto fuera de todos responde `FUERA_DE_COBERTURA` y uno en otra zona `ZONA_NO_COINCIDE`. Sin tarifa activa, la ubicación es opcional y el precio es el de la franja.
- FR-06 — La revisión muestra el desglose. Si la tarifa o un recargo cambia antes de confirmar, la confirmación responde `TARIFA_CAMBIO`. El viaje guarda el punto, la distancia y el desglose; la liquidación usa los importes guardados.
- FR-07 — En `/admin`, «Reparto» permite fijar la ubicación de cada sede, el polígono de cada zona, la tarifa por distancia y los recargos (crear, activar y desactivar). Cada cambio queda en la auditoría.

Fuera de alcance: rutas por calles reales (requiere un servicio de rutas), geocodificación de direcciones escritas y mapas con teselas externas.
