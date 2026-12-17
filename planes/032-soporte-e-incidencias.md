# Fase 032 · Correcciones de la 031 y soporte e incidencias

**Autor del plan:** Claude · **Fecha:** 14 dic 2026 · **Implementa:** Antigravity · **Resultado en:** `planes/032-resultado.md`

## 1. Contexto

Lee `AGENTS.md`, `ESTADO_DEL_PROYECTO.md`, `planes/README.md`, `planes/031-resultado.md` y las actas 013 (Libro de Reclamaciones), 014 (Yape/Plin), 020 (cupones), 027 (envío gratis), 029 y 030 (repartidores) y 031 (mapa).

La revisión de la 031 dio buen resultado: 179/179 pruebas, rutas con p95 de 28 ms y 0 peticiones externas. Quedan cinco correcciones (parte A) antes de seguir. La parte B es la función que todas las apps grandes tienen y Qatu Food no: atender problemas con un pedido después de comprarlo.

## 2. Parte A · Correcciones de la 031 (hacer primero)

| # | Hallazgo en la revisión | Qué hacer |
| --- | --- | --- |
| A1 | `/api/v1/mapa/ruta`, `/distancias` y `/buscar` son públicas y no tienen límite de peticiones. `distancias` acepta 60 destinos por llamada y cada uno corre A*: un abuso puede saturar el servidor. | Aplica `excedeLimite` (o su sucesor) por IP a las tres rutas, con límites razonables (p. ej. ruta 60/min, distancias 20/min, buscar 120/min) y respuesta 429 con código. Baja `distancias` a 25 destinos. Prueba de integración para el 429. |
| A2 | La app Flutter no tiene autocompletado de direcciones; solo mapa o barrio. | Añade en `movil/` el buscador con `/api/v1/mapa/buscar`, con la misma accesibilidad que la web. Prueba de widget. |
| A3 | Solo hay 3 capturas de la 031; faltan seguimiento con «Llega en ~N min» y el portal del repartidor con la ruta. | Añade esas capturas a 412 × 915 y a la galería de modos. |
| A4 | Para que la suite no dependa de la hora, se borró el horario nocturno sin efectivo en 18 archivos de prueba. Así esas pruebas ya no corren con los valores reales de producción. | Haz que el código lea la hora con una función de reloj inyectable (p. ej. `ahoraLima()` que en pruebas se pueda fijar con una variable solo de prueba, nunca en producción). Quita la limpieza de `cash_night_from/to` de las pruebas antiguas y fija su reloj a una hora diurna. La comprobación de publicación (025) debe rechazar esa variable de prueba. |
| A5 | Las teselas y el grafo se leen de `datos/mapa/` en tiempo de ejecución. | Asegura que `datos/mapa/` entra en el respaldo, en la lista de publicación (`sdd/operacion/lista-de-publicacion.md`) y en la comprobación previa a publicar (si falta el grafo, «No lista»). |

## 3. Parte B · Soporte e incidencias

### 3.1 Decisiones ya tomadas (según Uber Eats, Rappi, PedidosYa y DiDi Food, y la ley peruana)

| Tema | Decisión |
| --- | --- |
| Entrada de ayuda | Botón «¿Problema con tu pedido?» en el seguimiento y en el historial, visible hasta 48 h después de la entrega (o de la cancelación). |
| Motivos | Falta un producto · Producto equivocado · Llegó dañado o derramado · Llegó frío o en mal estado · No llegó · Demora excesiva · Cobro incorrecto o vuelto mal dado · Problema con el repartidor · Otro. En Envíos: paquete dañado, no recogido, no entregado. |
| Evidencia | Foto obligatoria para «dañado», «equivocado» y «mal estado» (hasta 3 fotos, WebP, sin metadatos EXIF de ubicación). |
| Compensación | Automática dentro de reglas: producto faltante o equivocado → importe de esos productos; dañado o mal estado → importe del producto afectado; no llegó (confirmado por soporte) → total del pedido incluido el envío. Fuera de reglas o por encima de S/ 60 → revisión manual. |
| Forma de devolver | El comprador elige: **saldo Qatu** (al instante, usable en próximos pedidos, sin vencimiento) o **devolución de dinero** por Yape o Plin, que el admin registra a mano con el número de operación, en un plazo de hasta 7 días. Nunca se obliga a aceptar saldo: el Código de Protección al Consumidor permite pedir el dinero. |
| Quién asume el costo | Falla del local (falta, equivocado, mal estado) → comercio. Falla del reparto después de recoger (dañado en camino, no llegó) → operador aliado. Cortesía o caso dudoso → plataforma. Todo se refleja en la liquidación (003, 030) y en la caja (005) con su motivo. |
| Cancelaciones | El comprador cancela gratis hasta que el local acepta. Después solo con soporte. Si el local rechaza o no responde en 5 min (configurable), el pedido se cancela solo y el comprador no paga nada. |
| Chat del pedido | Comprador ↔ repartidor (desde que acepta hasta 1 h después de entregar) y comprador ↔ local (hasta la entrega), con mensajes rápidos predefinidos. Sin mostrar teléfonos; se bloquean números de teléfono y enlaces en el texto. Retención: 90 días, luego se anonimiza. |
| Soporte | Bandeja en `/admin` con casos, estados (Abierto, En revisión, Esperando al comprador, Resuelto, Rechazado), prioridad, plazo de respuesta (meta: primera respuesta en 15 min en horario de atención), notas internas, respuestas guardadas e historial. |
| Libro de Reclamaciones | Cualquier caso puede escalarse al Libro (013) con un clic, copiando los datos; el Libro sigue siendo independiente y con sus 15 días hábiles. |
| Abuso | Límite de 3 compensaciones automáticas por comprador en 30 días; después, revisión manual. Alerta al admin por patrones (mismo comprador, mismo repartidor o mismo local con muchas incidencias). |

