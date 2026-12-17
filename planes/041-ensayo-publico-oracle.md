# Fase 041 · Ensayo público en Oracle Cloud Always Free con el dominio de Luis

Plan escrito por Claude el 17 dic 2026. Lo implementa Antigravity, con pasos de Luis marcados como **[LUIS]**, y deja el resultado en `planes/041-resultado.md` (formato del §7).

## 0. Reglas y autorizaciones de esta fase

Esta es la **primera fase que sale del equipo**. Al pegar el prompt, Luis autoriza exactamente esto y nada más:
- Conectarse por SSH a **la VM de Oracle que Luis cree** (IP y llave que él indique) e instalar ahí Ubuntu actualizado, Docker Engine y el plugin de Compose desde el repositorio oficial de Docker, y las imágenes ya usadas (`node:24-slim`, `postgres:17`, `caddy:2-alpine`) en `linux/arm64`.
- Copiar el código del proyecto a la VM (con `rsync` o `scp` sobre SSH, **sin** `node_modules`, `.ayp-local`, `.env*`, `movil/build` ni claves).
- Publicar el sitio en **un subdominio** del dominio de Luis (por defecto `ensayo.<dominio>`), en modo `QATU_ENSAYO_PUBLICO=1`, con comercios inventados. Caddy obtiene el certificado de Let's Encrypt automáticamente.
- Copiar los respaldos cifrados de la VM a la PC de Luis (`F:\PROYECTOS\AYP\.ayp-local\respaldos-oracle\`).

**No autorizado:** commits o push a repositorios, crear o modificar cuentas (Oracle, DNS, correo), pagar o pasar la cuenta de Oracle a "Pay As You Go", conectar proveedores reales (SMS, pagos, PSE, push), publicar el APK en tiendas, usar el dominio raíz y cambiar cualquier registro DNS. Esas acciones son de Luis.

Secretos: se generan **en la VM** (`openssl rand`), se guardan solo en `/opt/qatu/.env.produccion` (permisos 600) y en el gestor de contraseñas de Luis. Nunca en el repositorio, en `planes/`, en el informe ni en la salida de la consola que se pegue. Los datos legales de Luis (nombre, RUC, domicilio, correo) solo van en ese `.env`.

Método SDD: expediente `specs/041-ensayo-publico-oracle/`, acta, `ESTADO_DEL_PROYECTO.md`, `actualizar-estado.ps1 -GuardarCorte` y `verificar.ps1`. Si algo cambia en el código, `pnpm test` completo en verde en local antes de desplegar ese cambio.

## 1. Contexto

La 040 se revisó y **está cerrada** (237/237): parada normal y despliegue sin cortes 50/50, rollback, PostgreSQL con TLS sin puerto expuesto, modos del piloto mínimo, ensayo público con código de invitación, cierre del ensayo que borra todos los datos personales, imagen ARM64 con 560 MiB en uso y APK firmado. Mover el disco de Docker a `D:` liberó 20 GB en `C:`.

Dos notas de la revisión que esta fase respeta:
- `desplegar.mjs` migra la base **antes** de rotar las instancias y el rollback no revierte migraciones. Regla desde ahora: **toda migración debe ser compatible con la versión anterior** (solo agregar columnas con valor por defecto, tablas o índices `CONCURRENTLY`; nunca renombrar ni borrar en el mismo despliegue). Añadir esta regla a `AGENTS.md` y una comprobación en `desplegar.mjs` que avise si una migración nueva contiene `DROP`, `RENAME` o `ALTER ... TYPE`.
- El p95 de compra por Caddy quedó en 914 ms en la PC. En la VM de 2 OCPU ARM se mide de nuevo y se reporta, pero **no** se corre la carga de 50 compradores contra el sitio público (ver §4).

## 2. Pasos de Luis (antes de pegar el prompt) [LUIS]

1. Crear la cuenta de Oracle Cloud con **región de origen Santiago** (si pide tarjeta, es solo verificación).
2. Crear la VM: `VM.Standard.A1.Flex`, **2 OCPU y 12 GB**, Ubuntu 24.04 (aarch64), disco de arranque de 100 GB, IP pública. Descargar la llave SSH privada a `F:\PROYECTOS\AYP\.ayp-local\oracle\` (esa carpeta no se copia a ningún lado).
3. En la lista de seguridad de la VCN: entrada TCP 22 **solo desde su IP**, y 80 y 443 desde cualquier lugar.
4. En el panel de su dominio: crear el registro `A` de `ensayo.<dominio>` apuntando a la IP pública de la VM.
5. Pasarle a Antigravity: la IP, la ruta de la llave, el subdominio, y los datos legales (nombre completo como razón social, RUC, domicilio fiscal, correo de atención). El correo puede ser un reenvío gratuito desde el dominio.

Si Oracle responde "out of host capacity", probar otro dominio de disponibilidad o más tarde. Si después de un día no hay capacidad, avisar a Claude para pasar al plan B (túnel de Cloudflare, `despliegue-tunel.md`).

## 3. Despliegue (Antigravity)

1. **Endurecer la VM:** actualizaciones (`apt upgrade`, `unattended-upgrades`), SSH solo con llave (sin contraseña ni `root`), `fail2ban`, zona horaria `America/Lima`, swap de 2 GB, `iptables` con 22, 80 y 443 (persistente con `netfilter-persistent`).
2. **Docker** desde el repositorio oficial, usuario sin sudo para correr los contenedores. Registro de Docker con rotación (`max-size`).
3. **Código y configuración** en `/opt/qatu`. `.env.produccion` a partir de `.env.produccion.plantilla` con: `NODE_ENV=production`, `QATU_URL_PUBLICA=https://ensayo.<dominio>`, `QATU_ENSAYO_PUBLICO=1`, `QATU_CODIGO_INVITACION` nuevo, modos del piloto mínimo (`ninguno`, `manual`, `ninguno`, `apagado`), `QATU_PROXIES_CONFIABLES=1`, pool de 20, secretos nuevos, datos legales de Luis.
4. `Caddyfile.produccion` con el subdominio y HTTPS automático. Sin `trusted_proxies`.
5. **Comprobador:** `comprobar-publicacion.mjs --env .env.produccion --consultar-base` debe dar **lista** salvo los bloqueos que el modo ensayo justifica. Listar cada bloqueo restante y por qué se acepta. No se publica si queda alguno que no sea de esos.
6. `desplegar.mjs` en la VM (construye `arm64` nativo), `preparar-produccion.mjs`, `crear-admin.mjs` **interactivo**: el primer código 2FA lo escanea Luis con su teléfono, y los códigos de recuperación se le muestran solo a él (Antigravity no los guarda ni los copia). Si Luis no está presente en ese momento, se deja ese paso para él con el comando exacto y se continúa con el resto.
7. `sembrar-ensayo-publico.mjs` (8 comercios y 3 repartidores inventados).
8. `ensayo-docker.mjs --conservar` contra `https://ensayo.<dominio>` (salud, humo de lectura, cabeceras, cookies, puertos, TLS con la CA real, sin datos nuevos).
9. **Respaldo:** `respaldo-programado.mjs` diario a las 03:00 hora de Lima con `cron` o un temporizador de `systemd`, cifrado con `age` o `openssl` usando una clave que **no** queda en la VM (la pública en la VM, la privada en la PC de Luis). Copia diaria a la PC de Luis con `scripts/traer-respaldos-oracle.ps1` (tarea programada de Windows). Ensayar una restauración desde la copia de la PC en local.
10. **Contra la reclamación por inactividad:** dejar documentado en `despliegue-oracle.md` que la forma segura es pasar la cuenta a "Pay As You Go" (decisión de Luis; no cobra los recursos Always Free). No generar carga artificial para engañar la medición.
11. **Monitoreo gratis:** `scripts/vigilar-oracle.mjs` en la PC de Luis (tarea programada cada 15 min) que consulta `/api/v1/salud/lista` y el vencimiento del certificado, y muestra un aviso de Windows si falla. Sin servicios externos.

## 4. Pruebas en el sitio público

- Prueba de humo de lectura (§3.8) en verde.
- Flujo completo **a mano, con el navegador y con el APK** (`firmar-apk.ps1` con `QATU_API=https://ensayo.<dominio>` y un keystore de ensayo; el definitivo lo genera Luis más adelante): compra con código de invitación en dos comercios, oferta y entrega con un repartidor de prueba en el APK, soporte y cancelación. Capturas `041-*.png` a 412×915.
- Medición de tiempos con **10 compras** desde la PC (no 50: es un sitio público en una VM gratis): p50 y p95 por paso, comparados con la PC.
- Desde la PC: `curl` a `http://ensayo.<dominio>` redirige a HTTPS; el puerto 5432 y el 3000 no responden; SSH con contraseña rechazado; un `X-Forwarded-For` falsificado no cambia el límite.
- Revisión de `https://ensayo.<dominio>` con el escáner de SSL de Qualys o `testssl.sh` local (sin enviar datos personales): calificación A o mejor.
- Uso de memoria y CPU en reposo y durante las 10 compras (`docker stats`, `free -m`).
- Al terminar, **cerrar los pedidos de prueba de Antigravity** con `cerrar-ensayo-publico.mjs` (respaldo antes) para dejar el sitio limpio para los testers de Luis.

## 5. Criterios de aceptación

1. `https://ensayo.<dominio>` responde con certificado válido, la franja de ensayo en todas las páginas y la compra bloqueada sin código.
2. El comprobador no tiene bloqueos fuera de los justificados por el modo ensayo.
3. El Admin entra con 2FA que solo Luis tiene.
4. Compra, oferta, entrega, soporte y cancelación funcionan en el sitio público, en web y en el APK.
5. Solo 80 y 443 abiertos al mundo y 22 solo desde la IP de Luis; SSH solo con llave.
6. Respaldo diario cifrado, copiado a la PC y restaurado en local con conteos idénticos.
7. Monitoreo desde la PC funcionando.
8. Ningún secreto ni dato legal de Luis en el repositorio, `planes/` o el informe (búsqueda con `git grep`-equivalente sobre el proyecto por RUC, correo y fragmentos de los secretos: 0 coincidencias).
9. Regla de migraciones compatibles en `AGENTS.md` y aviso en `desplegar.mjs`.
10. `despliegue-oracle.md` actualizado con los comandos que funcionaron y los tiempos.

## 6. Qué entrega a Luis

Un mensaje breve en el resultado con: la URL, el código de invitación (que él puede cambiar en Admin), cómo instalar el APK en los teléfonos de prueba, cómo cerrar el ensayo y cómo apagar todo si hiciera falta (`docker compose down` en la VM, sin `-v`).

## 7. Formato del resultado (`planes/041-resultado.md`)

1. Resumen (empieza por "Fase cerrada" o "Fase NO cerrada") · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (en la PC y en la VM) · 9. Entrega a Luis (§6). Sin secretos, sin RUC ni correo de Luis, sin la IP de la VM completa (enmascarada).

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
