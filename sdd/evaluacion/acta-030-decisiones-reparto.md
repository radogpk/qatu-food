# Acta de evaluación local · 030 Decisiones de reparto según las grandes apps

**Corte del 13 de diciembre de 2026, hora de Lima.** El fundador delegó las tres decisiones abiertas de 029: «Para esas decisiones analiza los grandes y tomemos las mejores opciones». Se adoptó la práctica común de Uber Eats, DiDi Food, Rappi y PedidosYa:

1. El repartidor suelta un viaje solo antes de recogerlo; después, el despachador lo reasigna.
2. El efectivo tiene un tope y la rendición entra en la liquidación del operador.
3. Hay avisos push con un proveedor intercambiable.

Todo se hizo en el equipo con datos ficticios: no se publicó nada, no se hizo ningún commit y ningún aviso salió hacia servicios externos. [Especificación](../../specs/030-decisiones-reparto/spec.md) · [Tareas](../../specs/030-decisiones-reparto/tasks.md)

**Cobertura verificada.** La compilación `NtVDCV-lVReJ3pKO2WLzV` pasó la suite completa: **172 de 172 pruebas (128 de integración con PostgreSQL y 44 de navegador o HTTP), con typecheck**. axe no encontró infracciones, tampoco en las pantallas nuevas («Soltar viaje», reglas y liquidación del operador).

**Ensayo de carga:**
- **Asignación concurrente:** 5 repartidores y 15 Envíos, con el ciclo de fondo activo. Se entregaron 15 de 15, sin ofertas dobles ni sobrecapacidad y sin interbloqueos.
- **Contención de cupos:** 2 aprobados y 8 `SIN_CUPO`, con una sola referencia.
- **Latencia (p95):** 363 ms en frío y 68 ms en caliente.

**Respaldo:** `2026-12-14T02-54-14-567Z-nFUqcX (recuperado y verificado en 1504 ms)`.

**App Flutter:** `flutter analyze` sin problemas y `flutter test` 22 de 22, con la nueva capa de avisos.

**Evidencia:** [suite](../../.ayp-local/evidencia-030/verificacion-completa.txt), [carga](../../.ayp-local/evidencia-030/carga-local.json) y [galería](../../.ayp-local/modos/galeria.html).

## Decisiones y resultados

| Caso | Resultado | Qué se comprobó |
| --- | --- | --- |
| AC-01 · Soltar antes del recojo; reasignar después | Pasa en local | Se rechazan un motivo inválido, «otro» sin detalle y un viaje ajeno. Al soltar, el pedido sigue en pie: pasa al otro repartidor y nunca vuelve a quien lo soltó. Repetir no cambia nada. Tras el recojo, el repartidor no puede soltarlo (`YA_RECOGIDO`) ni cancelarlo (`INCIDENCIA_DEL_DESPACHO`). El despachador reasigna con motivo y decide el pago. El efectivo cuenta para quien entrega y la ganancia para quien decidió el despachador. [Integración 030](../../tests/integration/reparto-030.test.mjs) |
| AC-02 · Prioridad | Pasa en local | Un viaje soltado se ofrece antes que uno nuevo más antiguo. |
| AC-03 · Tope de efectivo | Pasa en local | Quien llega a su tope no recibe Envíos en efectivo, pero sí con Yape. Su ficha marca el tope y el saldo. Al subir el tope, lo pendiente se ofrece. |
| AC-04 · Horario sin efectivo | Pasa en local | Dentro del horario, el pedido con delivery y el Envío en efectivo se rechazan (`EFECTIVO_NOCTURNO`); con Yape se aceptan. |
| AC-05 · Liquidación del operador | Pasa en local | Constancia con huella sha256. «A rendir» es el efectivo menos la ganancia. La diferencia y la nota se ven por repartidor, y un faltante queda como deuda en su saldo. |
| AC-06 · Avisos push | Pasa en local | La oferta es urgente y dura lo mismo que la oferta (≤ 60 s). El local recibe el pedido nuevo y el comprador, el cambio de estado. Ningún texto lleva nombre, teléfono ni dirección. Con el proveedor simulado no sale nada del equipo. Con Web Push hacia un receptor local, el cifrado aes128gcm se descifra y la firma VAPID se valida. El aviso a un servicio externo queda **retenido sin ninguna conexión**, y una suscripción que responde 410 se revoca. |
| AC-07 · En el teléfono, accesible | Pasa en local | El repartidor ya no ve «Informar incidencia» y suelta el viaje con motivo. El local sigue viendo el pedido, la ficha muestra los soltados, y las reglas y la liquidación aparecen en el despacho. axe sin infracciones. [E2E](../../tests/e2e/repartidores.test.mjs) |
| AC-08 · Carga y app | Pasa en local | Asignación concurrente sin dobles. `flutter analyze` limpio y `flutter test` 22 de 22. |

