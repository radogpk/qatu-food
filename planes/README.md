# Planes por fase · Qatu Food

Flujo de trabajo acordado con Luis el 14 dic 2026:

1. Claude escribe el plan de cada fase en `planes/NNN-<tema>.md`.
2. Antigravity lee el plan, lo implementa en este repositorio local y escribe el resultado en `planes/NNN-resultado.md`, con el formato indicado al final de cada plan.
3. Luis avisa a Claude, que analiza el resultado (y el código si hace falta) y escribe la fase siguiente, o una fase de corrección si algo quedó mal.

Reglas fijas para todas las fases (vienen de `AGENTS.md`):

- Todo local, con datos ficticios. Sin commits, sin push, sin publicar y sin contratar ni conectar servicios externos, salvo que el plan lo autorice de forma expresa.
- Cada fase sigue el método SDD del proyecto: `specs/NNN-.../` con `spec.md`, `plan.md`, `tasks.md` y `aceptacion.md`; acta en `sdd/evaluacion/`; `ESTADO_DEL_PROYECTO.md` y cuadro de progreso actualizados.
- Una tarea se marca solo si cumple su criterio. Nunca se debilitan ni se saltan pruebas para que pasen.
- Revisión de código y seguridad antes de cerrar.

## Hoja de ruta hasta el piloto

| Fase | Tema | Estado |
| --- | --- | --- |
| 001–030 | Base, compra, reparto, liquidación, administración, legal, rediseño, todos los modos, repartidores y reglas de reparto | Cerradas (172/172 pruebas) |
| 031 | Mapa real de Huamanga, rutas por calle y tiempos estimados | Cerrada (179/179; 5 correcciones pasan a la 032) |
| 032 | Correcciones de la 031 · Soporte e incidencias: chat, cancelaciones y compensaciones con política | Cerrada (186/186; 4 correcciones pasan a la 033, una grave: saldo) |
| 033 | Correcciones de la 032 · Tiempos de preparación, pedidos programados y saturación del local | Cerrada (191/191; 3 correcciones pasan a la 034) |
| 034 | Correcciones de la 033 · Marketing administrable: banners, promociones, referidos y fidelización | Cerrada (199/199; 5 correcciones pasan a la 035, 3 de dinero) |
| 035 | Correcciones de la 034 · Endurecimiento para producción: límites compartidos, colas, observabilidad, Docker de ensayo | Cerrada (207/207; 3 correcciones pasan a la 036) |
| 036 | Correcciones de la 035 · Actualización de Next.js · Preparación del piloto en local | Cerrada (218/218; 11 correcciones pasan a la 037, 3 de seguridad: 2FA, códigos de recuperación y repartidores aprobados por defecto) |
| 037 | Correcciones de la 036 · Ensayo completo de despliegue con Docker y Caddy en el equipo de Luis | Hecha a medias (suite 165/169 sin corrida final; humo y carga por Caddy incompletos) → se cierra en la 038 |
| 038 | Cierre de la 037 · Suite completa en verde · `crear-admin` seguro · Ensayo de despliegue reproducible en un solo script | Cerrada en la 039 |
| 039 | Cierre de la 038 · Prueba 029 con requisitos de la 037 · Carga y resistencia con clientes distintos · TLS sin atajos en el ensayo | Cerrada (229/229; carga por Caddy 50/50 p95 588 ms; interbloqueo de saturación corregido; 4 puntos pasan a la 040) |
| 040 | Correcciones de la 039 · Apagado y despliegue sin cortes · Piloto mínimo · Preparación del ensayo público gratis (Oracle, ARM64, modo ensayo) | Cerrada (237/237; ensayo Docker 50/50 en parada normal y despliegue; ARM64 560 MiB; APK firmado) |
| 041 | Ensayo público en `ensayo.<dominio>` de Luis, Oracle Cloud Always Free Santiago, comercios inventados (Luis crea cuenta, VM y DNS) | Plan listo |
| 042 | Piloto real con comercios de Huamanga (requiere decidir hosting definitivo y datos de apertura) | Pendiente |
| 043 | Piloto en la calle: teléfonos reales, comercios amigos, apertura por zona | Pendiente |
