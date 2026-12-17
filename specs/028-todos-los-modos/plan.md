# Plan técnico de 028

- Turno: `db/migrations/030-turno-aliado.sql` (`on_shift`, `shift_changed_at`, `delivery_shift_events`); `src/despacho/cotizacion.ts` (`opcionesSede` exige `on_shift`); `src/envios/envios.ts` (`enTurno` en condiciones, asignación solo en turno); `src/despacho/operador.ts` (`turnoOperador`, `cambiarTurno`, viajes con `gananciaCentimos`, `solicitadoEn`, `recojoPunto`); ruta `GET/POST /api/v1/operador/turno`; aviso en `src/envios/formulario.tsx`.
- Repartidor: `src/app/aliado/portal.tsx` (interruptor, cifras, viaje entrante, cuenta regresiva, pasos, navegación inferior), `src/app/aliado/croquis-ruta.tsx` (SVG propio).
- Socios: `src/app/gestion/panel.tsx` (pausa rápida con `PATCH atencion`, cifras, carriles, tablero por columnas, tiempo y modalidad), `src/app/gestion/iconos.tsx` (íconos de línea propios), `panel.module.css` (barra de app, cifras, tablero, navegación inferior, estilos del repartidor y del resumen).
- Administración: `src/reportes/resumen-admin.ts` (`resumenAdmin`), ruta `GET /api/v1/admin/resumen`, `src/app/admin/resumen.tsx`, vista por defecto «Resumen» en `panel-admin.tsx`.
- PWA: `public/socios.webmanifest`, `public/repartidor.webmanifest`, `scripts/generar-iconos-modos.mjs` (`public/marca/qatu-socios-*.png`, `qatu-repartidor-*.png`), metadatos en `src/app/gestion/page.tsx` y `src/app/aliado/page.tsx`.
- Demostración: `src/app/demo/page.tsx` (404 sin `QATU_DEMO=1`), `demostracion.tsx`, `demo.module.css`; motivo del bloqueo actualizado en `scripts/comprobar-publicacion.mjs`.
- VS Code: `.vscode/launch.json` (modos web en Edge con perfiles en `.ayp-local/perfiles/`, compuesto «todos los modos a la vez», app Flutter).
- Capturas: `.ayp-local/modos/capturar-modos.mjs` (limpieza de pedidos de ensayo, recorrido y registro), `capturar-app.mjs` (Flutter), `galeria.mjs`.
- Pruebas: `tests/integration/modos.test.mjs`, `tests/e2e/modos.test.mjs` (con axe en las pantallas con sesión), ajustes en `administracion` y `mensualidad` por la vista inicial «Resumen».

[Especificación](spec.md) · [Escenarios](aceptacion.md)
