# 015 · Cuentas de comprador

Quien compra seguido en Huamanga escribe cada vez su nombre, su celular y su dirección. Esta entrega le permite abrir una cuenta solo con su celular y un código de un solo uso. La cuenta guarda sus direcciones, muestra su historial y repite un pedido anterior con un toque. Comprar como invitado sigue igual. En la versión local no se envía ningún SMS: el código queda en una bandeja simulada que se ve en `/admin` y en la consola del servidor. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — El comprador ingresa en `/cuenta` con su celular peruano (9 dígitos, empieza con 9; se aceptan espacios y `+51`). Recibe un código de 6 dígitos que vence a los 10 minutos y sirve una sola vez. La respuesta no revela si la cuenta ya existía. Solo se guarda la huella del código.
- FR-02 — Límites: 5 intentos por código (luego `429 CODIGO_BLOQUEADO`) y 3 códigos cada 10 minutos por celular (`429 DEMASIADOS_CODIGOS`). Pedir un código nuevo invalida el anterior.
- FR-03 — La sesión es una cookie `ayp_cliente` `HttpOnly` y `SameSite=Lax` de 30 días, guardada como huella en la base. «Cerrar sesión» la invalida en el servidor.
- FR-04 — El comprador guarda su nombre (2 a 80 caracteres) y hasta 10 direcciones con un nombre corto y una referencia opcional, y puede borrarlas. Nadie ve ni borra las direcciones de otra cuenta.
- FR-05 — Con la sesión abierta, la carta propone el nombre y el celular de la cuenta, y en delivery ofrece «Usar «Casa»» para cada dirección guardada. El pedido confirmado queda asociado a la cuenta. Sin sesión, el pedido se registra como invitado, sin cambios.
- FR-06 — «Tus pedidos» lista los pedidos de la cuenta con comercio, fecha, modalidad, medio de pago, estado, productos y total.
- FR-07 — «Volver a pedir» abre un carrito nuevo en el mismo comercio y el mismo canal (por tanto, con la misma comisión) con los productos que siguen disponibles, y avisa cuáles se omitieron. Si ninguno está disponible responde `SIN_DISPONIBLES`.
- FR-08 — La administración ve los SMS simulados en «Correo simulado».

Fuera de alcance: envío real de SMS o WhatsApp (proveedor y costo pendientes de decisión), ingreso con correo o redes sociales, y cuentas en dominios propios de comercio (la cookie vive en el anfitrión común; en un dominio propio se compra como invitado).
