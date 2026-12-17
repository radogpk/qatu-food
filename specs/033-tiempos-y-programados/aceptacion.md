# Aceptación de 033

## AC-01 · Seguridad de saldo Qatu con sesión verificada
FR-01. Invitado o sesión ajena recibe `403 SALDO_REQUIERE_SESION` sin tocar el saldo de otro número; la sesión dueña sí consulta y usa su saldo.

## AC-02 · Límites IP, bloqueo de QATU_PRUEBAS_URL y filtro de teléfonos en chat
FR-01. Rutas de seguimiento devuelven `429` al exceder el límite; `comprobar-publicacion.mjs` bloquea `QATU_PRUEBAS_URL`; el chat bloquea teléfonos espaciados/en palabras y permite montos `S/` y horas `HH:MM`.

## AC-03 · Rango ETA y modo ocupado
FR-02. El ETA se muestra como rango de 10 min redondeado a 5 y sube al activar el modo ocupado (+20 min) en vitrina y carrito.

## AC-04 · Saturación automática al 100% y 150%
FR-03. Al alcanzar el 100% de capacidad se suman +10 min y al 150% se pausa 15 min; ambos se levantan solos al bajar la carga o vencer el plazo.

## AC-05 · Pausa automática por 2 pedidos vencidos seguidos
FR-03. Dos pedidos vencidos seguidos pausan la sede 30 min (`pause_kind='sin_respuesta'`) y alertan en Admin.

## AC-06 · Liberación única de pedidos programados
FR-04. Un pedido programado permanece en `programado` hasta su `release_at` y dos barridos concurrentes lo liberan exactamente una vez.

## AC-07 · Capacidad por franja y fechas especiales
FR-04. Una franja con 4 programados rechaza el 5.º (`409 FRANJA_LLENA`); una fecha especial cerrada no ofrece franjas.

## AC-08 · Cancelación gratuita de pedidos programados
FR-04. Cancelar un programado antes de su liberación es gratuito; después de aceptar aplica la política de la 032.

## AC-09 · Efectivo nocturno en franja programada
FR-04. El efectivo nocturno (22:00–05:00) se valida con la hora de la franja programada, no con la hora de compra.

## AC-10 · Retraso +20 min habilita compensación
FR-03. Superar el extremo alto del rango en 20 min habilita el reporte de demora excesiva de la 032; a los +15 min genera alerta.

## AC-11 · Métricas de 7 días en local y Admin
FR-05. El panel del local y `/admin` muestran tiempo real vs. declarado, % de aceptación, vencidos y minutos en pausa de los últimos 7 días.

## AC-12 · Flutter con programado y modo restaurante
FR-05. La app Flutter incluye selector de pedido programado, rango ETA/Alta demanda y modo restaurante con ocupado, pausa y +min al aceptar.