### 3.2 Alcance técnico
- Migración nueva (usa el siguiente número libre en `db/migrations/`): casos de soporte, mensajes de chat, fotos de evidencia, movimientos de saldo Qatu (libro mayor con saldo siempre derivado de movimientos, nunca editable) y reglas de compensación configurables.
- Saldo Qatu: se aplica en el pago antes del medio elegido, se ve en «Cuenta», y entra en reportes y liquidación. Idempotente y seguro ante concurrencia (dos pestañas no pueden gastar el mismo saldo).
- Chat en tiempo casi real con el mismo mecanismo de avisos de 011/030 (sondeo o SSE local), con aviso push simulado.
- Pantallas en web y Flutter: ayuda del pedido, chat, saldo; en Socios (local) y Repartidor: chat y casos que les afectan; en `/admin`: bandeja, detalle del caso, reglas y métricas (incidencias por local y repartidor, tiempo de primera respuesta y de resolución, costo de compensaciones por responsable).
- `/demo` y recorrido guiado con un caso de «falta un producto» resuelto con saldo y otro de «no llegó» resuelto con devolución por Yape.
- Seguridad: cada parte solo ve sus casos y mensajes; cocina no ve montos ni chat con el comprador; fotos con límite de tamaño y tipo; texto escapado (sin XSS); sin datos personales en avisos.

### 3.3 Fuera de alcance
Pasarela de pago real, reembolso automático a tarjeta, chatbot con IA y atención telefónica.

## 4. Criterios de aceptación

1. A1–A5 hechos, con sus pruebas.
2. Un comprador reporta «falta un producto» con el pedido entregado, recibe la compensación automática como saldo y la usa en otro pedido; la liquidación del comercio muestra el descuento.
3. Un comprador elige devolución en dinero; el admin la registra con número de operación; el caso queda resuelto y la caja muestra la salida.
4. «No llegó» pasa a revisión manual y, al aprobarse, el costo se carga al operador.
5. La cuarta compensación automática en 30 días va a revisión manual.
6. El chat no muestra teléfonos y bloquea números y enlaces; se cierra en los plazos definidos.
7. Cancelación gratis antes de aceptar; cancelación automática si el local no responde en 5 min.
8. Escalar al Libro de Reclamaciones crea la hoja con los datos del caso.
9. Ninguna parte ve casos, mensajes ni fotos de otra (pruebas de permisos).
10. 0 peticiones externas en pruebas y capturas.

## 5. Verificación obligatoria

Igual que la 031: `pnpm run typecheck`, `pnpm test` completo, ensayo de carga (añade concurrencia sobre el saldo Qatu), respaldo con restauración (incluye saldo, casos y fotos), axe a 360 y 412 px, `flutter analyze` y `flutter test`, capturas a 412 × 915 de todas las pantallas nuevas en la galería de modos, revisión de código y seguridad, `specs/0NN-soporte-e-incidencias/`, acta y `ESTADO_DEL_PROYECTO.md` con el cuadro regenerado. Usa para el expediente el siguiente número libre de `specs/` y anótalo.

## 6. Formato del resultado (`planes/032-resultado.md`)

Las mismas 8 secciones de la 031: Resumen · Tareas (cada punto A1–A5, §3 y §4 con estado y evidencia) · Pruebas (números exactos) · Archivos principales · Desviaciones del plan · Problemas abiertos · Decisiones tomadas · Datos descargados (debería ser «ninguno»).

Si te bloqueas en un punto más de 15 minutos, anótalo en «Problemas abiertos» y sigue con el resto.
