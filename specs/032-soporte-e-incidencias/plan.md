# Plan técnico · 032 Soporte, incidencias, devoluciones, saldo Qatu y chat operativo

1. **Parte A (A1–A5):** `src/lib/limite.ts` en endpoints de mapa, `BuscadorDireccionFlutter` en `movil/lib/mapa_real.dart`, capturas A3 en `tests/e2e/mapa-rutas.test.mjs`, `src/lib/reloj.ts` (`ahoraLima()`) en `efectivo.ts`/`repartidores.ts`/pruebas, y control de `datos/mapa/` en `ensayar-respaldo.mjs` y `comprobar-publicacion.mjs`.
2. **Esquema (`db/migrations/035-soporte-incidencias.sql`):** `support_rules`, `support_cases`, `support_evidence`, `wallet_movements`, `order_chat_messages`, y columnas en `carts` y `orders`.
3. **Motor servidor (`src/soporte/`):** `saldo.ts`, `cancelaciones.ts`, `chat.ts`, `soporte.ts`, integrados en `compras.ts`, `turno.ts`, `ciclo.ts` y `liquidaciones/`.
4. **APIs y UI Web/Móvil:** endpoints bajo `/api/v1/seguimiento/[token]/{cancelar,soporte,chat}`, `/api/v1/envios/seguimiento/[token]/{soporte,chat}`, `/api/v1/cuenta/saldo`, `/api/v1/gestion/{soporte,pedidos/[ref]/chat}`, `/api/v1/operador/{soporte,viajes|envios/[ref]/chat}`, `/api/v1/admin/soporte*`; componentes `AyudaPedido.tsx`, `ChatPedido.tsx`, `src/app/admin/soporte.tsx`, `/demo` y `movil/`.
5. **Verificación:** `typecheck`, `pnpm test`, `test:carga`, `ensayar-respaldo.mjs`, `comprobar-publicacion.mjs`, `flutter analyze/test`, `axe-core`, capturas 412×915 y SDD.
