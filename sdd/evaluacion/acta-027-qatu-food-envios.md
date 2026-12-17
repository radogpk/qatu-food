# Acta de evaluación local · 027 Qatu Food, fotos reales, envío gratis y Envíos

**Corte del 7 de diciembre de 2026, hora de Lima.** El fundador confirmó el nombre: «Me gusta qatu food, imitariamos didi food y uber food siguiendo la tendencia». En el mismo mensaje pidió fotos reales, que el envío gratis sea una promoción pagada por la plataforma y activar Envíos con precio por distancia, aún sin definir. Todo se hizo y se probó en el equipo, con datos ficticios. No se publicó nada, no se envió nada a terceros y no se hizo ningún commit. [Especificación](../../specs/027-qatu-food-envios/spec.md) · [Aceptación](../../specs/027-qatu-food-envios/aceptacion.md) · [Tareas](../../specs/027-qatu-food-envios/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** La compilación `2a7-XPave7_xJdoRPkri2` pasó el typecheck y la suite completa: **153 de 153** (112 de integración con PostgreSQL y 41 de navegador o HTTP), y axe no encontró problemas, también en `/envios`. En el ensayo de carga hubo 2 pedidos aprobados, 8 `SIN_CUPO` y una sola referencia. El p95 fue de 615 ms en frío y 110 ms en caliente, más alto que en 026 porque el equipo estaba compilando la app al mismo tiempo; en la corrida anterior, sin esa carga, fue de 333 y 53 ms. El respaldo `2026-12-07T16-45-57-740Z-9kDGev` se recuperó y verificó en 1621 ms. En la app, `flutter analyze` no encontró problemas y `flutter test` pasó 19 de 19. Tras esa suite solo cambiaron el estilo de los selectores de barrio y el texto «En el croquis»; las pruebas de Envíos y de accesibilidad de navegador se repitieron y pasaron. Las capturas de Edge a 412 px están en `.ayp-local/rediseno/027/`: 7 de la web y 5 de la app, esta con **0 peticiones fuera del equipo**. [Salida completa](../../.ayp-local/evidencia-027/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Identificadores | Pasa en local | `marca.json` coincide con Android (`namespace` y `applicationId` `pe.qatu.food`), iOS (`PRODUCT_BUNDLE_IDENTIFIER`), Dart (`qatu_food`) y npm (`qatu-food`). `aplicar-marca.mjs --comprobar` no encuentra diferencias. `flutter analyze` sale limpio. [Integración 027](../../tests/integration/marca.test.mjs) |
| AC-02 · Referencias | Pasa en local | Los pedidos nuevos se numeran `QF-…`. El Libro de Reclamaciones acepta `QF-` y `AYP-`. La hoja de la plataforma conserva su numeración con el prefijo nuevo. [Integración 027](../../tests/integration/marca.test.mjs) |
| AC-03 · Variables | Pasa en local | `QATU_X` tiene prioridad sobre `AYP_X`. Un `AYP_X` con valor distinto de `QATU_X` bloquea la comprobación previa a publicar. Solo `src/lib/entorno.ts` lee `AYP_*`. [Integración 027](../../tests/integration/marca.test.mjs) |
| AC-04 · Promociones en /admin | Pasa en local | Sin sesión se responde 401. Se validaron nombre, fechas, zona, tope y campos extra. Crear, pausar y activar dejan su auditoría. La portada solo muestra la promoción vigente. [Integración 027](../../tests/integration/promocion-envio.test.mjs) |
| AC-05 · La plataforma paga | Pasa en local | El comprador paga 0 de envío y ve el precio de lista tachado. El aliado cobra completo y el comercio recibe productos − comisión. La plataforma queda con comisión − operador y el monto esperado es igual a los productos. Al cerrar se registra en caja un gasto `promocion_envio`. El costo acumulado aparece en `/admin` y en los reportes. [Integración 027](../../tests/integration/promocion-envio.test.mjs) |
| AC-06 · Tope, mínimo y presupuesto | Pasa en local | Con un presupuesto de 1,5 envíos, el primero sale completo, el segundo a medias y el tercero sin promoción. Cancelar un pedido libera su parte. Si la promoción vuelve después de revisar el pedido, la confirmación devuelve `TARIFA_CAMBIO`. La base rechaza un `promo_cents` sin promoción. [Integración 027](../../tests/integration/promocion-envio.test.mjs) |
| AC-07 · Despachos externos | Pasa en local | Un despacho sin importe de productos no recibe la promoción. [Integración 027](../../tests/integration/promocion-envio.test.mjs) |
| AC-08 · Precio por distancia | Pasa en local | Un envío cercano cuesta S/ 6,00. Uno lejano suma la base, los km adicionales y el recargo por tamaño. Responden con error `FUERA_DE_ALCANCE`, `MUY_CERCA` y `UBICACION_REQUERIDA`. Las condiciones dicen `provisional` y la parte del aliado no se publica. [Integración 027](../../tests/integration/envios.test.mjs) |
| AC-09 · Solicitud | Pasa en local | La declaración es obligatoria y se rechazan los artículos prohibidos. Se validan teléfonos, medio de pago y tarifa vigente. La referencia es `QF-E…` y un intento repetido no duplica el envío. El seguimiento no muestra teléfonos. El remitente puede cancelar antes de que el aliado acepte. [Integración 027](../../tests/integration/envios.test.mjs) |
| AC-10 · Aliado y liquidación | Pasa en local | El aliado no ve los teléfonos hasta aceptar y otro aliado no puede actuar sobre el envío. Repetir una acción no la duplica. Después del recojo, el remitente ve al repartidor en vivo; se rechaza una posición lejana. `/admin` liquida una sola vez y registra `envio_paqueteria` sin comercio. [Integración 027](../../tests/integration/envios.test.mjs) |
| AC-11 · Tarifas en /admin | Pasa en local | Se validaron rangos y campos. El cambio queda auditado como `tarifa_envios` y se aplica desde la siguiente cotización. Con el servicio pausado se responde `ENVIOS_PAUSADOS`. [Integración 027](../../tests/integration/envios.test.mjs) |
| AC-12 · Navegador y app | Pasa en local | En la web: portada → Envíos; los barrios dan precio sin tocar el croquis; luego croquis → solicitud. El aliado acepta, recoge, comparte su ubicación y entrega, y el remitente ve «Paquete en camino». `/admin` liquida, y axe no encontró problemas en `/envios`. En la app: una prueba elige los barrios y otra marca el recorrido en el croquis, ve el total provisional, solicita el envío y lo sigue en vivo. [E2E 027](../../tests/e2e/envios.test.mjs) · [Prueba de la app](../../movil/test/envios_test.dart) |

## Nombre definitivo «Qatu Food»

- **Identificadores.** Android e iOS usan `pe.qatu.food`. El paquete Dart es `qatu_food`, el paquete npm `qatu-food` y el esquema `qatu-local`. Las referencias nuevas llevan el prefijo `QF-`, y las `AYP-` siguen siendo válidas. Los íconos de la app y de la web se regeneraron con la palabra «Qatu». La app se firmó **solo con la llave de depuración**.
- **Variables.** `QATU_*` es el nombre oficial. `AYP_*` se acepta como alias temporal: la plataforma lo lee mediante `env()`, y la comprobación previa a publicar bloquea los valores que no coinciden.
- **No se renombró** la carpeta `F:\PROYECTOS\AYP`, la base `ayp`, las clases CSS `ayp-`, las claves de `localStorage` ni las configuraciones de VS Code. Renombrar la carpeta y la base es opcional y tiene sus pasos en [desarrollo local](../desarrollo-local.md#renombrar-carpeta-y-base-opcional).

## Fotos reales de demostración

Se publicaron 86 archivos WebP (3,6 MB): 59 de productos, recortados a 640 × 640, y 27 portadas de local, a 1200 × 675. Salen de fotos con licencia libre halladas en la API pública de Openverse y elegidas a mano, sin personas reconocibles ni marcas. Hay 51 con CC BY 2.0, 7 con CC0 y 1 de dominio público. Cada una tiene autor, enlace y licencia en [ATRIBUCIÓN](../../public/imagenes/demo/ATRIBUCION.md). La arena para gatos, las curitas y el tamal mantienen la ilustración propia porque no se encontró una foto adecuada. **Son solo para la demostración:** si algún día se publican, hay que conservar la atribución CC BY. Los comercios reales subirán sus propias fotos.

## Envío gratis pagado por la plataforma

- El comprador ve «Gratis» y el precio de lista tachado, con la línea «Lo paga Qatu Food». El aliado cobra su tarifa completa y el comercio no recibe ningún descuento.
- Cada promoción tiene zona, fechas, pedido mínimo, tope por pedido y presupuesto. El presupuesto se protege con un bloqueo de fila: dos confirmaciones simultáneas no pueden superarlo. Un viaje cancelado o rechazado libera su parte.
- La liquidación muestra la línea «Promoción». Al cerrar el periodo, la caja del fundador registra un gasto `promocion_envio` por sede, y `/admin` y los reportes muestran el costo acumulado.

## Envíos punto a punto

- **Tarifas PROVISIONALES**, que se cambian en `/admin` → Envíos: base S/ 6,00 con 2 km incluidos, S/ 1,50 por km adicional, recargo de S/ 2,00 (mediano) o S/ 5,00 (grande), mínimo S/ 6,00, alcance de 8 km y 80 % para el aliado. El comprador ve el aviso «Tarifa provisional».
- **Distancia.** Es la distancia por calles estimada a partir de la línea recta (la misma regla del reparto por distancia), no una ruta real.
- **Pago y liquidación.** El remitente paga al repartidor en efectivo, Yape o Plin al momento del recojo. La liquidación de `/admin` deja al aliado su parte y registra en la caja la diferencia.
- **Seguimiento en vivo.** Funciona mientras el paquete va en camino. Las posiciones se guardan como máximo cada 5 s y la depuración también las borra.

## Revisión de código y seguridad

- **Datos de contacto.** El seguimiento público no muestra teléfonos. El aliado ve los del remitente y el destinatario solo después de aceptar, y únicamente sus propios envíos.
- **Precio protegido.** La solicitud vuelve a calcular el precio en el servidor. Si no coincide con el que vio el remitente, devuelve `TARIFA_CAMBIO` en lugar de cobrar otro monto. La parte del aliado nunca sale en la API pública.
- **Seguridad del contenido.** La lista de artículos prohibidos y la declaración son obligatorias. Las direcciones y descripciones tienen un largo máximo. Las posiciones lejanas al recorrido se rechazan.
- **Idempotencia.** La solicitud, las acciones del aliado y la liquidación se pueden repetir sin efectos dobles; la liquidación repetida responde 409.
- **Hallado en las capturas y corregido.** El croquis no se podía usar con lector de pantalla ni teclado: con la accesibilidad de Flutter activa, un toque cae en el centro, y en la web solo quedaban el clic o el GPS. Ahora la web y la app ofrecen **«Barrio de recojo» y «Barrio de entrega»**, que fijan el centro del barrio. Además, el «✓» de los botones Recojo/Entrega de la app no existía en la fuente incluida: se veía como un cuadro y la compilación web intentaba descargar fuentes de `fonts.gstatic.com` (bloqueadas por el script de captura; no salió nada). Se reemplazó por un ícono con nombre accesible y la captura final registra 0 peticiones externas. En la web, el recargo por tamaño ya no se corta con un «·» al inicio de línea y las etiquetas del croquis tienen contorno para leerse sobre las calles.
- **Ajustes de pruebas.** Las pruebas existentes se adaptaron al campo nuevo `promocion: 0` de los importes de liquidación (integración, navegador y ensayo de respaldo). La prueba AC-13 cuenta ahora 7 botones de vertical más el enlace a Envíos. Se quitó un « · Qatu Food» repetido en el título de 8 páginas.

## Límites

- Las **tarifas de Envíos son provisionales**: las define el fundador.
- No hay mapa con teselas externas, para mantener el trabajo local. Los puntos se marcan en un croquis propio de Huamanga o con la ubicación del navegador.
- Las capturas de la app salen de su compilación web en Edge. Falta probar Envíos en un teléfono real.
- La firma de tienda espera la clave del fundador. El ícono de iOS todavía tiene canal alfa, que la App Store rechaza; hay que aplanarlo antes de publicar.
