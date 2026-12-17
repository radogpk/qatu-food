# Plan técnico de las cuentas de comprador

La migración `db/migrations/019-cuentas-comprador.sql` crea `buyers`, `buyer_codes` (huella, vencimiento, intentos, uso), `buyer_sessions` (huella del token), `buyer_addresses`, `sms_simulado` y la columna opcional `orders.buyer_id`.

- `src/cuentas/comprador.ts` contiene `pedirCodigo`, `ingresar`, `compradorActual`, `salir`, `perfil`, `cambiarNombre`, `agregarDireccion`, `borrarDireccion`, `asociarPedido`, `repetirPedido` (abre el carrito con el token del canal original y revisa línea por línea) y `smsSimulados`.
- API: `src/app/api/v1/cuenta/[...ruta]/route.ts` con `codigo`, `sesion` (GET, POST y DELETE), `perfil` (GET y PATCH), `direcciones` y `pedidos/<ref>/repetir`. Las escrituras comprueban el origen. `POST /api/v1/pedidos` asocia el pedido si hay sesión. `GET /api/v1/admin/sms` para la administración.
- Interfaz: `src/app/cuenta/` (ingreso, datos, direcciones, historial, volver a pedir), el enlace «Mi cuenta» en la cabecera, los datos propuestos en `src/compra/carta.tsx`, las direcciones guardadas en `src/compra/entrega.tsx` y la lista «SMS simulados» en `/admin`.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
