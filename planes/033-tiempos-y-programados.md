# Fase 033 · Correcciones de la 032 · Tiempos de preparación, pedidos programados y saturación del local

Plan escrito por Claude el 14 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/033-resultado.md` (formato del §6).

## 0. Reglas fijas (no cambian)

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación, descargas ni servicios externos (SMS, correo, push real, pasarelas, OSE/PSE).
- Método SDD: expediente `specs/033-tiempos-y-programados/` (spec, plan, tasks, aceptacion), acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas para que pasen. Datos de ensayo ficticios. La demo no llega a producción.
- Revisión de código y de seguridad propia antes de cerrar.

## 1. Contexto

La 032 se revisó en código. Está bien resuelto: bloqueo asesor por teléfono en el saldo (sin doble gasto), WebP re-codificado con sharp (sin EXIF), límites por IP en `/api/v1/mapa/*`, reloj `ahoraLima()`. Hay **un fallo grave** y tres menores que van en la Parte A y se corrigen antes de lo nuevo.

## 2. Parte A · Correcciones de la 032 (obligatorias, primero)

### A1 · GRAVE: el saldo Qatu se puede gastar escribiendo el celular de otra persona

- Hoy `confirmOrder` (`src/compra-servidor/compras.ts` ~l. 366–377) descuenta saldo con `body.contacto`, que el comprador escribe libremente. Y la revisión del carrito (~l. 267–275) consulta el saldo de `body.compradorTelefono`: cualquiera puede ver y gastar el saldo de un número ajeno.
- Corrección:
  1. El saldo solo se consulta y se usa con una **sesión de comprador verificada por código** (la de `/api/v1/cuenta/codigo` → `sesion`). El teléfono sale de la sesión, nunca del cuerpo de la petición.
  2. Si llega `usarSaldo: true` sin sesión, o con un contacto distinto al de la sesión, responder 403 `SALDO_REQUIERE_SESION` y no crear el pedido con saldo (el pedido sin saldo sigue funcionando).
  3. Quitar `compradorTelefono` como fuente de saldo en la revisión del carrito.
  4. Los abonos de soporte se siguen acreditando al teléfono del pedido; el comprador los ve y usa al entrar con su código. `GET /cuenta/sesion` mantiene `saldoCentimos` solo para sesión verificada.
  5. Pruebas nuevas: invitado con el número de otro no puede ver ni usar saldo (403, saldo intacto); sesión A no puede usar saldo de B; sesión correcta sí; la prueba de carga de saldo concurrente sigue pasando.

### A2 · Límites por IP en las rutas nuevas de seguimiento

Añadir `excedeLimite` a `seguimiento/[token]/{cancelar,soporte,chat}` y `envios/seguimiento/[token]/{soporte,chat}`. Valores: chat 30/min, soporte 6/10 min (con fotos), cancelar 10/10 min. Prueba de integración que llega al 429.

### A3 · `comprobar-publicacion.mjs` debe bloquear también `QATU_PRUEBAS_URL`

Hoy `ahoraLima()` acepta el reloj fijo en producción si existe `QATU_PRUEBAS_URL`, y el comprobador solo bloquea `QATU_RELOJ_PRUEBA`. Bloquear ambas en la comprobación previa y añadir `QATU_PRUEBAS_URL` a `sdd/operacion/lista-de-publicacion.md`.

### A4 · Filtro de teléfonos en el chat

Normalizar el texto antes de comparar (quitar espacios, puntos, guiones y pasar palabras de dígitos "nueve", "ocho"… a números) para que "9 8 7 6 5 4 3 2 1" o "nueve ocho siete…" también se bloqueen. No bloquear importes con "S/" ni horas como "12:30". Pruebas con 6 casos (3 bloqueados, 3 permitidos).

## 3. Parte B · Tiempos, programados y saturación

### 3.1 Decisiones (tomadas con base en la competencia)

| Tema | Qué hacen los grandes | Decisión Qatu Food |
| --- | --- | --- |
| Tiempo de preparación | Uber Eats y DiDi Food: tiempo base por tienda, el local lo ajusta al aceptar cada pedido; Uber también permite tiempo por plato | Base por sede (ya existe `prep_minutes`, 5–120). Opcional por plato (`prep_minutes` en producto, toma el mayor del carrito). Al aceptar, el local puede sumar +5, +10 o +15 min a ese pedido. Tope total 90 min |
| ETA al comprador | Todos muestran un **rango** ("25–35 min"), no un minuto exacto | ETA = max(preparación, llegada del repartidor al local) + ruta local→cliente (A* de la 031) + 3 min de entrega. Se muestra como rango de 10 min redondeado a 5. Se recalcula al aceptar, al asignar repartidor y al recoger |
| Modo ocupado | Uber Eats "Busy mode" y DiDi "modo ocupado": suman minutos por un tiempo | Botón "Estoy ocupado": +10, +20 o +30 min por 30, 60 o 90 min, o hasta apagarlo. La vitrina muestra el tiempo mayor y la etiqueta "Alta demanda" |
| Saturación automática | Rappi y Uber regulan por carga de cocina | Capacidad por sede (por defecto 8 pedidos activos sin recoger). Al llegar al 100 %, +10 min automáticos; al 150 %, pausa automática de 15 min. Ambos se levantan solos al bajar la carga y quedan en el historial |
| Pausa por pedidos sin respuesta | Uber Eats y PedidosYa pausan la tienda que deja pedidos sin aceptar | 2 pedidos seguidos vencidos por los 5 min de la 032 ⇒ pausa automática de 30 min, aviso al local y alerta en Admin. El local puede reanudar antes |
| Pausa manual | Todos permiten cerrar temporalmente con duración | La pausa de la 014 gana duración (15, 30, 60 min o resto del día) y motivo. Al vencer se reabre sola. En la vitrina: "Cerrado por ahora · abre a las HH:MM" |
| Pedidos programados | PedidosYa y Uber Eats permiten programar en franjas; Uber hasta varios días | Hoy y los 2 días siguientes, franjas de 15 min dentro del horario del local. Primera franja = ahora + preparación + ruta + 15 min. Se puede programar con el local pausado o cerrado si la franja cae en su horario |
| Capacidad por franja | Los grandes limitan franjas llenas | Máximo 4 programados por franja de 15 min por sede (editable). Franja llena = no seleccionable |
| Liberación a cocina | El pedido programado llega al local antes de la hora | Pasa a "nuevo" para el local en (franja − preparación − ruta − 10 min). Ahí corre la aceptación de 5 min; si vence, se cancela y se devuelve como en la 032. La asignación de repartidor usa la misma hora |
| Pago y cancelación del programado | PedidosYa cobra al confirmar; cancelación gratis antes de que el local empiece | Mismos medios de pago que el pedido normal (el efectivo nocturno de la 030 se valida con la hora de la franja). Cancelación gratuita hasta la liberación a cocina; después, con las reglas de la 032 |
| Recordatorios | Uber avisa antes de la entrega programada | Aviso al comprador al liberar a cocina y al asignar repartidor (proveedor de avisos simulado ya existente) |
| Días especiales | Uber y DiDi permiten horarios de feriado | Fechas especiales por sede (cerrado o con horario distinto) que mandan sobre el horario semanal. Precargar en la demo Semana Santa ficticia |
| Retraso | Uber y DiDi avisan y compensan si hay demora grave | Si el pedido supera el extremo alto del rango en 15 min: aviso al comprador y alerta en Admin; a los 20 min se habilita la compensación por retraso de la 032 (sin crear reglas nuevas) |
| Métricas para el local | Uber Eats Manager muestra precisión de preparación | En el panel del local y en Admin: tiempo medio real de preparación vs. declarado, % aceptación, pedidos vencidos y minutos en pausa de los últimos 7 días |

### 3.2 Alcance

1. **Datos**: migración `036-tiempos-y-programados.sql`: `prep_minutes` opcional en productos; `capacity_active`, `slot_capacity`, `busy_extra_minutes`, `busy_until`, `paused_until`, `pause_reason` por sede; tabla de fechas especiales; columnas de pedido `scheduled_for`, `release_at`, `extra_prep_minutes`, `eta_min_at`, `eta_max_at`; historial de cambios de estado del local (ocupado, pausa, automática o manual). Todas las horas con `ahoraLima()`.
2. **Motor**: `src/tiempos/` con cálculo de preparación, ETA en rango, franjas disponibles (con capacidad y horario especial), liberación de programados y saturación. El barrido de 3 s existente (`src/avisos/ciclo.ts`) libera programados, levanta pausas y modos ocupados vencidos y aplica las reglas automáticas. Sin doble liberación con dos barridos a la vez (bloqueo o `UPDATE … WHERE release_at <= now AND estado = 'programado' RETURNING`).
3. **APIs**: franjas disponibles por sede; checkout con `programadoPara`; local: ajustar tiempo al aceptar, modo ocupado, pausa con duración, fechas especiales, capacidad; Admin: ver y forzar estado de cualquier sede.
4. **Web**: selector "Lo antes posible / Programar" en el carrito con días y franjas; rango de ETA en vitrina, tarjeta de local, carrito y seguimiento; etiquetas "Alta demanda" y "Cerrado por ahora · abre HH:MM"; panel del local con botones de ocupado, pausa, +min al aceptar, pestaña "Programados" y métricas; Admin con mapa de estado de sedes y alertas; `/demo` con un flujo guiado de programado y de saturación.
5. **Flutter** (`movil/`): mismo selector de programado, rango de ETA y etiquetas en la app del comprador; modo restaurante con ocupado, pausa y +min.
6. **Fuera de alcance**: Envíos programados, pedidos recurrentes, pedidos de grupo, avisos push reales.

## 4. Criterios de aceptación

1. A1: invitado o sesión ajena no ve ni usa saldo de otro número (403, saldo intacto); la sesión dueña sí.
2. A2–A4 con sus pruebas pasando.
3. El ETA se muestra como rango y cambia al activar el modo ocupado (+20 ⇒ el rango sube 20 min en vitrina y carrito).
4. Al superar la capacidad se suman 10 min y al 150 % se pausa 15 min; ambos se levantan solos con el reloj de prueba.
5. Dos pedidos vencidos seguidos pausan la sede 30 min y alertan en Admin.
6. Un pedido programado para mañana 13:00 no aparece al local hasta su hora de liberación, y aparece una sola vez aunque corran dos barridos a la vez.
7. Una franja con 4 programados no se ofrece; una fecha especial "cerrado" no ofrece franjas.
8. Cancelación de programado gratis antes de la liberación; después aplica la 032.
9. Efectivo nocturno validado con la hora de la franja, no con la hora de compra.
10. Retraso de +20 min sobre el rango habilita la compensación de la 032.
11. Métricas de 7 días visibles en el panel del local y en Admin con datos de ensayo.
12. Flutter: selector de programado y modo restaurante con ocupado y pausa, con pruebas.

## 5. Verificación (igual que las fases anteriores)

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + e2e) sin fallos; incluir `tests/integration/tiempos.test.mjs` y `tests/e2e/tiempos.test.mjs`.
- `pnpm run test:carga` con un caso nuevo: 20 checkouts concurrentes a la misma franja con capacidad 4 ⇒ exactamente 4 aceptados; y liberación concurrente sin duplicados. Reportar p50 y p95.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs` aprobado con las tablas nuevas.
- `node scripts/comprobar-publicacion.mjs --env .env.example` con `QATU_PRUEBAS_URL` bloqueada.
- axe-core 0 infracciones a 360 y 412 px en carrito con programado, panel del local y seguimiento.
- 0 peticiones externas y 0 errores de consola.
- Capturas 412×915 en `.ayp-local/modos/`: `033-carrito-programar.png`, `033-vitrina-alta-demanda.png`, `033-local-ocupado.png`, `033-local-programados.png`, `033-admin-sedes.png`; actualizar `galeria.html`.
- `flutter analyze --no-pub` limpio y `flutter test --no-pub` en verde.
- Revisión de código y de seguridad (permisos por sede, nadie cambia el estado de otra sede, franjas no manipulables desde el cliente).

## 6. Formato del resultado (`planes/033-resultado.md`)

1. Resumen · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (debe ser "Ninguno").

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
