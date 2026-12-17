# Acta de evaluación local · 029 Repartidores con cuenta propia y asignación automática

**Corte del 12 de diciembre de 2026, hora de Lima.** El fundador eligió la mejora «Repartidores con cuenta y asignación»: «Cada motorizado tendrá su cuenta y, si uno no responde a tiempo, el viaje pasa al siguiente disponible». Cada repartidor tiene ahora su cuenta dentro del operador aliado, y el usuario del aliado pasa a ser el despachador del equipo. Cada viaje y cada Envío se ofrece a un repartidor a la vez, con un plazo para responder. Si nadie lo toma, se alerta al despacho y al local. La ganancia y el efectivo se llevan por repartidor. Todo se hizo en el equipo con datos ficticios: no se publicó nada, no se hizo ningún commit y no se envió nada a terceros. [Especificación](../../specs/029-repartidores-asignacion/spec.md) · [Tareas](../../specs/029-repartidores-asignacion/tasks.md)

**Cobertura verificada.** La compilación `uaBF0JErEJHja_5f8j_2W` pasó el typecheck y la suite completa: **166 de 166** (122 de integración con PostgreSQL y 44 de navegador o HTTP). axe no encontró infracciones en las 5 pantallas nuevas (despacho con equipo, cambio de clave, oferta al repartidor, alerta en el local y repartidores en `/admin`) ni en las rutas públicas. Ensayo de carga:
- **Asignación concurrente:** 5 repartidores y 15 Envíos, con aceptaciones y asignaciones manuales simultáneas; los 15 quedaron entregados, cada uno con un solo repartidor, sin ofertas dobles ni sobrecapacidad.
- **Contención de cupos:** 2 aprobados y 8 `SIN_CUPO`, con una sola referencia.
- **Latencia:** p95 de 331 ms en frío y 72 ms en caliente.

