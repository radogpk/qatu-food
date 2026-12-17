# Guía visual de la plataforma de Huamanga

> **Marca: Qatu Food** (nombre definitivo desde el 7 dic 2026, entrega 027). Ícono: fondo grana `#D6084C`, «Qatu» en Barlow Condensed 700 blanco y la flor naranja `#F28C1B` (`scripts/generar-iconos.mjs`). Las fotos de la demostración son libres y están acreditadas en `public/imagenes/demo/ATRIBUCION.md`; los comercios reales usarán las suyas.

La vitrina común debe sentirse como una carta hecha en Ayacucho. De las seis láminas tomamos la fotografía protagonista, los fondos claros, las tarjetas fáciles de recorrer con el pulgar y la acción principal visible al pie. En nuestra vitrina, la comida la pone cada negocio y el color de acción será un rojo arcilla. Esta es una propuesta de identidad para ensayar con comercios y compradores locales.

## Color e iconografía ayacuchana

La cerámica de Quinua ofrece una referencia concreta para el fondo claro, el rojo y la tinta oscura. Sus artesanos trabajan piezas con engobes claros, rojizos y pardos. Los seis colores siguientes son elecciones de interfaz. [Cerámica de Quinua, Ministerio de Cultura](https://geoportal.cultura.gob.pe/assets/patinmaterial/archivos/doc/ba_59889eab7f1c1.pdf)

![Muestras de los seis colores propuestos](paleta-ayacucho.png)

| Color | Valor | Aplicación |
| --- | --- | --- |
| Marfil | `#FAF5EC` | Fondo de lectura y texto sobre el botón arcilla. |
| Tinta | `#302420` | Nombres de platos, precios, total e iconos de navegación. |
| Arcilla | `#9C3729` | Acción principal, selección y enlace subrayado. |
| Ocre | `#EAB24D` | Centro de una flor o fondo de un aviso con texto tinta. |
| Hoja | `#27674F` | Estado «Listo para recoger», con etiqueta y marca de verificación. |
| Pardo | `#695951` | Descripciones, horarios y contornos de controles sobre marfil. |

Contraste calculado en sRGB para colores sólidos. Tinta sobre marfil da **13,82:1**. Marfil sobre arcilla da **6,46:1**, tinta sobre ocre **7,84:1**, hoja sobre marfil **6,16:1** y pardo sobre marfil **6,14:1**. Cada comercio que cambie la paleta deberá medir sus propios pares. Como criterio de diseño, exigir al menos 4,5:1 para texto corriente y 3:1 para iconos y límites necesarios para reconocer controles. [Contraste del texto, W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Contraste no textual, W3C](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

### Paleta v2 (7 de diciembre de 2026)

El fundador encontró la v1 demasiado terrosa y pidió una paleta tan viva como la de una referencia de reparto que usa colores ayacuchanos: [Pedidos Ya — Rediseño UX/UI, de Agustina Velasco (Behance, 2021)](https://www.behance.net/gallery/121463035/Pedidos-Ya-Rediseno-UXUI). Las capturas de consulta están en [referencias/behance-pedidosya](referencias/behance-pedidosya/LEEME.md) y son solo para uso interno. De esa obra tomamos la idea, no la marca. AYP no usa el rojo de PedidosYa (`#FF004B`), que además no llega a 4,5:1 con texto blanco. Tampoco usa sus ilustraciones, iconos ni textos.

La v2 sale del retablo y del textil de Ayacucho: el carmín de la cochinilla, de la que Ayacucho es una de las regiones productoras, y el naranja y el verde de las cajas de retablo, sobre el blanco de cal de las fachadas de Huamanga. Las variables CSS y Dart conservan los nombres de la v1 para no tocar cada componente.

| Color v2 | Variable | Valor | Aplicación |
| --- | --- | --- | --- |
| Grana (cochinilla) | `--arcilla` | `#D6084C` | Banner de la vitrina, acción principal, barra del carrito y categoría elegida. |
| Grana oscura | `--arcilla-oscura` | `#A8063C` | Pulsado; texto sobre grana tenue. |
| Naranja de retablo | `--ocre` | `#F28C1B` | Centro de la flor, línea de avance del pedido y aro del retablo. Nunca como texto sobre blanco. |
| Verde de retablo | `--hoja` | `#26704F` | «Abierto», «Listo» y foco del teclado. |
| Cal | `--marfil` | `#F7F5F2` | Fondo de la página. |
| Noche | `--tinta` | `#1D1B2F` | Texto, pie de página y superficies oscuras. |
| Gris pizarra | `--pardo` | `#5E5A66` | Texto secundario. |

Contraste de la v2: blanco sobre grana **5,25:1**; grana sobre cal **4,83:1**; noche sobre cal **15,44:1**; verde sobre su tenue **5,17:1**; gris pizarra sobre cal **6,16:1**; naranja sobre noche **6,83:1**; crema `#FEEBD3` sobre grana **4,51:1** (el «hoy?» del titular). La v1 queda arriba como historial.

El retablo ayacuchano sugiere cómo enmarcar una escena. Para la portada común proponemos una ilustración original de dos hojas abiertas y una flor en la esquina, alrededor de una foto del comercio. Revisar el motivo con un creador ayacuchano, acordar crédito y uso si participa y documentar su procedencia en la ficha de diseño. Reservar este detalle para la portada o una presentación del negocio. La lupa seguirá significando «Buscar», la bolsa «Carrito» y el marcador «Punto de recojo». Dibujarlos con trazo uniforme, terminaciones redondeadas y etiqueta accesible. [Historia y motivos florales del retablo, Ministerio de Cultura](https://www.gob.pe/institucion/cultura/noticias/29407-declaran-a-conocimientos-las-tecnicas-y-la-iconografia-asociadas-a-la-produccion-del-retablo-ayacuchano-como-patrimonio-cultural-de-la-nacion)

## Las seis láminas aplicadas al producto

| Referencia | Qué aprovechamos para la entrega 001 | Qué queda para otra especificación |
| --- | --- | --- |
| [Acceso](referencias/01-acceso.png) | Titular breve, campos etiquetados y acción clara. El comprador deja nombre y contacto al pedir. | Cuenta de comprador, recuperación de clave y acceso social. |
| [Ubicación](referencias/02-ubicacion.png) | Usar el marcador junto al nombre y dirección de la sede de recojo. El comprador puede leerlos sin conceder permisos. | Verificación por SMS, permiso de ubicación, mapa y destino del reparto. |
| [Pedidos](referencias/03-pedidos.png) | Del detalle tomamos referencia, estado en palabras y resumen de productos. El comprador abre su seguimiento privado. | Historial personal, recompra, estrellas y reseñas. |
| [Carrito y pago](referencias/04-carrito.png) | Filas con cantidad y precio, subtotal, envío S/ 0.00, total y «Pago al recojo». Acción «Confirmar pedido». | Pasarela, tarjetas, billeteras y pago en línea. |
| [Comercio y producto](referencias/05-comercio.png) | Foto real, identidad del negocio, nombre, precio, disponibilidad, cantidad y «Agregar al carrito». | Favoritos, calificaciones y selección de tamaños o adicionales. |
| [Descubrimiento](referencias/06-descubrimiento.png) | Vitrina con los comercios disponibles y una ruta clara hasta su carta. El acceso directo por QR lleva a la sede elegida. | Promociones, notificaciones, filtros avanzados y búsquedas recientes. |

## Aplicación por superficie

- **App común, en web y móvil.** Usar la paleta compartida y Barlow para titulares, nombres y precios, con una fuente del sistema de respaldo. Proponer cuerpo de 16 y títulos de 24 a 32 unidades escalables. La ficha muestra primero una foto del plato del local, después nombre, precio y disponibilidad. Usar castellano peruano, direcciones verificadas por el comercio e importes como «S/ 40.00». Si se incorpora quechua ayacuchano, validar la redacción con hablantes locales.
- **Web de cada comercio.** El dueño puede elegir composición, tipografía, iconografía, colores y fotografías. Una pollería puede destacar su combo en portada y una pizzería abrir directamente en su carta. El punto de recojo, el total y la acción de confirmar deben ser reconocibles en ambos diseños. Solicitar fotos que muestren la porción realmente ofrecida y registrar quién autorizó su uso. [Ficha de alta por comercio](../../plantillas/Ficha_de_alta_de_comercio.md)
- **Panel de gestión.** En cocina priorizar referencia, productos, cantidades y estado. En la bandeja del encargado mostrar además la sede y los datos que su rol permite. Usar palabras y un icono para «Listo» o «Cancelado». Mantener despejadas las filas para que se lean de un vistazo durante el turno.

## Cómo probar la primera entrega

En el escenario visual **AC-13**, recorrer en un móvil la vitrina, el detalle, el carrito y el seguimiento. El comprador debe identificar en qué sede recoge, cuánto pagará y qué botón confirma el pedido. En una web exclusiva repetir el recorrido y cotejar el total. Aumentar el texto al 200%, comprobar botones y etiquetas sin recortes, y escuchar con lector de pantalla qué hace cada control de cantidad y cuál es el estado del pedido. Como meta propia, reservar 48 unidades lógicas de lado para los controles táctiles principales. Registrar dispositivo, versión, pares de color medidos y cualquier paso que el comprador no entendió. [Aceptación de la entrega 001](../../specs/001-pedido-con-recojo/aceptacion.md)
