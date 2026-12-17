# Lista de publicación

Esta lista reúne lo que falta para publicar el sitio y la app. Ningún punto se ha ejecutado fuera del equipo. Cada acción externa (contratar, crear una cuenta, subir una versión, generar una llave) requiere la autorización expresa del fundador, registrada en el [acta de evaluación](../evaluacion/criterios-y-acta.md). La lista complementa [publicar, atender y recuperar el servicio](publicacion-y-soporte.md) y la [ruta hasta operación](../ruta-hasta-operacion.md). [Especificación 025](../../specs/025-preparacion-publicacion/spec.md) · [Acta 025](../evaluacion/acta-025-publicacion.md)

## Comprobación previa

Antes de cualquier publicación, el responsable técnico corre la comprobación sobre el archivo de entorno del servidor. Mientras responda «No lista», no se publica.

```powershell
node scripts/comprobar-publicacion.mjs --env <archivo-del-servidor>
```

La comprobación bloquea una base de datos local, de desarrollo o sin TLS; un proveedor simulado o sin implementar; la pasarela simulada habilitada; un secreto de pasarela ausente o corto; los límites de intentos desactivados; una dirección pública sin HTTPS; y la falta de RUC, razón social o domicilio de AYP. No muestra valores. Hoy, cualquier configuración queda «No lista» porque los tres proveedores reales no existen todavía ([024](../evaluacion/acta-024-proveedores.md)).

## Decisiones del fundador

| Decisión | Por qué bloquea | Entrega de origen |
| --- | --- | --- |
| Constituir AYP o fijar su identidad legal: RUC, razón social y domicilio fiscal | El libro de reclamaciones y los comprobantes los muestran | [013](../evaluacion/acta-013-libro-reclamaciones.md), [024](../evaluacion/acta-024-proveedores.md) |
| Elegir y contratar operador de comprobantes (OSE o PSE) | Los comprobantes de la mensualidad son simulados | [024](../evaluacion/acta-024-proveedores.md) |
| Elegir y contratar pasarela de pagos | El pago en línea de la mensualidad es simulado | [024](../evaluacion/acta-024-proveedores.md) |
| Elegir servicio push (FCM) y proveedor de SMS o correo | Los avisos al comprador y los códigos de acceso son simulados | [015](../evaluacion/acta-015-cuentas-comprador.md), [024](../evaluacion/acta-024-proveedores.md) |
| Elegir mapas y cálculo de rutas | Mapa real OSM y rutas por calle ya funcionan en local (`datos/mapa/`); al desplegar debe incluirse la carpeta `datos/mapa/` completa (grafo, índice, teselas y `ORIGEN.md`) y mostrar la atribución ODbL | [016](../evaluacion/acta-016-reparto-por-distancia.md), [031](../evaluacion/acta-031-mapa-y-rutas.md) |
| Fijar tarifas de los planes y si el dueño puede cambiar de plan | Los planes usan importes de ensayo | [022](../evaluacion/acta-022-planes.md) |
| Aprobar la identidad visual v2 y el nombre de marca por ciudad | La app se llama «AYP» de forma provisional | [021](../evaluacion/acta-021-rediseno.md), [023](../evaluacion/acta-023-ciudades.md) |
| Contratar alojamiento, dominio y base de datos administrada | Todo corre en este equipo | Esta lista |
| Crear las cuentas de Google Play (y, si se decide, App Store) | La app no tiene ficha de tienda | Esta lista |
| Generar y custodiar la llave de firma de la app | La versión de tienda no compila sin ella | Esta lista |

## Responsable técnico, con autorización

1. **Servidor.** Alojar Next.js y PostgreSQL 17 con TLS (`sslmode=require`), detrás de HTTPS. Si un proxy termina TLS, confirmar que Next ve `https:`; si no, las cookies de sesión no llevarán `Secure`, porque se marcan según el protocolo de la petición.
2. **Configuración.** Completar las variables de [`.env.example`](../../.env.example) en el gestor de secretos del alojamiento (incluidas `QATU_PROXIES_CONFIABLES` con el número real de proxies delante de Next.js y `QATU_METRICAS_TOKEN` para `/api/v1/metricas`), sin `AYP_PASARELA_SIMULADA`, `AYP_SIN_LIMITE`, `AYP_DEPURAR`, `QATU_RELOJ_PRUEBA` ni `QATU_PRUEBAS_URL`. Correr la comprobación previa hasta «Lista».
3. **Límites de intentos y trabajos.** Desde la fase 035, los límites por minuto comparten la tabla `rate_limits` en PostgreSQL y los trabajos programados usan `jobs` + elección de líder (`pg_try_advisory_lock`) para correr con múltiples instancias. Ajustar `QATU_PROXIES_CONFIABLES` al despliegue real para que `clienteIp` no sea falsificable.
4. **Cabeceras.** Las cabeceras básicas, CSP estricta sin `unsafe-eval` en producción y `Strict-Transport-Security` (en HTTPS de producción) ya salen de `next.config.ts` ([035](../../specs/035-endurecimiento/spec.md)). Verificar detrás del proxy real.
5. **Base de datos.** Aplicar las migraciones con `pnpm run db:migrate`, repetir el [ensayo de respaldo](publicacion-y-soporte.md) con la infraestructura real y fijar frecuencia y retención.
6. **App Android.** La APK de prueba se conecta solo a `http://127.0.0.1` y solo admite texto plano en la versión de depuración. Para la tienda hace falta: dirección HTTPS de la API en `api_local.dart`, permiso `INTERNET` en el manifiesto principal, ícono y ficha propios, y `android/key.properties` con la llave del fundador (nunca en el repositorio).
7. **Primer turno.** Seguir [publicar, atender y recuperar el servicio](publicacion-y-soporte.md) con una sede piloto y datos reales autorizados.

## Pruebas en el entorno autorizado

- Repetir la suite completa contra el entorno de ensayo del alojamiento, con proveedores en modo de prueba.
- Repetir el ensayo de carga con el volumen esperado del piloto.
- Probar el QR de una sede con la app instalada y en navegador.
- Revisar accesibilidad (axe) y contraste en 360 y 412 px sobre la versión publicada.
