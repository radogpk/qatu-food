# 017 · Seguimiento del repartidor en vivo

Cuando el pedido sale del local, el comprador pregunta «¿por dónde viene?». Con esta entrega, el aliado comparte la ubicación de su navegador desde `/aliado` mientras el viaje está aceptado o en camino. El comprador ve en su página de seguimiento un croquis con el local, su dirección y el último punto del repartidor, y la distancia que falta. Los puntos se guardan poco tiempo y nunca se muestran fuera del viaje. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — En cada viaje aceptado o en camino, el portal del aliado ofrece «Compartir mi ubicación», que usa la geolocalización del navegador con su permiso y envía un punto cada 10 s como máximo, y «Dejar de compartir ubicación». Al dejar de mostrarse el viaje, deja de enviar.
- FR-02 — El servidor acepta puntos solo de viajes del propio aliado (`VIAJE_DESCONOCIDO`) en estado aceptado o en camino (`VIAJE_NO_EN_CURSO`), con coordenadas válidas (`UBICACION_INVALIDA`) y a menos de 60 km de la sede (`UBICACION_IMPROBABLE`). Guarda como máximo un punto cada 5 s y limita a 120 envíos por minuto.
- FR-03 — El seguimiento del comprador incluye `enVivo` solo si el viaje está en camino y hay un punto de los últimos 10 minutos: repartidor, precisión, hora, sede, destino (si el comprador marcó el punto en `016`) y distancia restante estimada. Al entregar, desaparece.
- FR-04 — El aliado ve en la tarjeta del viaje el punto marcado por el comprador.
- FR-05 — Retención: `pnpm run posiciones:depurar` borra los puntos 24 horas después de cerrar el viaje y cualquier punto de más de 48 horas. `--simular` solo cuenta.

Fuera de alcance: navegación giro a giro, mapas con calles (ver `016`), ubicación en segundo plano en la app nativa del repartidor y aviso push de «llegando» (ver `023`).
