# 018 · Reseñas de pedidos

El comprador decide dónde pedir mirando lo que dijeron otros, y el comercio necesita saber qué mejorar. Con esta entrega, quien recibió o recogió un pedido lo califica desde su página de seguimiento. El comercio lee y responde las opiniones en `/gestion`. La web del comercio y la vitrina muestran el promedio y las opiniones recientes. La administración puede ocultar una opinión abusiva, con motivo y auditoría. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — Solo se califica un pedido cerrado (`recogido` o `entregado`), una vez (`RESENA_DUPLICADA`) y dentro de 14 días del cierre (`RESENA_VENCIDA`). Antes del cierre: `PEDIDO_NO_CERRADO`. El acceso es el mismo enlace privado del seguimiento; no hace falta cuenta.
- FR-02 — La reseña tiene la comida de 1 a 5 estrellas, el reparto de 1 a 5 (solo en delivery, opcional) y un comentario opcional de 3 a 280 caracteres. Fuera de rango: `CALIFICACION_INVALIDA`. Un comentario con un número de celular, un correo o un enlace se rechaza con `DATOS_PERSONALES`, para no publicar datos de nadie.
- FR-03 — El comercio (`dueno` o `encargado`) ve las reseñas de su comercio en `/gestion` con la referencia del pedido y responde una sola vez (`YA_RESPONDIDA`), de 3 a 280 caracteres. `cocina` no las ve.
- FR-04 — Lo público (`GET /api/v1/comercios/<slug>/resenas`) trae el promedio de la comida con un decimal y el número de reseñas de los últimos 180 días, solo si hay al menos 3, y las 10 opiniones visibles más recientes con su respuesta. Nunca muestra nombre, contacto, referencia ni dirección del comprador.
- FR-05 — La administración oculta o vuelve a mostrar una reseña con un motivo de 5 a 200 caracteres. Queda en la auditoría de `/admin` (entidad `resena`). Una reseña oculta no cuenta en el promedio.
- FR-06 — La calificación del reparto se guarda con el aliado del viaje y la administración ve su promedio por aliado.

Fuera de alcance: fotos en las reseñas, reseñas por plato y moderación automática del lenguaje.
