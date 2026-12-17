# Criterios de aceptación 039

## AC-01 · repartidores.test.mjs con requisitos 037 (FR-01)
`tests/e2e/repartidores.test.mjs` pasa completando documentos, aprobación, capacitación y términos por la vía real, sin cambiar sus aserciones, y comprueba que antes de eso no hay oferta.

## AC-02 · test:carga contra Caddy con IP por comprador (FR-02)
`pnpm run test:carga` completo contra Caddy con IP por comprador: 50/50 referencias únicas, 0 errores 5xx, y los demás ensayos con los mismos resultados que en local.

## AC-03 · Resistencia 50/50 con caída de app1 (FR-02)
50/50 pedidos creados con la caída de `app1`, 0 duplicados, `deltaOrders = 50`, desglose por código y reintentos.

## AC-04 · X-Forwarded-For y Caddyfiles seguros (FR-02)
Después de la carga, la configuración normal vuelve a ignorar un `X-Forwarded-For` falsificado; `Caddyfile.produccion` y `Caddyfile.ensayo-https` no tienen `trusted_proxies`; `comprobar-publicacion.mjs` exige `QATU_PROXIES_CONFIABLES_MOTIVO` si `QATU_PROXIES_CONFIABLES > 1`.

## AC-05 · p95 por paso de compra por Caddy <= 1000 ms (FR-02)
p95 por paso de compra a través de Caddy ≤ 1 000 ms, o la causa medida con números de antes y después del ajuste.

## AC-06 · TLS sin atajos y modo --conservar sin datos de prueba (FR-03)
`ensayo-docker.mjs` no desactiva la verificación TLS (`NODE_EXTRA_CA_CERTS` solo en `localhost`, rechazo probado con `NODE_TLS_REJECT_UNAUTHORIZED=0` fuera de `localhost`); `--conservar` no crea datos de prueba.

## AC-07 · Verificación final completa en verde (FR-01, FR-02, FR-03)
`pnpm run typecheck` y `pnpm test` completos en verde, en una sola corrida final después del último cambio.