Respaldo `2026-12-12T21-52-54-229Z-lUPyTZ`, recuperado y verificado en 1149 ms. Flutter: `flutter analyze` sin problemas y `flutter test` 19 de 19 (la API que usa la app no cambió). Evidencia: [salida de la suite](../../.ayp-local/evidencia-029/verificacion-completa.txt), [axe](../../.ayp-local/evidencia-029/accesibilidad-repartidores.json), [carga](../../.ayp-local/evidencia-029/carga-local.json) y [galería](../../.ayp-local/modos/galeria.html).

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Alta con datos mínimos | Pasa en local | Se rechazan un celular inválido, una moto sin placa, un usuario ya usado (incluido el del despachador) y los campos extra. El alta devuelve una clave temporal. El documento sale enmascarado (`•••••001`) y el número completo nunca sale del servidor. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-02 · Cuenta del repartidor | Pasa en local | Con la clave temporal, el repartidor no recibe nada (`CLAVE_TEMPORAL`) hasta crear la suya. No accede a lo del despachador (`SOLO_DESPACHADOR`). [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-03 · Oferta, rechazo, vencimiento y alerta | Pasa en local | Sin nadie disponible, el viaje queda «sin repartidor». En cuanto alguien se pone disponible, recibe la oferta (60 s, sin el contacto del comprador). Si la rechaza, pasa al siguiente más cercano; si vence, al otro; si no queda nadie, se alerta al despacho y al local. La asignación manual es idempotente, cada repartidor ve solo lo suyo y quien tiene capacidad 1 y está en viaje no recibe más. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-04 · Concurrencia | Pasa en local | Con 10 Envíos y 8 barridos en paralelo, cada repartidor y cada envío tiene a lo sumo una oferta pendiente. Si un repartidor acepta mientras el despachador asigna, queda un solo repartidor. Dos ofertas pendientes para el mismo envío son imposibles por índice único. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-05 · Suspensión y baja | Pasa en local | No se puede suspender a quien tiene un viaje en curso. La suspensión exige motivo, cierra las sesiones y retira las ofertas. La baja desde `/admin` borra acceso, celular y documento, conserva el nombre y queda auditada sin datos personales. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-06 · Dinero por repartidor | Pasa en local | Probado con un pedido en efectivo y un Envío pagado con Yape. La ganancia y el efectivo del repartidor coinciden con la base. Una rendición con diferencia exige nota, repetirla no duplica y otro monto se rechaza. La suma por repartidor es igual a lo del operador y el viaje figura en la liquidación de 003. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-07 · Cupo lleno por asignación manual | Pasa en local | Si el despachador asigna otro viaje a quien tenía una oferta pendiente, esa oferta pasa al acto a otro repartidor y no queda bloqueada hasta vencer. [Integración 029](../../tests/integration/repartidores.test.mjs) |
| AC-08 · En el teléfono, accesible | Pasa en local | Se recorrió en el teléfono: alta desde el portal, cambio de clave, oferta con «Responde en N segundos», aceptación con el contacto visible, «En viaje» en el despacho, «Sin repartidor» en el local y en el despacho, vista en `/admin`, incidencia y baja. axe no encontró infracciones. [E2E 029](../../tests/e2e/repartidores.test.mjs) |
| AC-09 · Carga con asignación concurrente | Pasa en local | Por HTTP, con 5 repartidores y 15 Envíos aceptando y asignando a la vez: todos entregados, sin dobles y sin errores del servidor. [Carga](../../.ayp-local/evidencia-029/carga-local.json) |

## Cómo verlo

- **Demostración:** `http://127.0.0.1:3000/demo` (con `QATU_DEMO=1`). El recorrido guiado incluye «La repartidora acepta y entrega» (Rosa) y «El despacho controla». Las tarjetas entran como despacho (`operador.local`) o como Rosa, Julio o Nilda (`rosa.reparto`, `julio.reparto` y `nilda.reparto`, con la clave de ensayo `RepartoLocal-029!`).
- **Galería:** `.ayp-local/modos/galeria.html`, con 62 pantallas en 11 modos. Suma 6 pantallas del despacho y 7 de los repartidores. Se regenera con `capturar-modos.mjs` seguido de `capturar-repartidores.mjs`.

## Decisiones

- **El usuario del aliado pasa a ser el despachador.** Un operador sin repartidores registrados sigue funcionando como antes: el despachador acepta y lleva los viajes. Con equipo, la tarjeta ofrece «Llevarlo yo» como acción secundaria y la asignación manual como principal.
- **El orden de las ofertas es cercanía, luego zona, luego carga y luego espera.** La cercanía usa solo la última ubicación de los últimos 30 minutos, y solo se guarda el último punto: no hay historial de recorridos del repartidor.
- **Las ofertas vencidas se resuelven al consultar, sin un proceso aparte.** Ocurre en cada consulta del portal, del tablero del local y de la administración, porque la instalación local no tiene tareas programadas. Con el portal abierto, la oferta pasa al siguiente en segundos.
- **La liquidación con la plataforma sigue siendo por operador (003).** La rendición diaria del repartidor es un control entre el despachador y su equipo, y sus cifras salen de las mismas entregas.
- **Datos personales mínimos (Ley 29733).** El comprador no recibe datos del repartidor; el local ve solo su nombre, y la cocina ni eso. La baja anonimiza.

## Hallado en la revisión y corregido

- **Interbloqueo bajo carga.** Con aceptaciones y asignaciones manuales simultáneas, PostgreSQL abortó una operación por interbloqueo (`40P01`) y respondió 503. Se fijó un orden de bloqueo único (viaje → repartidor → oferta) y la asignación manual ya no ofrece otros viajes dentro de su transacción. Además, se reintenta ante `40P01` o `40001`. Cuatro corridas seguidas terminaron sin errores.
- **Oferta bloqueada por cupo.** Si el despachador llenaba el cupo de un repartidor que tenía una oferta pendiente, esa oferta quedaba retenida hasta vencer. Ahora pasa a otro de inmediato (AC-07).
- **Privacidad en cocina.** El nombre del repartidor y la alerta llegaban también al rol de cocina; la prueba 008 lo detectó y se movieron a los datos que la cocina no recibe.
- **Temporizador.** La oferta podía mostrar 69 s sobre un plazo de 60; ahora nunca supera el plazo.
- **Textos.** «1 viajes» pasó a «1 viaje».

## Pendiente

- **Implementador:** probar con dos teléfonos reales por la red local que la oferta pasa de uno a otro al vencer el plazo, y medir el consumo de batería al compartir la ubicación.
- **Fundador:** decidir si el repartidor puede «soltar» un viaje aceptado sin cancelar el pedido (hoy lo reasigna el despachador), si la rendición del efectivo debe llegar a la liquidación de la plataforma y si los repartidores tendrán avisos push reales en el teléfono.
