# Aceptación de la entrega 001 — Pedido con recojo

[Especificación y requisitos funcionales](spec.md)

## Datos de prueba

Restaurar los datos de partida antes de cada escenario. Todos los nombres, rutas, direcciones y pedidos del entorno son de prueba. A y B son claves de comercio y A1 y B1 son sus claves de sede.

| Comercio y sede | Web y punto de recojo de prueba | Carta publicada y plan |
| --- | --- | --- |
| A — Pollería Prueba, sede A1 | `polleria.test` · Calle Prueba 100 | `A-P01` Combo familiar S/ 40.00 y `A-P02` Papas S/ 8.00, ambos disponibles. Negocio, 4% de marketplace. |
| B — Pizzería Prueba, sede B1 | `pizzeria.test` · Calle Prueba 200 | `B-P01` Pizza clásica S/ 32.00 y `B-P02` Pizza especial S/ 45.00, ambas disponibles. Negocio, 4% de marketplace. |

La app común se sirve en `vitrina.test`. Hay cuentas separadas de dueño de A, encargado de A1, cocina de A1 y dueño de B. Usar un nombre y contacto ficticios de comprador. Completar un pedido significa pasar por `confirmado`, `en preparación`, `listo` y `recogido`, con el personal habilitado para cada acción. El último paso registra un pago de prueba al recojo.

## AC-01 — Alta repetible y dos webs diferentes

**Cubre FR-01 y FR-03.** Dadas las fichas de A y B, registrar ambas y repetir el alta de borrador con las mismas claves y códigos de productos. Quedan dos comercios, dos sedes y cuatro productos con las referencias originales. Publicar y abrir los sitios en móvil. A presenta una portada centrada en un combo y una carta por secciones. B abre directamente un catálogo de pizzas con navegación y tarjetas propias. Cada web muestra su marca, punto de recojo y precios. Consultar una carta y revisar un carrito en cada web y en la app usando la misma versión del contrato compartido.

## AC-02 — Una publicación para ambos canales y QR del comercio

**Cubre FR-02, FR-03 y FR-05.** El encargado de A1 cambia `A-P02` de S/ 8.00 a S/ 9.00 y publica. Una nueva consulta en `polleria.test` y en la ficha de A en `vitrina.test` muestra S/ 9.00. La carta de B conserva sus productos y precios. Escanear el QR de A con un móvil y comprobar que abre la entrada directa de A1, con la carta publicada y el punto de recojo correcto.

## AC-03 — Recojo directo y pago en el local

**Cubre FR-04, FR-05, FR-08 y FR-09.** Desde la web A, revisar y enviar un carrito con una unidad de `A-P01`. Antes de enviarlo se muestran Calle Prueba 100, una unidad de Combo familiar, S/ 40.00 en productos, S/ 0.00 de envío, S/ 40.00 de total y «pago al recojo». La compra queda con origen `directo`, estado `recibido` y pago pendiente. El comprador obtiene una referencia y ve los estados de esa compra. El encargado confirma, cocina registra preparación y listo, y el encargado registra cobro y recojo. El resumen del dueño muestra S/ 40.00 pagados al local y S/ 0.00 de comisión. El registro de estados identifica a los responsables y sus horas.

## AC-04 — Un QR directo abre la app sin cambiar la atribución

**Cubre FR-04, FR-05 y FR-09.** Abrir el QR de A, agregar una unidad de `A-P01` y continuar esa misma compra en la app común mediante la opción de abrir el enlace directo. La app conserva A1 y la unidad de `A-P01`. Enviar y completar el pedido desde ese flujo. El panel registra `directo`, S/ 40.00 de total y S/ 0.00 de comisión. Intentar guardar una modificación del origen desde la gestión del pedido. El origen guardado sigue siendo `directo`. Iniciar una compra nueva desde la vitrina se prueba en AC-05.

## AC-05 — Comisión del marketplace solo al completar

