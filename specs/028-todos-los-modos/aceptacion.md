# Aceptación de 028

## AC-01 · Turno real del repartidor
FR-01. Sin sesión: 401; cuerpo distinto de `{disponible: boolean}`: 400. Fuera de turno, las opciones de delivery de sus sedes quedan vacías y Envíos responde 503 `SIN_ALIADO`; un viaje ya aceptado puede terminar. Cada cambio queda en `delivery_shift_events`; repetir el mismo estado no agrega eventos.

## AC-02 · Lo hecho hoy
FR-01. `GET turno` cuenta viajes y envíos entregados hoy en Lima, suma la parte del aliado y el efectivo por rendir (pedido + envío en efectivo, y envíos cobrados en efectivo).

## AC-03 · Resumen de la administración
FR-04. Sin sesión: 401. Los totales coinciden con la base, la semana tiene 7 días y no hay nombres, teléfonos ni direcciones de compradores.

## AC-04 · Repartidor en el teléfono
FR-02. Con `/demo` el repartidor entra con un clic; el viaje entrante muestra lo que gana y un temporizador «Responde en N segundos»; al aceptarlo aparecen los pasos con «Aceptado» como paso actual; apagar «Disponible» deja sin delivery a la sede y el viaje aceptado sigue visible.

## AC-05 · Restaurante en el teléfono
FR-03. El pedido nuevo aparece en el carril «Nuevos» con «Delivery»; las cifras muestran «Ventas de hoy»; «Pausar pedidos» pausa en el servidor y la barra dice «Pedidos en pausa»; «Reanudar pedidos» vuelve a «Recibiendo pedidos»; al aceptar, el pedido pasa a «En cocina» y no aparece en «Listos».

## AC-06 · Administración en el teléfono
FR-04. Tras ingresar se ve «Resumen de hoy», 7 barras de ventas y los repartidores en turno; «Ver reparto» lleva a la vista de reparto.

## AC-07 · Accesibilidad
FR-02, FR-03, FR-04, FR-06. axe sin infracciones (contraste, nombres, etiquetas, atributos ARIA) en `/demo`, el viaje entrante, el tablero del restaurante y el resumen de la administración, además de las rutas públicas de siempre.

## AC-08 · Instalables por modo
FR-05. `/gestion` y `/aliado` enlazan manifiestos sin errores con nombre «Qatu Food Socios» / «Qatu Food Repartidor», `start_url`, `scope` e `id` del modo e íconos PNG del tamaño declarado.

## AC-09 · Demostración solo local
FR-06. `/demo` responde 200 con `QATU_DEMO=1` y 404 sin ella; la comprobación de publicación bloquea `QATU_DEMO=1` en producción.

## AC-10 · Galería de todos los modos
FR-07. El recorrido automático termina sin errores de página ni solicitudes a hosts externos y deja capturas 412 × 915 por modo y `galeria.html` con título y una línea por pantalla.
