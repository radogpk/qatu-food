# Acta de evaluación local · 028 Todos los modos de uso de Qatu Food

**Corte del 12 de diciembre de 2026, hora de Lima.** El fundador pidió: «Continua desarrollando, ademas que quiero ver la app en todos los modos que se podra usar, cliente delivery, retaurante, etc». Se revisó cada modo en tamaño de teléfono. Se rediseñaron las apps del restaurante, del repartidor y de la administración, que ahora son instalables con nombre e ícono propios, y se añadió una página de demostración con un recorrido guiado. Un pedido de prueba recorrió todos los modos de punta a punta y quedó capturado. Todo se hizo en el equipo con datos ficticios: no se publicó nada, no se hizo ningún commit y no se envió nada a terceros. [Especificación](../../specs/028-todos-los-modos/spec.md) · [Tareas](../../specs/028-todos-los-modos/tasks.md)

**Cobertura verificada.** La compilación `Nc4jxauKS9jwYauyFGVG1` pasó el typecheck y la suite completa: **158 de 158** (115 de integración con PostgreSQL y 43 de navegador o HTTP). axe no encontró problemas en las rutas públicas ni en las pantallas con sesión nuevas (`/demo`, viaje entrante, tablero del restaurante y resumen de la administración). Ensayo de carga: 2 aprobados, 8 `SIN_CUPO` y una sola referencia; p95 de 363 ms en frío y 104 ms en caliente. Respaldo `2026-12-12T20-38-47-321Z-KAgyFt`, recuperado y verificado en 1460 ms. Flutter: `flutter analyze` sin problemas y `flutter test` 19 de 19 (la app Flutter no cambió en esta entrega). Evidencia: [salida de la suite](../../.ayp-local/evidencia-028/verificacion-completa.txt), [axe de los modos](../../.ayp-local/evidencia-028/accesibilidad-modos.json) y [carga](../../.ayp-local/evidencia-028/carga-local.json).

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Turno real | Pasa en local | Sin sesión, 401; con un cuerpo inválido, 400. Fuera de turno, las opciones de delivery de la sede quedan vacías y Envíos responde 503 `SIN_ALIADO`, pero el viaje ya aceptado se puede terminar. Los eventos quedan como `[false, true]` y repetir un estado no agrega eventos. [Integración 028](../../tests/integration/modos.test.mjs) |
| AC-02 · Lo hecho hoy | Pasa en local | Viajes y envíos entregados hoy en Lima, la parte del aliado y el efectivo por rendir coinciden con la base. [Integración 028](../../tests/integration/modos.test.mjs) |
| AC-03 · Resumen de la administración | Pasa en local | Sin sesión, 401. Los totales del día coinciden con la base, la semana trae 7 días y no aparecen nombres, teléfonos ni direcciones de compradores. [Integración 028](../../tests/integration/modos.test.mjs) |
| AC-04 · Repartidor | Pasa en local | Desde `/demo`, el repartidor entra con un clic. El viaje entrante muestra «Ganas S/ …» y «Responde en N segundos». Al aceptarlo, «Aceptado» queda como paso actual. Si se apaga «Disponible», la sede deja de ofrecer delivery y el viaje sigue visible. [E2E 028](../../tests/e2e/modos.test.mjs) |
| AC-05 · Restaurante | Pasa en local | El pedido aparece en el carril «Nuevos» con «Delivery». «Pausar pedidos» pausa en el servidor («Pedidos en pausa») y «Reanudar pedidos» lo revierte. Al aceptar, el pedido pasa a «En cocina». [E2E 028](../../tests/e2e/modos.test.mjs) |
| AC-06 · Administración | Pasa en local | Tras ingresar se ve «Resumen de hoy», con 7 barras de ventas y los repartidores en turno; «Ver reparto» abre la vista de reparto. Las pruebas de administración y mensualidad se ajustaron a la nueva vista inicial. [E2E 028](../../tests/e2e/modos.test.mjs) |
| AC-07 · Accesibilidad | Pasa en local | axe (contraste, nombres, etiquetas y atributos ARIA) no encontró infracciones en las 4 pantallas nuevas con sesión ni en las rutas públicas. [Informe](../../.ayp-local/evidencia-028/accesibilidad-modos.json) |
| AC-08 · Instalables | Pasa en local | Los manifiestos de Socios y Repartidor no tienen errores. Nombre, `start_url`, `scope` e `id` corresponden a cada modo, y los íconos PNG miden lo que declaran. [E2E 028](../../tests/e2e/modos.test.mjs) |
| AC-09 · Demostración solo local | Pasa en local | La misma compilación responde 200 en `/demo` con `QATU_DEMO=1` (`:3000`) y 404 sin ella (`next start` en `:3099` con `QATU_DEMO=0`). La comprobación de publicación sigue bloqueando `QATU_DEMO=1` y ahora menciona `/demo`. [Integración 027](../../tests/integration/marca.test.mjs) · [Constancia](../../.ayp-local/evidencia-028/demo-solo-local.json) |
| AC-10 · Galería | Pasa en local | El recorrido automático sin errores de página y sin solicitudes a hosts externos dejó **44 capturas web**. A ellas se suman **5 de la app Flutter**: 49 pantallas en 9 modos. [Galería](../../.ayp-local/modos/galeria.html) |