**Cubre FR-05, FR-08 y FR-09.** Entrar en la home de `vitrina.test` sin contexto directo, descubrir A y enviar una unidad de `A-P01` para recojo. El pedido queda con origen `marketplace`. Hasta el estado `listo`, el pago está pendiente y la comisión devengada es S/ 0.00. Al registrar el recojo, el resumen muestra S/ 40.00 pagados al local y un devengo de S/ 1.60 a la plataforma, equivalente al 4% de S/ 40.00. Volver a enviar la acción de recojo conserva un pago, un devengo y una transición a `recogido`.

Como variante de redondeo, configurar en ensayo una tasa de 2% y un producto de S/ 10.25. Al recoger, la comisión de S/ 0.205 se registra como S/ 0.21. Con dos unidades en un solo pedido la comisión sobre los S/ 20.50 es S/ 0.41.

## AC-06 — Rechazo, cancelación y transiciones inválidas

**Cubre FR-08 y FR-09.** Crear dos pedidos de `A-P01` desde la vitrina. Rechazar el primero desde `recibido` con el motivo «local sin capacidad». Confirmar el segundo y cancelarlo con «incidencia de preparación». Ambos quedan en sus estados finales respectivos, con el motivo, estado de pago `sin cobro` y S/ 0.00 de comisión devengada. En un tercer pedido, intentar pasar de `recibido` directamente a `recogido`. Permanece `recibido`, con pago pendiente. En el historial de ese pedido no existe una transición a `recogido`.

## AC-07 — Cambio de precio antes de enviar y conservación del histórico

**Cubre FR-02, FR-06 y FR-09.** Enviar desde la vitrina un primer pedido de `A-P01` por S/ 40.00 y dejarlo en `recibido`. Abrir un segundo carrito por S/ 40.00. Publicar un precio de S/ 42.00 e intentar enviar ese segundo carrito aún con el total anterior. El sistema muestra S/ 42.00 y no crea el segundo pedido hasta que el comprador confirma el nuevo importe. El dueño ve dos pedidos con totales de S/ 40.00 y S/ 42.00, respectivamente. En el entorno de prueba, cambiar el plan de A de Negocio al 4% a Profesional al 2% antes de completar ambos. Al recogerlos, el resumen devenga S/ 1.60 y S/ 1.68 respectivamente, según la tasa histórica del 4%. Un nuevo pedido de S/ 42.00 captado por la vitrina devenga S/ 0.84 al completarse con el plan actualizado.

## AC-08 — Producto agotado en un carrito abierto

**Cubre FR-02 y FR-06.** En la web de A, agregar `A-P01` y `A-P02`, una unidad de cada uno, por S/ 48.00. El encargado marca `A-P01` agotado y publica. Una nueva consulta en la web y en la app muestra el agotado. Enviar el carrito que ya estaba abierto identifica `A-P01` como agotado y deja cero pedidos para ese intento. Quitar ese producto, revisar y confirmar S/ 8.00. Se crea un solo pedido con `A-P02` y total de S/ 8.00.

## AC-09 — Doble envío y respuesta perdida

**Cubre FR-06 y FR-07.** Preparar un intento de `A-P01` por S/ 40.00. Enviar dos confirmaciones en paralelo con el mismo identificador de intento y los mismos datos. Simular que el comprador pierde la primera respuesta. La bandeja contiene un solo pedido. Cambiar el precio publicado a S/ 42.00 y reintentar la primera confirmación con el mismo identificador y los mismos datos. El comprador recibe la misma referencia y el total histórico de S/ 40.00. Reenviar con el mismo identificador y otra cantidad produce un conflicto y conserva el único pedido original. Este caso se puede automatizar desde la interfaz de confirmación.

## AC-10 — Permisos de rol y aislamiento

