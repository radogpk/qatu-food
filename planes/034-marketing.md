# Fase 034 · Correcciones de la 033 · Marketing administrable: banners, promociones, referidos y fidelización

Plan escrito por Claude el 14 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/034-resultado.md` (formato del §6).

## 0. Reglas fijas (no cambian)

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación, descargas ni servicios externos (SMS, correo, push real, pasarelas, analítica externa, OSE/PSE).
- Método SDD: expediente `specs/034-marketing/` (spec, plan, tasks, aceptacion), acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas. Datos de ensayo ficticios. La demo no llega a producción.
- Revisión de código y de seguridad propia antes de cerrar.

## 1. Contexto

La 033 se revisó en código. Está bien: el saldo ya exige sesión verificada y el mismo celular del pedido (`compras.ts` usa `telSesion`), las franjas tienen bloqueo asesor y la liberación es atómica. Quedan tres correcciones, una de ellas importante (A1).

## 2. Parte A · Correcciones de la 033 (obligatorias, primero)

### A1 · IMPORTANTE: la capacidad por franja se puede saltar con horas no alineadas

`reservarFranjaProgramada` (`src/tiempos/calculos.ts`) acepta cualquier hora (13:07, 13:08…) y cuenta la capacidad por el instante exacto. Un cliente que manipule `programadoPara` crea franjas propias sin límite.
- Rechazar con 400 `FRANJA_INVALIDA` si los minutos no son múltiplo de 15 o hay segundos o milisegundos.
- La última franja válida es la de cierre menos 15 min.
- Pruebas: 13:07 rechazada; 5 pedidos a 13:00, 13:01… con capacidad 4 dejan solo 4; la última franja del día se respeta.

### A2 · Usar la ruta real para el tiempo local→cliente

`compras.ts` estima `rutaMin = distancia / 350`. El plan de la 033 pedía la ruta A* de la 031. Usar `src/mapa/rutas.ts` (con su respaldo ×1,3 si no hay ruta) en el ETA, en la franja mínima y en la liberación. Prueba con dos direcciones de igual distancia en línea recta y distinta distancia por calle.

### A3 · Recalcular el ETA del programado al liberarlo

Hoy el programado guarda la preparación con el modo ocupado del momento de compra. Al liberarlo a cocina, recalcular preparación y rango con el estado actual de la sede y guardar el nuevo rango; si se desplaza más de 15 min, avisar al comprador. Prueba con el reloj de prueba.

## 3. Parte B · Marketing administrable

### 3.1 Decisiones (tomadas con base en la competencia)

| Tema | Qué hacen los grandes | Decisión Qatu Food |
| --- | --- | --- |
| Banners de portada | PedidosYa, Rappi y DiDi Food: carrusel en la portada con fechas, segmentado por zona o vertical | Carrusel administrable desde Admin: imagen (WebP 1200×600, sin EXIF, con texto alternativo obligatorio), destino (local, vertical, colección o cupón), fechas de inicio y fin, vertical o zona opcional y orden. Máximo 6 activos. Sin imagen subida se usa una plantilla de color con texto |
| Colecciones | Uber Eats y DiDi: filas temáticas ("Almuerzo", "Menos de S/ 15", "Nuevos") | Colecciones manuales (elegir locales o platos) y automáticas por regla (precio máximo, vertical, nuevos de 30 días, mejor valorados). Orden editable en la portada |
| Promociones del local | Uber Eats y Rappi: el local crea y paga sus ofertas (% de descuento, 2x1, plato gratis desde un mínimo) | El local crea desde su panel: % en platos elegidos (5–50 %), 2x1 en un plato y envío gratis desde un mínimo pagado por el local. Fechas y horario. Insignia en vitrina y carta. Se descuenta en su liquidación |
| Promos de la plataforma y cofinanciadas | Los grandes cofinancian con el local | Admin puede crear la misma promo pagada por la plataforma o cofinanciada (porcentaje de cada parte). La liquidación y la caja muestran cuánto pagó cada uno |
| Presupuesto de la plataforma | Control de gasto en marketing | Tope mensual de gasto promocional de la plataforma que incluye el envío gratis de la 027, cupones y cofinanciado. Alerta al 80 % y corte automático al 100 % (las promos de la plataforma se ocultan; las del local siguen) |
| Referidos | Rappi, PedidosYa y DiDi: "Invita y gana" con crédito al primer pedido | Código personal en la cuenta. El invitado recibe S/ 5 de descuento en su primer pedido (mínimo S/ 20). Quien invita recibe S/ 5 de saldo promocional cuando ese pedido se entrega sin cancelación ni devolución. Máximo 10 referidos pagados por mes. Todos los montos son editables |
| Antifraude de referidos | Los grandes bloquean el mismo teléfono, dispositivo o dirección | Solo con sesión verificada. Sin premio si el invitado ya tenía pedidos, o comparte celular, dirección de entrega o dispositivo con quien invita. Si se devuelve el pedido, se revierte el premio. Alerta en Admin al pasar 5 referidos en 24 h |
| Saldo promocional | Los créditos promocionales vencen; los reembolsos no | Nuevo tipo de saldo "promocional" que vence a los 60 días y se gasta antes que el saldo de soporte, que sigue sin vencer (032). En la cuenta se ven separados, con fecha de vencimiento |
| Fidelización | PedidosYa Plus, Rappi Prime y Uber One son suscripciones de pago | La suscripción queda para después del piloto (necesita cobro recurrente real). Ahora: tarjeta de sellos por local, opcional y pagada por el local ("5 pedidos ⇒ 6.º con X % de descuento", 5–30 %), con pedidos mínimos y vencimiento de 90 días |
| Novedades y avisos de marketing | Todos piden permiso aparte para avisos promocionales | Consentimiento separado y opcional (Ley 29733), apagado por defecto y revocable. Máximo 1 aviso promocional al día, nunca entre 21:00 y 09:00. Bandeja "Novedades" en la app. Proveedor de avisos simulado |
| Medición | Paneles de campaña en Uber Eats Manager | Impresiones y toques de banners y colecciones registrados en la propia base (sin analítica externa ni datos personales en la medición), canjes, costo por pedido y pedidos atribuidos. Panel en Admin y, para sus promos, en el local |

### 3.2 Alcance

1. **Datos**: migración `037-marketing.sql`: banners, colecciones (y sus elementos o reglas), promociones (pagador, reparto, tipo, alcance, horario), presupuesto mensual y gasto, códigos y referidos, sellos por local, tipo `promo` con vencimiento en `wallet_movements`, consentimiento de marketing, novedades y eventos de medición agregados por día.
2. **Motor**: `src/marketing/` con la selección de banners y colecciones vigentes (hora de `ahoraLima()`), el cálculo de promociones en el carrito (una promo del local + un cupón como máximo; el mejor para el comprador; nunca deja el total por debajo de 0 ni el envío negativo), referidos con antifraude, sellos y descuento del presupuesto. Todo cálculo de precio se hace en el servidor.
3. **Liquidaciones**: líneas separadas de descuento pagado por el local, por la plataforma y cofinanciado.
4. **APIs**: Admin (banners, colecciones, promos, presupuesto, referidos, medición); local (sus promos, sellos y métricas, solo de su sede); comprador (código de referido, saldo promocional, sellos, novedades y consentimiento).
5. **Web**: carrusel y colecciones en la portada; insignias de promo en vitrina y carta; desglose en el carrito ("Promo del local", "Cupón", "Saldo"); "Invita y gana", sellos, saldo promocional y Novedades en `/cuenta`; panel del local con Promociones y Sellos; Admin con Marketing y presupuesto; `/demo` con un recorrido guiado.
6. **Flutter** (`movil/`): carrusel, colecciones, insignias, Invita y gana, sellos y Novedades en el comprador; promociones en el modo restaurante.
7. **Fuera de alcance**: suscripción de pago, avisos push reales, anuncios pagados por locales (posición patrocinada), analítica externa.

## 4. Criterios de aceptación

1. A1–A3 con sus pruebas pasando.
2. Un banner programado aparece y desaparece solo en sus fechas (reloj de prueba) y respeta vertical o zona.
3. Una promo 2x1 del local se aplica en el servidor aunque el cliente envíe otro precio, y se descuenta en la liquidación del local.
4. Promo cofinanciada 50/50: la liquidación y la caja muestran cada parte.
5. Al llegar al 100 % del presupuesto se ocultan las promos de la plataforma y el envío gratis de la plataforma; las del local siguen.
6. Referido válido: S/ 5 al invitado en su primer pedido y S/ 5 de saldo promocional a quien invita al entregarse. Mismo celular, dirección o dispositivo, o un invitado con pedidos previos: sin premio. Una devolución revierte el premio.
7. El saldo promocional vence a los 60 días y se gasta antes que el de soporte.
8. Sellos: el 6.º pedido recibe el descuento y la tarjeta se reinicia.
9. Sin consentimiento no llega ningún aviso promocional; con consentimiento, máximo 1 al día y nunca entre 21:00 y 09:00.
10. Un local no ve ni edita promociones ni métricas de otro local (403).
11. La medición no guarda teléfono, nombre ni dirección.
12. Flutter con carrusel, Invita y gana y promociones del restaurante, con pruebas.

## 5. Verificación (igual que las fases anteriores)

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + e2e) sin fallos; incluir `tests/integration/marketing.test.mjs` y `tests/e2e/marketing.test.mjs`.
- `pnpm run test:carga` con un caso nuevo: 30 canjes concurrentes de una promo de plataforma con presupuesto para 10 ⇒ exactamente 10 aplicados; y 10 referidos concurrentes del mismo invitado ⇒ un solo premio. Reportar p50 y p95.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs` aprobado con las tablas nuevas.
- `node scripts/comprobar-publicacion.mjs --env .env.example` sin nuevos bloqueos inesperados.
- axe-core 0 infracciones a 360 y 412 px en la portada con carrusel, el carrito con promo, `/cuenta` (Invita y gana) y Admin Marketing. El carrusel se puede detener, se maneja con teclado y no avanza solo con movimiento reducido.
- 0 peticiones externas y 0 errores de consola.
- Capturas 412×915 en `.ayp-local/modos/`: `034-portada-carrusel.png`, `034-carrito-promo.png`, `034-cuenta-invita.png`, `034-local-promociones.png`, `034-admin-marketing.png`; actualizar `galeria.html`.
- `flutter analyze --no-pub` limpio y `flutter test --no-pub` en verde.
- Revisión de código y de seguridad (precios solo en el servidor, permisos por sede, antifraude, subida de imágenes).

## 6. Formato del resultado (`planes/034-resultado.md`)

1. Resumen · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (debe ser "Ninguno").

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
