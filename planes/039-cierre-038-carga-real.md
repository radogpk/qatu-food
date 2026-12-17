# Fase 039 · Cierre de la 038 · Carga y resistencia con clientes distintos · TLS sin atajos (todo en local)

Plan escrito por Claude el 16 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/039-resultado.md` (formato del §6). Es una fase corta de cierre.

## 0. Reglas fijas y autorizaciones de esta fase

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos.
- Sin descargas nuevas. Si `docker compose build` reinstala las dependencias del `pnpm-lock.yaml` dentro de la imagen, está permitido y se anota en el §8.
- Método SDD: expediente `specs/039-cierre-038-carga-real/`, acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`. Cerrar también la `T004` de la 038 en su expediente, con referencia a esta fase.
- Nunca debilitar, saltar ni borrar pruebas. La única prueba antigua que cambia es `tests/e2e/repartidores.test.mjs` (029), y solo como dice A1.
- **La fase solo se cierra con `pnpm test` completo en verde, corrido una vez después del último cambio de código.** Si no, el resumen empieza con "Fase NO cerrada".

## 1. Contexto

La 038 se revisó. Hizo bien lo principal: las pruebas `036 AC-06/07` y `034 A1`, `crear-admin.mjs` seguro, el 409 `2FA_YA_ACTIVO`, la bandera `--base-remota`, el aviso moderado identificado (`semver` vía `sharp`, sin exposición en ejecución) y las pruebas de Flutter (31/31). La prueba de humo ahora cubre el flujo completo y **encontró 3 fallos reales en el alta de comercios** (`design`, `description` y plan inválidos) que ninguna prueba local había visto. Para eso sirve el ensayo. Detenerse ante `repartidores.test.mjs` en lugar de cambiarla sin permiso fue lo correcto.

Quedan 3 cosas:

| # | Problema | Decisión |
| --- | --- | --- |
| 1 | `tests/e2e/repartidores.test.mjs` (029) da de alta a `rocio.e2e` sin documentos, capacitación ni términos, y desde la 037 eso impide recibir ofertas | **Ajuste legítimo.** Es el mismo cambio de especificación que ya se aplicó a la configuración de las pruebas 029 y 030 de integración en la 037. Se autoriza como dice A1 |
| 2 | **La carga y la resistencia a través de Caddy no midieron nada útil.** Todas las peticiones salen del equipo con la misma IP, así que el límite por IP (correcto en producción) rechazó 41 de 50 compras en la carga y 47 de 50 en la resistencia. "0 perdidos ni duplicados" se comprobó sobre **3 pedidos**. El p95 de 10 s no se explicó con mediciones. Además, el script no usó `ensayar-carga.mjs`, como pedía el plan, sino una versión propia | A2 |
| 3 | `scripts/ensayo-docker.mjs` pone `NODE_TLS_REJECT_UNAUTHORIZED=0` en todo el proceso. La guía del VPS dice que se use el mismo script con `--conservar` en producción, así que allí **se desactivaría la verificación de certificados** | A3 |

Cuando esta fase cierre, la parte local del proyecto queda terminada. La 040 es la publicación real y depende de `sdd/operacion/decisiones-pendientes.md`.

## 2. Correcciones

### A1 · `repartidores.test.mjs` (029) con los requisitos de la 037

- Antes de esperar la oferta, la prueba deja a `rocio.e2e` en condiciones de recibir ofertas **por la vía real**: sube el juego completo de documentos desde su portal (imágenes generadas en la prueba), el Admin de la prueba (con 2FA, como en `piloto-037`) aprueba los documentos y marca la capacitación, y `rocio.e2e` acepta `terminos-repartidores` en su portal.
- Si eso alarga demasiado la prueba, se permite hacer la aprobación de Admin por la API (con la sesión y el 2FA reales), pero la subida de documentos y la aceptación de términos van por la interfaz.
- No cambia ninguna aserción existente (oferta, temporizador, contacto oculto, "Sin repartidor", etc.). Se añade una: **antes** de completar los requisitos, con `rocio.e2e` disponible, un pedido no le genera oferta y el portal le muestra qué le falta.
- Revisar las demás pruebas E2E e integración que crean repartidores y confirmar que ninguna otra depende del estado por defecto anterior.

### A2 · Carga y resistencia con clientes distintos

**Decisión:** el límite por IP se queda como está. Lo que cambia es el ensayo, para que simule compradores con IPs distintas de forma honesta, como haría un generador de carga detrás de un proxy de confianza.

