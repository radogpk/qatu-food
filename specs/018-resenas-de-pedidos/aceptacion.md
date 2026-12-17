# Aceptación de las reseñas de pedidos

## AC-01 · Calificar un pedido

FR-01 y FR-02. Un pedido en preparación responde `PEDIDO_NO_CERRADO`. Recogido: 0 o 6 estrellas, `CALIFICACION_INVALIDA`; un comentario con «966123456», un correo o «https://», `DATOS_PERSONALES`. La reseña válida se guarda y una segunda responde `RESENA_DUPLICADA`. Un pedido cerrado hace 15 días responde `RESENA_VENCIDA`. En delivery, el reparto se guarda con el aliado del viaje; en recojo, el reparto se rechaza.

## AC-02 · El comercio responde

FR-03. `dueno` ve la reseña con su referencia y responde; una segunda respuesta da `YA_RESPONDIDA`. `cocina` recibe `403`. Otro comercio no la ve.

## AC-03 · Lo público y la moderación

FR-04, FR-05 y FR-06. Con 2 reseñas no hay promedio; con 3 sí (con un decimal). La respuesta pública no trae nombre, contacto ni referencia. La administración oculta una reseña con motivo: deja de contar y de mostrarse, y la auditoría la registra; sin motivo, `400`. Al volver a mostrarla, cuenta otra vez. El promedio del reparto aparece por aliado.

## AC-04 · Recorrido en el navegador

FR-01 a FR-04. A 390 px, el comprador recoge su pedido y en su seguimiento elige 5 estrellas y escribe un comentario; ve «Gracias por tu reseña». En `/gestion`, el dueño ve la opinión y responde. En la web del comercio aparece la opinión con la respuesta. Sin errores de consola.
