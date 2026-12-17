# Product

<!-- impeccable:product-schema 1 -->

> Registro escrito sin entrevista directa: la sesión trabaja a distancia y el fundador no puede responder preguntas en línea. Cada dato sale del repositorio (`ESTADO_DEL_PROYECTO.md`, `sdd/`, `specs/`) o del encargo del 6 de diciembre de 2026. Lo marcado *(inferido)* debe confirmarlo el fundador.

## Platform

adaptive

La web (Next.js) atiende la vitrina, las webs de cada comercio, la compra, el seguimiento, la cuenta del comprador y los paneles de gestión, aliado y administración. La app Flutter (`movil/`) es la versión Android del comprador.

## Users

- **Comprador de Huamanga.** Pide desde el celular, a menudo con datos móviles y pantallas de 360 a 412 px. Elige recojo o delivery, paga en efectivo, Yape o Plin y sigue su pedido.
- **Comercio local** (dueño, encargado, cocina). Usa `/gestion` durante el turno para aceptar pedidos, editar la carta, pausar la sede, ver reseñas, cupones y reportes.
- **Aliado de reparto.** Usa `/aliado` en la calle, con el celular en la mano, para aceptar viajes y compartir su ubicación.
- **Administrador de AYP.** Usa `/admin` para altas de comercios, moderación, auditoría y reportes.

## Product Purpose

Plataforma local de pedidos para Huamanga (Ayacucho): una vitrina común de restaurantes y una web propia por comercio, con recojo, delivery propio o de aliados y liquidación diaria. El éxito del piloto es que un comprador termine su pedido sin ayuda y que el comercio lo atienda sin errores durante el turno.

## Positioning

A diferencia de las grandes apps de delivery, cada comercio conserva su propia web y su diseño, y la vitrina común es de Huamanga: la cobertura, los medios de pago (efectivo, Yape, Plin), las direcciones y el libro de reclamaciones responden a cómo se compra en la ciudad.

## Operating Context

- Piloto exclusivamente local: datos de ensayo ficticios, sin publicación ni proveedores reales.
- Pedidos por QR en el local o por enlace directo a la web del comercio; la vitrina reúne a todos.
- La cocina y el encargado leen el panel de pie, durante el turno, de un vistazo.
- El aliado opera en exteriores, a pleno sol *(inferido)*.

## Capabilities and Constraints

- Funciones cerradas hasta la entrega 020: recojo, delivery, despacho externo, liquidación, carta con variantes, horarios y pausa, avisos, administración, libro de reclamaciones, confirmación Yape/Plin, cuentas, envío por distancia, seguimiento en vivo, reseñas, reportes y cupones.
- Importes en soles con el formato `S/ 40.00`. Castellano peruano.
- Las pruebas e2e localizan por nombre accesible y texto visible: un cambio de texto exige actualizar sus pruebas.
- Las tipografías y librerías deben tener licencia libre y servirse desde el propio proyecto.

## Brand Commitments

- Nombre: **Qatu Food**, definitivo desde el 7 dic 2026 (antes «AYP Huamanga»). Pertenece al ecosistema de software del fundador y sigue la tendencia de nombres de DiDi Food o Uber Eats. Fuente única: `marca.json`. Identificadores: `pe.qatu.food`, `qatu_food`, referencias `QF-`, variables `QATU_*` (alias temporal `AYP_*`).
- Servicios: comida y tiendas para recojo o delivery, y **Envíos** punto a punto con precio por distancia (tarifas provisionales hasta que el fundador fije las definitivas). El envío gratis es una promoción que paga la plataforma: el aliado cobra completo y el comercio no recibe descuento.
- Identidad base vinculante: [guía visual ayacuchana](sdd/diseno/guia-visual-ayacucho.md) y su [paleta](sdd/diseno/paleta-ayacucho.png): marfil `#FAF5EC`, tinta `#302420`, arcilla `#9C3729` (acción), ocre `#EAB24D`, hoja `#27674F` (listo), pardo `#695951`. Barlow para titulares.
- Motivo de retablo (dos hojas abiertas y una flor) reservado para la portada y presentaciones.
- Referencias visuales del fundador en `sdd/diseno/referencias/` (01 a 06). De Uber Eats, PedidosYa y Rappi se toman solo patrones de uso (tarjetas con foto, tiempo y costo visibles, chips de categoría, búsqueda destacada, barra fija del carrito, pasos de seguimiento), nunca su marca.
- El fundador rechazó la interfaz anterior por genérica (6 dic 2026): la nueva debe sentirse propia de Ayacucho y al nivel de las grandes apps.
- Cada web de comercio conserva su propio diseño (`polleria-v1`, `pizzeria-v1`).

## Evidence on Hand

- Fotos de ensayo: `public/imagenes/pollo.jpg`, `pizza.jpg`, `pizza-especial.jpg`, `papas.jpg`. Son pocas y de baja resolución; no hay fotos reales de comercios de Huamanga.
- Dos comercios ficticios en `db/seed/comercios-demo.json`. No inventar calificaciones, tiempos de entrega ni cifras que el sistema no calcule.

## Product Principles

1. El comprador siempre sabe dónde recoge o a dónde llega, cuánto paga y qué botón confirma.
2. La comida del comercio es la protagonista; la plataforma enmarca, no compite.
3. Lo local es una ventaja visible: medios de pago, direcciones y textos de Huamanga.
4. En los paneles, la lectura rápida durante el turno manda sobre la decoración.

## Accessibility & Inclusion

WCAG 2.2 AA: contraste 4,5:1 en texto y 3:1 en iconos y bordes de control, controles táctiles de 48 px, texto al 200 % sin desbordes a 360 px y nombres accesibles en todos los controles (escenario AC-13).