- `Caddyfile.carga` (solo ensayo): igual que `Caddyfile.ensayo-https` más `servers { trusted_proxies static private_ranges }`, para que Caddy acepte el `X-Forwarded-For` que envía el generador desde la red de Docker.
- `docker-compose.carga.yml` (superpuesto al de ensayo): monta `Caddyfile.carga` y pone `QATU_PROXIES_CONFIABLES=2` en `app1` y `app2`, porque ahora hay dos saltos de confianza (generador y Caddy).
- `scripts/ensayar-carga.mjs` acepta `--base-url <url>` y `--ip-por-comprador`, que envía un `X-Forwarded-For` distinto por comprador (rango de pruebas `198.18.0.0/15`). Se usa este script, no una versión aparte. Todo `pnpm run test:carga` corre contra Caddy en modo carga: 50 compradores, presupuesto, referidos, franjas, saldo y 2 instancias.
- **Resistencia:** 50 compras completas simultáneas, cada una con IP propia, y se detiene `app1` en medio. El cliente de la prueba reintenta **una vez** con el mismo `intento` si recibe 502, 503 o un corte de conexión. Se espera **50 de 50** pedidos creados, 0 duplicados y `deltaOrders = 50`. Así se prueba la conmutación y la idempotencia juntas. El informe desglosa las respuestas por código de estado y cuántas necesitaron reintento.
- Al terminar la carga, `ensayo-docker.mjs` vuelve a la configuración normal (sin `Caddyfile.carga`) y repite la comprobación de la prueba de humo: un `X-Forwarded-For` falsificado **no** cambia la IP del límite.
- Una prueba (en `tests/integration/publicacion.test.mjs` o similar) comprueba que `Caddyfile.produccion` y `Caddyfile.ensayo-https` no contienen `trusted_proxies`, y que `comprobar-publicacion.mjs` bloquea `QATU_PROXIES_CONFIABLES` mayor que 1 en producción salvo que se declare `QATU_PROXIES_CONFIABLES_MOTIVO`.
- **Tiempos:** objetivo de p95 por paso de compra a través de Caddy ≤ 1 000 ms. Si no se llega, medir dónde se va el tiempo, sin suponer: duración en el registro de acceso de Caddy, en el registro JSON de la app (`X-Request-Id`), espera del pool de PostgreSQL (tamaño del pool por instancia frente a `max_connections`) y CPU y memoria de WSL 2 (`docker stats`). Proponer el ajuste (pool, `.wslconfig`, recursos del contenedor) y repetir. Reportar los números de antes y después.

### A3 · TLS sin atajos en `ensayo-docker.mjs`

- Quitar `NODE_TLS_REJECT_UNAUTHORIZED=0`. Para el certificado `tls internal` de Caddy, copiar la raíz local desde el contenedor (`/data/caddy/pki/authorities/local/root.crt`) y volver a lanzar el proceso de pruebas con `NODE_EXTRA_CA_CERTS` apuntando a ese archivo.
- Eso solo se hace si la URL base termina en `localhost`. Contra cualquier otro dominio, el script usa la verificación normal y se niega a arrancar si encuentra `NODE_TLS_REJECT_UNAUTHORIZED=0` en el entorno.
- `--conservar` (modo VPS) no ejecuta la carga, la resistencia ni los cambios de configuración: solo la comprobación de salud, la prueba de humo de lectura (cabeceras, cookies, `/prueba-error`, métricas, puertos) y el respaldo. **Nunca crea pedidos, comercios ni repartidores de prueba en producción.** Actualizar `despliegue-vps.md` con eso.
- Prueba: el script se niega con `NODE_TLS_REJECT_UNAUTHORIZED=0` y una URL que no sea `localhost`.

## 3. Criterios de aceptación

1. `repartidores.test.mjs` pasa completando documentos, aprobación, capacitación y términos por la vía real, sin cambiar sus aserciones, y comprueba que antes de eso no hay oferta.
2. `pnpm run test:carga` completo contra Caddy con IP por comprador: 50/50 referencias únicas, 0 errores 5xx, y los demás ensayos con los mismos resultados que en local.
3. Resistencia: 50/50 pedidos creados con la caída de `app1`, 0 duplicados, `deltaOrders = 50`, desglose por código y reintentos.
4. Después de la carga, la configuración normal vuelve a ignorar un `X-Forwarded-For` falsificado; los Caddyfile de ensayo y producción no tienen `trusted_proxies`.
5. p95 por paso de compra a través de Caddy ≤ 1 000 ms, o la causa medida con números de antes y después del ajuste.
6. `ensayo-docker.mjs` no desactiva la verificación TLS; `--conservar` no crea datos de prueba.
7. `pnpm run typecheck` y `pnpm test` completos en verde, en una sola corrida final después del último cambio.

## 4. Verificación

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + E2E), una corrida final con hora.
- `pnpm run test:carga` local y contra Caddy (modo carga), comparados con la 038.
- `node scripts/ensayo-docker.mjs` completo con su informe JSON y `docker compose down -v` al final.
- Respaldos locales aprobados.
- `node scripts/comprobar-publicacion.mjs --env .env.example` y `--env .env.ensayo-produccion`.
- `flutter analyze --no-pub` y `flutter test --no-pub` (sin cambios esperados; si se tocan, en verde).
- Revisión de código y de seguridad (`Caddyfile.carga` solo en ensayo, TLS del script, modo `--conservar`).

## 5. Fuera de alcance

Contratar el VPS o el dominio, conectar proveedores, firmar el APK y publicar. Eso es la 040.

## 6. Formato del resultado (`planes/039-resultado.md`)

1. Resumen (empieza por "Fase cerrada" o "Fase NO cerrada") · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos y hora de la corrida final de `pnpm test`) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados.

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
