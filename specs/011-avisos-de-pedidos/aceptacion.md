# Aceptación de avisos de pedidos nuevos

## AC-01 · Avisos por sede y rol, sin montos

FR-01. Con un pedido `recibido` en A1, `encargado.a` y `dueno.a` lo ven en `GET avisos`; `cocina.a` no lo ve hasta que se acepta (`confirmado`) y entonces sí. `dueno.b` no ve pedidos de A1 y recibe `403` si pide `?sede=A1`. Sin sesión, `401`. Ningún aviso contiene importes, comprador ni contacto. Al pasar a `en preparación`, el pedido deja de estar en los avisos de cocina.

## AC-02 · Panel avisa sin recargar

FR-02. Con `encargado.a` en `/gestion` y las notificaciones permitidas, un comprador confirma un pedido en otra ventana. Sin recargar, en menos de 30 s aparece «Nuevo pedido AYP-…» con `role="alert"`, el título empieza por `(1)`, suena el aviso y se registra una notificación del navegador que contiene la referencia y no contiene `S/`. Al aceptar el pedido el contador desaparece del título. En la sesión de `cocina.a` el mismo pedido aparece como «por preparar» tras la aceptación, también sin montos.

## AC-03 · Aliado avisa de viajes nuevos

FR-03. Con `operador.local` en `/aliado`, un pedido delivery confirmado genera sin recargar «Nuevo viaje por aceptar AYP-…», el título empieza por `(1)` y se registra una notificación sin dirección ni contacto. Al aceptar el viaje, el contador desaparece.

## AC-04 · Seguimiento se actualiza solo y avisa al comprador

FR-04. Con `/seguimiento/[token]` abierto y «Avisarme en este dispositivo» permitido, cuando el comercio acepta el pedido el estado cambia a «Confirmado» sin recargar, se anuncia en `role="status"` y se registra una notificación con la referencia.

## AC-05 · Enlace manual de WhatsApp

FR-05. La tarjeta del pedido de `encargado.a` con contacto `966…` ofrece «Avisar por WhatsApp» con `href` `https://wa.me/51966…?text=…` que incluye la referencia y el estado. Un contacto que no es celular peruano no muestra el enlace y `cocina.a` nunca lo ve. La prueba no abre el enlace ni se conecta a WhatsApp.
