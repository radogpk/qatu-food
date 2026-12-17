# Aceptación del Libro de Reclamaciones

## AC-01 · Acceso desde la web y datos del proveedor

FR-01. El pie de `/tienda/polleria` lleva a `/libro-de-reclamaciones?comercio=polleria`, con Pollería Prueba elegida y su razón social y RUC a la vista. `GET /api/v1/reclamaciones` lista a AYP y a los comercios publicados con sus sedes.

## AC-02 · Campos y validaciones

FR-02. Sin declaración, con un DNI de 7 dígitos, sin correo válido, con un menor sin apoderado, con un tipo inexistente o con un código de pedido que no empieza con `AYP-` se responde `400`. Un comercio inexistente responde `404`. En el navegador, el formulario no se envía sin la declaración.

## AC-03 · Correlativo y plazo

FR-03. Con los feriados del 8, 9 y 25 de diciembre, una hoja del viernes 4 de diciembre de 2026 vence el 30 de diciembre. Las hojas de la pollería se numeran `A-000001-<año>` y `A-000002-<año>` aunque haya habido intentos rechazados, y AYP empieza su propio `AYP-000001-<año>`. La fecha límite coincide con el cálculo sobre la tabla `feriados`.

## AC-04 · Copia, enlace privado e idempotencia

FR-04. Reenviar el mismo formulario devuelve el mismo número y el mismo enlace, y deja una sola copia en `correo_simulado`. Esa copia contiene el número, el RUC, el plazo de 15 días hábiles y la mención a INDECOPI. Reutilizar el intento con otros datos responde `409 INTENTO_REUTILIZADO`. El enlace privado muestra la hoja con los datos del proveedor al registrarla, y un token inválido responde `404`. En el navegador, la hoja se imprime sin cabecera, pie ni botones.

## AC-05 · Bandeja del comercio y alertas

FR-05. Sin sesión se responde `401`, cocina recibe `403` y `dueno.b` no ve hojas de la pollería. Con una hoja vencida y otra a 2 días hábiles, el encargado ve `vencida`, `por vencer` y `pendiente`, ordenadas por vencimiento, y `alertas = 2`.

## AC-06 · Respuesta única

FR-06. Una respuesta de menos de 10 caracteres responde `400`, la de otro comercio `404` y la de cocina `403`. La respuesta del encargado queda con su usuario y deja una segunda copia en la bandeja. Repetirla responde `409`. En el navegador, el encargado responde desde «Reclamaciones» y el consumidor ve la respuesta en su enlace.

## AC-07 · Inalterabilidad y conservación

FR-07. La base rechaza cambiar la respuesta ya registrada, modificar el detalle y borrar una hoja antes de `conservar_hasta`, que queda a 730 días o más del registro. La depuración simulada lista solo la hoja de hace tres años sin borrarla, y la real elimina solo esa.

## AC-08 · Administración de AYP y textos legales

FR-08 y FR-09. Sin sesión de administración o con la cookie de un dueño, la API de reclamaciones de `/admin` responde `401`. El administrador ve solo las hojas de AYP, no puede responder una de comercio (`404`), responde la suya y ve ambas copias en «Correo simulado». Los tres textos legales se abren desde el pie con el aviso «Borrador pendiente de revisión legal», y la prueba de accesibilidad incluye el libro, los términos y el tratamiento de datos.