## Cómo lo resuelven las grandes apps y qué se tomó

- **Soltar un viaje.** Las apps de reparto permiten desasignarse antes del recojo, con un motivo, y miden la tasa de cancelación del repartidor. Después del recojo, el caso pasa a soporte. Aquí el despachador cumple ese papel: registra la incidencia y decide quién cobra. Las tasas se muestran y alertan, pero sin castigo automático, porque el operador es un aliado local y no una flota anónima.
- **Efectivo.** Las apps llevan un saldo de efectivo por repartidor y cortan los pedidos en efectivo al pasar un límite, hasta que el repartidor deposita. También restringen el efectivo de noche por seguridad. El repartidor se queda con su ganancia y rinde el resto; la rendición entra en la liquidación del operador.
- **Avisos.** Son prioritarios para las ofertas (sonido y vibración insistentes, con la vida de la oferta) y no llevan datos personales.

## Plazo de respuesta y ciclo de fondo

El ciclo de fondo corre cada 3 s. Solo detecta ofertas ya vencidas para pasarlas al siguiente repartidor sin esperar a que alguien abra el portal, y envía los avisos pendientes. **El plazo de cada oferta sigue siendo el del operador: 60 s por defecto**, configurable de 15 a 300 s. La prueba AC-01 comprueba que la oferta se crea con 60 s.

## Hallado en la revisión y corregido

- **El navegador del comprador intentaba suscribirse al servicio de avisos externo.** La suite lo detectó por un error de consola en la prueba 011. Suscribirse contacta a Google, Microsoft, Mozilla o Apple, que son terceros. Ahora el navegador solo se suscribe si el servidor usa Web Push y tiene un servicio externo autorizado expresamente (`QATU_PUSH_HOSTS_PERMITIDOS`). Mientras tanto, la app avisa con la pantalla abierta.
- **Riesgo SSRF en avisos.** Un comprador podía registrar como destino de avisos una dirección del propio servidor. En una compilación de producción ahora se rechazan las direcciones locales y los puertos no estándar.
- **Estilos de impresión.** Un selector global de impresión rompía la compilación (CSS Modules exige selectores locales); se corrigió.
- **Prueba 029 alineada con 030.** El repartidor ya no cancela pedidos, así que el cierre de la prueba usa «Soltar viaje». La rendición esperada ahora descuenta la ganancia que el repartidor retiene, y la prueba exige que rendir todo sin retener se trate como diferencia.

## Para activar avisos reales (requiere autorización del fundador)

- **Web Push en la web:**
  1. Publicar con HTTPS.
  2. Fijar `QATU_PROVEEDOR_PUSH=webpush`, `QATU_PUSH_CONTACTO` (correo o URL de contacto de la empresa) y las claves `QATU_VAPID_PUBLICA`/`QATU_VAPID_PRIVADA` del servidor publicado.
  3. Autorizar en `QATU_PUSH_HOSTS_PERMITIDOS` los servicios de avisos de los navegadores, por ejemplo `fcm.googleapis.com`, `*.notify.windows.com`, `updates.push.services.mozilla.com` y `web.push.apple.com`.
- **FCM en la app:**
  1. Crear el proyecto Firebase de Qatu Food y registrar las apps Android (`pe.qatu.food`) e iOS.
  2. Añadir `firebase_core` y `firebase_messaging` con sus archivos de configuración.
  3. Implementar `ServicioAvisos` (`movil/lib/avisos.dart`).
  4. Fijar en el servidor la cuenta de servicio (`QATU_FCM_PROYECTO` y `QATU_FCM_CREDENCIALES`).

## Pendiente

- **Implementador:** probar con dos teléfonos reales «Soltar viaje» y el tope de efectivo, y medir la batería con la ubicación compartida.
- **Fundador:**
  - confirmar o ajustar el tope de S/ 300 y si activar el horario sin efectivo (por ejemplo, desde las 21:00);
  - autorizar los servicios de avisos al publicar.
