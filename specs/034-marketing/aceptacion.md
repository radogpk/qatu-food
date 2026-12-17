# Aceptación de 034

## AC-01 · Correcciones A1-A3 de la fase 033
FR-01. El servidor rechaza 13:07 con `400 FRANJA_INVALIDA`, respeta `cierre - 15 min`, usa `calcularRuta` A* de `src/mapa/rutas.ts` y recalcula el ETA al liberar con aviso al comprador si se desplaza más de 15 min.

## AC-02 · Banner programado por fechas, vertical y zona
FR-02. Un banner en `marketing_banners` aparece y desaparece solo en `[starts_at, ends_at]` usando `ahoraLima()` y respeta `vertical` o `zona`.

## AC-03 · Promo 2x1 del local calculada en el servidor
FR-03. El servidor calcula la promoción 2x1 del local aunque el cliente envíe otro precio y la descuenta en la liquidación del local.

## AC-04 · Promo cofinanciada 50/50
FR-03. La liquidación del comercio y la caja de la plataforma muestran por separado la parte pagada por el local y por la plataforma.

## AC-05 · Corte automático al 100 % del presupuesto mensual
FR-03. Al llegar al 100 % del presupuesto mensual se ocultan las promos de la plataforma y el envío gratis de la plataforma; las del local siguen.

## AC-06 · Referido válido, antifraude y reverso por devolución
FR-04. El invitado recibe S/ 5 en su primer pedido (mín. S/ 20) y quien invita recibe S/ 5 de saldo promocional al entregarse; mismo celular, dirección, dispositivo o pedidos previos no reciben premio; una devolución revierte el premio.

## AC-07 · Saldo promocional vence a 60 días y se gasta primero
FR-04. El saldo promocional vence a los 60 días y se descuenta antes que el saldo de soporte (sin vencimiento).

## AC-08 · Tarjeta de sellos por local
FR-04. Al completar los sellos requeridos, el siguiente pedido recibe el descuento configurado y la tarjeta se reinicia a 0.

## AC-09 · Consentimiento Ley 29733 y horario de novedades
FR-05. Sin consentimiento no llega ningún aviso promocional; con consentimiento llega máximo 1 al día y nunca entre 21:00 y 09:00.

## AC-10 · Aislamiento de permisos por sede
FR-05. Un local recibe `403` si intenta ver o editar promociones o métricas de otro local.

## AC-11 · Medición agregada sin datos personales
FR-05. `marketing_metrics_daily` no guarda teléfono, nombre ni dirección del comprador.

## AC-12 · Soporte en Flutter con pruebas
FR-05. `movil/` incluye carrusel, Invita y gana y promociones del restaurante con `flutter analyze` limpio y `flutter test` en verde.
