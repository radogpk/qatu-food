# Acta de evaluación local · 024 Proveedores simulados

**Corte del 7 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17, Next.js (compilación `W51N4I_q1p0TxyN2ue-oB`) y Flutter que la plataforma ya tiene los puntos de conexión para tres proveedores y que cada uno responde con un proveedor **simulado**:

- comprobantes electrónicos;
- pasarela de pagos;
- notificaciones push.

Nada sale del equipo. No se emitió ningún comprobante ante SUNAT, no se cobró con tarjeta y no se envió ninguna notificación. [Especificación](../../specs/024-proveedores-simulados/spec.md) · [Tareas](../../specs/024-proveedores-simulados/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** El typecheck no dio errores. La suite completa pasó **132 de 132**: 94 pruebas de integración y 38 de navegador, de las cuales 4 de integración y 1 de navegador son nuevas. El ensayo de carga dio p95 de 334,92 ms en frío y 37,70 ms en caliente; la contención de cupos aprobó 2 pedidos y rechazó 8 sin cupo, y la idempotencia en paralelo dejó una sola referencia. El respaldo `2026-12-07T03-57-24-157Z-uMasO8` se recuperó y verificó en 1,108 s. `flutter analyze` no encontró problemas y `flutter test` pasó **14 de 14**, con 2 pruebas nuevas del registro para los avisos. [Salida completa](../../.ayp-local/evidencia-024/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Selección de proveedor | Pasa en local | Sin variables, los tres proveedores son `simulado`. Con `AYP_PROVEEDOR_COMPROBANTES=sunat-real`, registrar un pago da `PROVEEDOR_NO_CONFIGURADO` y no queda ningún pago a medias. [Integración 024](../../tests/integration/proveedores.test.mjs) |
| AC-02 · Comprobantes | Pasa en local | Dos pagos con RUC dan `F001-00000001` y `F001-00000002`, aceptados con código `SIM-0`. Un comercio sin RUC recibe `B001-00000001`. Con el operador caído, el comprobante queda pendiente; el reintento falla una vez más y luego se acepta con el mismo número; cada reintento queda en la auditoría. Al anular el segundo pago sale `FC01-00000001`, que remite a `F001-00000002`. El dueño ve solo sus comprobantes, con la marca «simulado». |
| AC-03 · Pasarela simulada | Pasa en local | Se comprobó lo siguiente: `encargado` recibe 403 y otro comercio, 404; una firma alterada o ausente da 401; el aviso aprobado registra el pago `pasarela` con su factura, y repetirlo no duplica nada; un rechazo no registra pago; una intención vencida da `INTENCION_VENCIDA`; si AYP registra un pago antes del aviso, la intención queda en `conflicto`, sale primero en administración y se audita. A 390 px, el dueño paga desde «Plan», aprueba en la pasarela y vuelve con «Pagado» y su factura simulada. La intención ya resuelta no se puede volver a aprobar. Sin errores de consola. [E2E 024](../../tests/e2e/proveedores.test.mjs) · [Pasarela](../../.ayp-local/evidencia-024/024-pasarela-simulada-390.png) · [Plan pagado](../../.ayp-local/evidencia-024/024-plan-pagado-390.png) · [Administración](../../.ayp-local/evidencia-024/024-admin-push-390.png) |
| AC-04 · Push simulado | Pasa en local | Un pedido sin dispositivos no genera mensajes. Con tres dispositivos, cada cambio de estado deja un mensaje por dispositivo; el cuarto dispositivo da `DEMASIADOS_DISPOSITIVOS`. Los mensajes llevan solo la referencia y el estado: ni nombre, ni teléfono, ni importes. La bandeja de `/admin` recorta el identificador del dispositivo. La app registra un identificador simulado al confirmar y, si el registro falla, el pedido y el seguimiento siguen igual. [Prueba de la app](../../movil/test/compra_test.dart) |

## Revisión de código

- **Corregido (seguridad):** con la configuración por defecto, un servidor publicado habría ofrecido la pasarela simulada, y un dueño habría podido dar por pagada su mensualidad sin pagar. Ahora la pasarela, su página y su aviso solo funcionan fuera de producción o con `AYP_PASARELA_SIMULADA=1`, que solo figura en `.env.local`. En `.env.example` está documentada como «nunca en un servidor publicado». Una prueba lo cubre.
- **Corregido:** el proveedor simulado rechazaba las series de notas de crédito (`FC01`, `BC01`) por un patrón mal escrito. La prueba AC-02 lo detectó.
- **Corregido:** el formulario de la pasarela llegaba con `Origin: null` porque todo el sitio declara `no-referrer`. Solo esa página declara ahora `same-origin`, y el control de origen sigue estricto.
- **Corregido:** la vuelta al panel usaba `localhost` en vez del host pedido, y la sesión se perdía. Ahora es una dirección relativa.
- **Firma y aviso:** HMAC-SHA256 del cuerpo crudo, comparado en tiempo constante. El cuerpo tiene un máximo de 4 KiB y un límite de 120 avisos por minuto. El aviso bloquea la intención y el estado de cuenta, y el importe tiene que coincidir con la intención y con el saldo.
- **Comprobantes:** el correlativo se toma con bloqueo de fila dentro de la transacción del pago, sin huecos. El envío al proveedor ocurre después de confirmar, así que su falla no deshace el pago.
- **Datos:** todo el SQL va parametrizado y React escapa los textos. La bandeja push no muestra datos del comprador.

## Límites

- Los tres proveedores son simulados. Contratar un operador de comprobantes (OSE o PSE), una pasarela y un servicio push (FCM, con HTTPS) es decisión del fundador.
- Los comprobantes son de AYP a sus comercios, por la mensualidad. Los de cada comercio a sus compradores no entran en esta entrega.
- Un cobro en `conflicto` se devuelve a mano. No hay devoluciones automáticas.
- La app solo registra el dispositivo y no muestra notificaciones del sistema. Eso requiere el servicio push real.