**Cubre FR-02, FR-08 y FR-10.** Crear un pedido en A1 y otro en B1. El dueño de A ve la bandeja y el resumen de A1. Abrir, desde la sesión de A, la ruta de gestión del pedido de B o intentar cambiar su carta por referencia. Se deniegan las operaciones y el pedido y los precios de B conservan sus valores. El encargado de A1 edita su carta y gestiona el pedido de A. Cocina de A1 ve referencia y productos y puede marcar `en preparación` y `listo`. Sus intentos de editar la carta, ver el resumen de importes o marcar `recogido` se deniegan. El comprador de A ve su estado con el acceso privado de su compra. Consultar usando solo la referencia del otro pedido no devuelve sus datos privados. Verificar también la respuesta del servidor, además de los controles que aparecen en pantalla.

## AC-11 — Pedido de un comercio y una sede

**Cubre FR-04 y FR-06.** Con `A-P01` en la app, elegir `B-P01`. La app pide conservar el carrito de A1 o empezar otro para B1. Al conservar, el carrito sigue con `A-P01` por S/ 40.00. Al elegir empezar otro, queda solo `B-P01` por S/ 32.00 para recojo en Calle Prueba 200. Verificar desde la interfaz de confirmación que una solicitud que mezcla los productos o señala B1 para `A-P01` se rechaza y deja cero pedidos con esos datos.

## AC-12 — Publicar otro diseño sin cambiar datos ni enlaces

**Cubre FR-01, FR-03, FR-05 y FR-06.** Conservar la referencia de un pedido directo de A y el QR ya probado. Publicar una segunda versión compatible del diseño de A con navegación y composición distintas, usando su dominio original. El QR abre la versión nueva. Una compra de recojo válida mantiene el origen `directo`. El dueño sigue consultando el pedido previo con la misma referencia, precios y origen. La web y los datos de B conservan su versión. La versión anterior de A puede reactivarse y el mismo QR vuelve a abrirla sin perder los pedidos creados durante el cambio.

## AC-13 — Identidad ayacuchana y compra legible en el móvil

**Cubre FR-03, FR-04, FR-08 y FR-11.** Usar los comercios A y B, una sesión de comprador invitado y un navegador con permiso de ubicación denegado. Evaluar con un ancho de 360 píxeles CSS. Registrar versión, navegador y resultado de estas comprobaciones.

1. Abrir la vitrina común. Comparar el botón de acción en rojo arcilla y el detalle floral de la portada con la guía. La carta de prueba incluye una fotografía que corresponde al producto ofrecido. Al abrir A y B se distinguen la portada de la pollería y las tarjetas de la pizzería acordadas en AC-01. [Guía de imagen y referencias](../../sdd/diseno/guia-visual-ayacucho.md)
2. Enviar `A-P01` para recojo en A1. El recorrido permite leer el nombre de la sede, «Pago al recojo» y el total de S/ 40.00, confirmar el pedido y consultar su estado sin crear cuenta, activar ubicación ni instalar una aplicación. Comprobar que los controles de cantidad y la acción de confirmación tienen un área táctil mínima de 48 × 48 píxeles CSS.
3. Ampliar el texto al 200% y repetir la compra desde la web propia de A con un nuevo carrito. La sede, el total y el botón siguen legibles y operables sin recortes ni superposición. El desplazamiento vertical permite llegar a toda la información. Con el lector de pantalla activo, recorrer los controles de cantidad, escuchar la acción de confirmar y localizar la referencia y el estado del pedido creado.
4. Publicar `A-P02` como agotado y avanzar uno de los pedidos a `listo` con el personal autorizado. Identificar esos dos estados mediante texto e icono incluso en escala de grises. Incluir la vitrina, ambas webs y la bandeja en la revisión del contraste. El texto normal alcanza 4,5:1 sobre su fondo y los iconos o indicadores esenciales de los controles activos y sus estados alcanzan 3:1 frente a los colores adyacentes. Guardar los pares de colores medidos y capturas del carrito y del panel con datos de ensayo. [Contraste de texto](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Contraste de controles](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