## Los modos y cómo abrirlos

| Modo | App | Dónde | En VS Code («Ejecutar y depurar») |
| --- | --- | --- | --- |
| Cliente (delivery y recojo) | Qatu Food, web instalable | `http://127.0.0.1:3000/` | «Qatu Food · cliente (web, teléfono)» |
| Cliente en la app nativa | Qatu Food, Flutter | — | «Qatu Food · app móvil (web)», Chrome, Windows o Android |
| Envíos | Qatu Food | `/envios` | «Qatu Food · Envíos (web, teléfono)» |
| Web propia del comercio | Web del local | `/r/polleria?sede=A1` | «Qatu Food · web propia del comercio» |
| Restaurante: dueño y encargado | Qatu Food Socios | `/gestion` | «Qatu Food Socios · restaurante (teléfono)» |
| Cocina | Qatu Food Socios | `/gestion` | «Qatu Food Socios · cocina (tablet)» |
| Repartidor aliado | Qatu Food Repartidor | `/aliado` | «Qatu Food Repartidor (teléfono)» |
| Administración | Administración | `/admin` | «Qatu Food · administración» |
| Todos, con un clic por rol | Demostración | `/demo` (solo con `QATU_DEMO=1`) | «Qatu Food · demo de todos los modos» o el compuesto «todos los modos a la vez» |

Cada modo web abre Edge a tamaño de teléfono con su propio perfil (`.ayp-local/perfiles/`), así que el cliente, el restaurante y el repartidor pueden tener la sesión abierta a la vez. Antes hay que abrir la plataforma local con la tarea «AYP · plataforma local (puerto 3000)».

## Decisiones

- **«No disponible» es un estado real del servidor y no un adorno.** Mientras el aliado está fuera de turno, sus sedes no ofrecen delivery y Envíos no se le asigna. Los viajes que ya lleva continúan. La cuenta regresiva del viaje entrante (60 s) es solo orientativa: el viaje no se rechaza solo, porque no existe una asignación automática que lo reemplace.
- **Socios y Repartidor son apps web instalables, no modos de la app Flutter.** Usan la misma API, cada una tiene su manifiesto e ícono y se actualizan sin pasar por tiendas. Duplicar estos paneles en Flutter queda como opción para más adelante.
- **El resumen del administrador no muestra datos de compradores.** Solo trae cifras agregadas.
- **`/demo` está doblemente protegida.** Es una página del servidor que da 404 sin `QATU_DEMO=1`, y esa variable bloquea la comprobación previa a publicar. Las cuentas que muestra son las ficticias de la semilla.

## Hallado en las capturas y corregido

- **Pausa rápida.** Tras pausar, el servidor marca la sede como «no abierta», y la barra lo interpretaba como «cerrada por horario» y ocultaba «Reanudar pedidos». Ahora se basa en `abiertaPorHorario`.
- **Pedidos de ensayo de sesiones anteriores.** Inflaban los carriles («7 en cocina»). El recorrido primero cierra esos pedidos y viajes de ensayo por la API del panel.
- **Barra inferior de cocina.** La cocina tenía una barra inferior con una sola opción; ahora solo aparece si hay más de una vista.
- **Texto de la demostración.** «Como pedir delivery o recojo» pasó a «Como cliente».

## Pendiente

- **Implementador:** instalar Socios y Repartidor en un teléfono real por la red local y observar la cuenta regresiva y los avisos durante un turno.
- **Fundador:** decidir si la asignación debe tener un tiempo límite real en el servidor (pasar el viaje a otro repartidor) y si los modos de restaurante y repartidor deben vivir también en la app Flutter.
