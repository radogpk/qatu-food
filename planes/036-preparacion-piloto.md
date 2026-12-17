# Fase 036 · Correcciones de la 035 · Actualización de seguridad de Next.js · Preparación del piloto (todo en local)

Plan escrito por Claude el 15 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/036-resultado.md` (formato del §6).

## 0. Reglas fijas y autorizaciones de esta fase

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos (SMS, correo, push real, pasarelas, analítica, OSE/PSE, servidores en la nube).
- **Descarga autorizada por Luis al pegar el prompt de esta fase:** actualizar `next` y los paquetes que deben ir a la par (`eslint-config-next`, `@next/*` si existen, y `react` / `react-dom` solo si la versión nueva de Next lo exige) desde el registro de npm con `pnpm`. Ninguna otra dependencia nueva ni actualización fuera de esa lista.
- **Descarga autorizada para el APK de prueba (B7):** solo los artefactos de Gradle y Android que pida `flutter build apk --debug` si el SDK de Android ya está en el equipo. No instalar Android Studio ni SDK nuevos.
- Cada descarga se anota con nombre, versión y tamaño en el §8 del resultado.
- Método SDD: expediente `specs/036-preparacion-piloto/`, acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas. Datos de ensayo ficticios. La demo no llega a producción.

## 1. Contexto

La 035 se revisó en código. Está bien: lotes FIFO del saldo, reverso por lote, liberación del presupuesto, límites en PostgreSQL, cola con `SKIP LOCKED`, líder del barrido, registros enmascarados y `SIGTERM`. Quedan un fallo de disponibilidad importante (A1), la actualización de Next.js con avisos críticos (A2) y una captura faltante (A3).

La publicación real **no** entra en esta fase: necesita decisiones y autorizaciones de Luis (hosting, dominio, proveedores, datos legales). La 036 deja todo listo en local para que la 037 solo sea desplegar y conectar.

## 2. Parte A · Correcciones de la 035 (obligatorias, primero)

### A1 · IMPORTANTE: con `QATU_PROXIES_CONFIABLES=0` todos los usuarios comparten un mismo límite

`clienteIp` (`src/lib/limite.ts`), con 0 proxies, usa `request.ip`, que ya no existe en Next 16 (se quitó en la 15). Todos caen en la clave `"directo"`. En producción, 10 pedidos de código cada 10 minutos serían para **toda la plataforma**, y un solo abusivo bloquearía a todos. `comprobar-publicacion.mjs` acepta 0 como valor válido.
- Producción siempre detrás de un proxy inverso (Caddy, ver B1). `comprobar-publicacion.mjs` bloquea `QATU_PROXIES_CONFIABLES=0` o vacío cuando `NODE_ENV=production`.
- Si no se puede determinar la IP, la clave del límite pasa a ser `cookie qf_dev` (firmada, de la 035) y, si tampoco hay, un balde global con un límite 50 veces mayor y una advertencia en el registro. Nunca una clave compartida con el límite individual.
- Límites por **objetivo** además de por IP en los flujos sensibles: código de comprador por celular (3 cada 15 min y 10 al día), ingreso de aliado o repartidor por usuario, reporte de soporte por pedido. Así rotar IP no sirve.
- Pruebas: sin cabeceras y con 0 proxies, dos `qf_dev` distintos no se bloquean entre sí; un mismo celular recibe 429 al 4.º código aunque cambie la IP; el comprobador bloquea 0 en producción.

### A2 · Actualizar Next.js por seguridad

`pnpm audit --prod` reporta 9 avisos en `next@16.3.8` (2 críticos, 1 alto). Next publica el 15 de diciembre de 2026 una nueva versión de seguridad en la línea 16.5.x ([aviso oficial](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026)).
- Actualizar a la **última versión 16.5.x disponible** al momento de correr la fase, que debe incluir la entrega de seguridad del 15 de diciembre. Si todavía no salió, usar la última 16.5.x, anotarlo en "Problemas abiertos" y dejar un recordatorio para repetir la actualización.
- Mínimo aceptable: ninguna versión menor que 16.4.5.
- Revisar el registro de cambios de 16.4 y 16.5 y adaptar lo que se haya roto (por ejemplo, `middleware` → `proxy` ya usado en `src/proxy.ts`, cabeceras o caché).
- Correr toda la verificación. `pnpm audit --prod` debe quedar sin avisos **críticos ni altos**. Los medios o bajos que queden se listan con su motivo.

### A3 · Captura de la página de error

Generar `035-error.png` forzando un error controlado solo en el servidor de pruebas (ruta de prueba disponible únicamente con `QATU_PRUEBAS_URL`, bloqueada por `comprobar-publicacion.mjs`).

## 3. Parte B · Preparación del piloto (todo en local)

### 3.1 Decisiones (con base en cómo lanzan las plataformas)

| Tema | Práctica de los grandes y los locales | Decisión Qatu Food |
| --- | --- | --- |
| Zona de lanzamiento | PedidosYa, Rappi y DiDi Food abren por zonas y amplían por etapas | Piloto en una zona de Huamanga definida por polígono (por defecto el centro histórico y alrededores, unos 3 km de radio). Las direcciones fuera de la zona muestran "Aún no llegamos a tu zona" y se pueden anotar en una lista de espera, sin datos de más |
| Oferta inicial | WariGoo, LlamaFood y Musuq arrancan con pocos comercios bien atendidos | Cupo de 15 a 25 comercios y 10 a 20 repartidores. Admin ve el avance contra la meta |
| Alta de comercios | Uber Eats y PedidosYa tienen un alta guiada y una carta importable | Alta guiada en 5 pasos (datos del negocio, sede y horario, carta, medios de pago y cobro, aceptación de condiciones). Carta importable desde CSV o Excel con plantilla descargable, vista previa, errores por fila y fotos por nombre de archivo. Datos del negocio: RUC o DNI, razón social o nombre, celular de cobro Yape o Plin, cuenta bancaria opcional para la liquidación (solo se guarda y se muestra enmascarada; nunca se usa para pagar en esta fase) |
| Alta de repartidores | DiDi y Rappi piden DNI, licencia, SOAT y foto, y revisan a mano | Alta con DNI, licencia y SOAT (si usa moto), tarjeta de propiedad y foto. Archivos re-codificados sin EXIF, solo visibles para Admin, cifrados en reposo con una clave de entorno, y borrado a los 30 días si se rechaza. Admin aprueba o rechaza con motivo. Lista de capacitación (efectivo, seguridad, trato) que debe estar completa para activar |
| Documentos legales | Todos publican términos, privacidad y cookies | Páginas de Términos para compradores, Términos para comercios, Términos para repartidores, Política de privacidad (Ley 29733, finalidades, derechos ARCO y canal) y Cookies. El texto lo redacta Antigravity como borrador claro, con marcadores visibles **[RAZÓN SOCIAL] [RUC] [DOMICILIO] [CORREO]** que `comprobar-publicacion.mjs` bloquea si siguen sin llenar. Aceptación versionada: si cambia la versión, se pide aceptar de nuevo |
| Base de producción limpia | Nunca salir con datos de prueba | `scripts/preparar-produccion.mjs`: crea una base nueva solo con migraciones y datos maestros (Huamanga, verticales, reglas por defecto, presupuesto 0). Se niega a correr si encuentra datos de demo o `QATU_DEMO=1`. Prueba que lo verifica |
| Primer administrador | Alta segura del primer acceso | `scripts/crear-admin.mjs` interactivo, con contraseña fuerte y segundo factor TOTP obligatorio para Admin (si Admin aún no tiene 2FA, agregarlo en esta fase con una librería ya instalada o una implementación RFC 6238 propia y probada). Códigos de recuperación de un solo uso |
| Proveedores reales | Conectores cambiables por configuración | Revisar `src/proveedores/`: cada proveedor (SMS o WhatsApp para códigos, correo, push FCM, pasarela de pago, comprobantes OSE/PSE) con su adaptador real **escrito pero apagado**, sus variables en `.env.example` y su prueba con un servidor simulado local. Sin llamar a nada externo. Lista en `sdd/operacion/proveedores.md` con lo que hace falta de cada uno |
| Despliegue | VPS sencillo con HTTPS automático | Guía `sdd/operacion/despliegue-vps.md` para Ubuntu 24.04 con Docker, Caddy (HTTPS automático), 2 instancias de la app, PostgreSQL 17, respaldo programado fuera del servidor, cortafuegos y actualizaciones. Agregar Caddy a `docker-compose.ensayo.yml`. Se escribe y se revisa, pero no se ejecuta |
| Pruebas en teléfonos reales | Ensayos en la calle antes de abrir | `sdd/operacion/ensayo-piloto.md`: guion de pruebas en teléfonos reales (lector de pantalla, oferta entre dos teléfonos, efectivo, Envíos, programado, soporte, cancelación) con casillas y espacio para evidencia. Pedidos de prueba con comercios amigos antes de abrir |
| APK de prueba | Distribución interna antes de la tienda | `flutter build apk --debug` apuntando a una URL configurable (`--dart-define`), para instalar en teléfonos de prueba conectados a la PC en la misma red. La versión de tienda firmada queda para la 037 con la clave de Luis |
| Decisiones de Luis | — | `sdd/operacion/decisiones-pendientes.md`: lista única y breve de lo que Luis debe decidir o conseguir para la 037, con opciones recomendadas (ver §3.3) |

### 3.2 Alcance

1. Parte A completa con pruebas.
2. Zona de piloto, lista de espera y metas de comercios y repartidores en Admin.
3. Alta guiada de comercios con importador de carta (CSV o Excel) y plantilla.
4. Alta de repartidores con documentos, revisión en Admin y capacitación.
5. Páginas legales con aceptación versionada y marcadores bloqueados por el comprobador.
6. `preparar-produccion.mjs`, `crear-admin.mjs` y 2FA TOTP para Admin.
7. Adaptadores reales apagados con pruebas contra simuladores locales.
8. Caddy en el compose de ensayo y guías de despliegue, proveedores, ensayo del piloto y decisiones pendientes.
9. APK de prueba (`--debug`).
10. **Fuera de alcance**: publicar, contratar o conectar proveedores, comprar dominio y firmar para tienda. Eso es la 037.

### 3.3 Contenido mínimo de `decisiones-pendientes.md`

Datos legales (razón social, RUC, domicilio, correo de atención); hosting (recomendado: VPS en la región de São Paulo o Santiago, por latencia y costo) y dominio; proveedor de códigos por SMS o WhatsApp; pasarela de pago (comparar Culqi, Niubiz, Izipay y Mercado Pago: comisión, Yape integrado, tiempo de abono); OSE/PSE para comprobantes; Firebase para push; cuenta de Google Play y clave de firma; presupuesto mensual de marketing y tarifas finales de Envíos; fecha y zona del piloto. Cada punto con opción recomendada, costo aproximado si se conoce (con fuente y fecha) y qué se bloquea sin él.

## 4. Criterios de aceptación

1. A1: sin proxy, dos dispositivos no se bloquean entre sí, un celular se limita aunque cambie de IP y el comprobador bloquea 0 proxies en producción.
2. A2: `next` en la última 16.5.x (mínimo 16.4.5), toda la suite en verde y `pnpm audit --prod` sin críticos ni altos.
3. A3: captura `035-error.png` generada.
4. Una dirección fuera de la zona no puede pedir y puede anotarse en la lista de espera.
5. Una carta CSV de 40 platos con 3 filas erróneas se importa con vista previa, errores por fila y sin crear nada hasta confirmar.
6. Un repartidor sin documentos aprobados o sin capacitación no recibe ofertas.
7. Los documentos de repartidores no son accesibles sin sesión de Admin (403) y se guardan cifrados.
8. `comprobar-publicacion.mjs` bloquea mientras haya marcadores legales sin llenar.
9. `preparar-produccion.mjs` crea una base limpia y se niega a correr con datos de demo.
10. Admin exige 2FA TOTP y los códigos de recuperación sirven una sola vez.
11. Cada adaptador real pasa su prueba contra el simulador local y está apagado por defecto.
12. APK de prueba generado (o motivo anotado si falta el SDK) y guías completas.

## 5. Verificación (igual que las fases anteriores)

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + e2e) sin fallos, con pruebas nuevas para A1, alta de comercios, repartidores, legales, 2FA y producción limpia.
- `pnpm run test:carga` con todos los ensayos de la 035 (50 compradores y 2 instancias) después de actualizar Next. Reportar p50, p95, errores y duplicados, y compararlos con la 035.
- Respaldos (`ensayar-respaldo.mjs` y `respaldo-programado.mjs`) aprobados.
- `node scripts/comprobar-publicacion.mjs --env .env.example` con los bloqueos nuevos.
- `pnpm audit --prod` en el informe.
- axe-core 0 infracciones a 360 y 412 px en el alta de comercio, el alta de repartidor, las páginas legales, la lista de espera y el 2FA.
- 0 peticiones externas y 0 errores de consola.
- Capturas 412×915: `035-error.png`, `036-alta-comercio.png`, `036-importar-carta.png`, `036-alta-repartidor.png`, `036-admin-documentos.png`, `036-fuera-de-zona.png`, `036-legales.png`, `036-admin-2fa.png`; actualizar `galeria.html`.
- `flutter analyze --no-pub` limpio, `flutter test --no-pub` en verde y APK de prueba.
- Revisión de código y de seguridad (documentos personales, cifrado, 2FA, importador de archivos).

## 6. Formato del resultado (`planes/036-resultado.md`)

1. Resumen · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (paquetes de npm actualizados y artefactos de Android, con versión y tamaño).

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
