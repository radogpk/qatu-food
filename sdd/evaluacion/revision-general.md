# Revisión general · entregas 017 a 025

**Corte del 7 de diciembre de 2026, hora de Lima.** Esta revisión cierra la serie de entregas 017 a 025, hechas en el equipo con datos ficticios. No se publicó nada, no se hizo ningún commit, no se contrató nada y nada salió del equipo. Cada entrega tiene su acta con la evidencia; aquí se reúne lo transversal: el estado de las pruebas, los hallazgos de seguridad, los desvíos de diseño, lo que no se pudo comprobar y las decisiones que solo puede tomar el fundador. [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md) · [Lista de publicación](../operacion/lista-de-publicacion.md)

## Entregas

| Entrega | Resultado | Suite | Acta |
| --- | --- | --- | --- |
| 017 · Seguimiento en vivo | Cerrada en local | Incluida en las siguientes | [Acta 017](acta-017-seguimiento-en-vivo.md) |
| 018 · Reseñas · 019 · Reportes · 020 · Cupones | Cerradas en local | 117 de 117 | [018](acta-018-resenas.md) · [019](acta-019-reportes.md) · [020](acta-020-cupones.md) |
| 021 · Rediseño visual y su v2 | Cerrada en local; v2 con la referencia del fundador | 117 y 127 de 127 | [Acta 021](acta-021-rediseno.md) |
| 022 · Planes y mensualidad | Cerrada en local | 124 de 124 | [Acta 022](acta-022-planes.md) |
| 023 · Varias ciudades | Cerrada en local | 127 de 127 | [Acta 023](acta-023-ciudades.md) |
| 024 · Proveedores simulados | Cerrada en local | 132 de 132 | [Acta 024](acta-024-proveedores.md) |
| 025 · Preparación de la publicación | Cerrada en local, sin publicar | 135 de 135 | [Acta 025](acta-025-publicacion.md) |

La última compilación verificada, `PjtuSc-1NIpx-MxdTElV0`, pasó el typecheck, **135 de 135** pruebas (96 de integración con PostgreSQL y 39 de navegador o HTTP), el ensayo de carga y el respaldo con restauración. En la app, `flutter analyze` no encontró problemas y `flutter test` pasó 14 de 14. [Salida completa](../../.ayp-local/evidencia-025/verificacion-completa.txt)

## Seguridad

Hallazgos corregidos durante la serie, de mayor a menor gravedad:

1. **Pasarela simulada en un servidor publicado (024).** Con la configuración por defecto, un dueño habría podido dar por pagada su mensualidad sin pagar. Ahora solo funciona fuera de producción o con `AYP_PASARELA_SIMULADA=1`, y la comprobación previa bloquea esa variable.
2. **Firma de la app (025).** La versión de tienda se firmaba con la llave de depuración del equipo. Ahora no compila sin la llave del fundador.
3. **Cupones adivinables (020).** La revisión del carrito no limitaba los intentos. Ahora admite 20 por minuto.
4. **Cambio de plan oportunista (022).** Un dueño podía tener el plan Profesional todo el mes y bajar antes de la emisión. El historial de planes lo impide.
5. **Fórmulas en el CSV de reportes (019).** Una celda que empieza con `=`, `+`, `-` o `@` lleva ahora un apóstrofo delante.

Barrido del código fuente: no hay `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni `new Function`; todo el SQL va parametrizado, y las únicas interpolaciones son constantes internas (plazos de vigencia y listas de columnas). La comprobación previa no imprime valores.

Hallazgos anotados que no se corrigieron, porque dependen del alojamiento:

- Las cookies de sesión llevan `Secure` según el protocolo que ve Next. Detrás de un proxy que termine TLS podrían salir sin esa marca.
- Los límites de intentos y las sesiones de administración viven en la memoria del proceso. Con más de una instancia hace falta un almacén compartido.
- Faltan la política de contenido (CSP) y `Strict-Transport-Security`. Se ensayarán con HTTPS en el entorno autorizado.

## Pruebas y estabilidad

- La prueba de navegador de 002 falló una vez durante la serie: el ingreso a `/gestion` excedió su tiempo bajo carga. Pasó en dos repeticiones y en las cinco suites completas siguientes. Queda anotada como intermitente.
- El p95 del ensayo de carga varió mucho entre corridas en este equipo: en frío, de 335 a 1.997 ms. En 025 se midió con y sin las cabeceras nuevas y la diferencia no se separa del ruido. [Acta 025](acta-025-publicacion.md)
- Las comprobaciones de axe y de desborde a 360 y 412 px, con texto al 200 %, forman parte de la suite y pasaron en cada corrida.

## Diseño

Desvíos de la [guía visual](../diseno/guia-visual-ayacucho.md) y de `DESIGN.md` que no se elevaron a regla:

- Los paneles muestran «AYP · Gestión / Aliado / Administración» encima del titular.
- El croquis de reparto (016 y 017) y las estrellas de las reseñas (`#b57a12`) usan colores fuera de la paleta.
- Varios controles miden 44 px y no 48: navegación de cabecera, botón agregar, enlaces legales, direcciones guardadas y estrellas. Cumplen el mínimo de WCAG 2.2 (24 px) y el de Apple (44), pero no el de Material (48).
- La app usa el icono `filter_vintage` de Material en los pasos del pedido, en lugar de la flor del retablo.
- El radio de las tarjetas quedó en 1,4 rem (22 px en la app), y el contrato pedía 18 px.
- En la app, un plato con opciones se agrega con «+» sin abrir el selector. Ocurría ya antes de 021.

**Capturas de la app v2.** El 6 de diciembre el emulador se congeló: se detuvo su reloj y desapareció el servicio de paquetes. Esta vez arrancó en frío sin problemas, salvo un aviso «System UI isn’t responding» del propio Android, que se descartó con «Wait». Se tomaron las cinco pantallas de la app (inicio, carta, carta con carrito, carrito y seguimiento) y se añadieron a la [comparación](../../.ayp-local/rediseno/comparacion.html), que ahora muestra antes, v1 y v2 de 21 pantallas. La app ya usa la paleta v2: barra blanca con la marca en grana, portada grana y botones grana. En la pantalla «carta con carrito», el contador todavía marca 0: la captura se tomó antes de que la pantalla se actualizara. El carrito siguiente sí muestra el combo agregado.

## Qué no se pudo comprobar

- Lectores de pantalla, permisos de ubicación, batería y avisos en un teléfono físico.
- Proveedores reales: comprobantes, pagos, push, SMS o correo, y mapas.
- El rendimiento con la infraestructura y el volumen de un piloto.
- La validación comercial en campo con comercios de Huamanga.

## Decisiones del fundador

1. **Identidad legal de AYP:** RUC, razón social y domicilio fiscal. Los usan el libro de reclamaciones y los comprobantes.
2. **Proveedores:** operador de comprobantes (OSE o PSE), pasarela de pagos, SMS o correo para los códigos de acceso, y push (FCM, con HTTPS).
3. **Mapas y rutas** para el reparto por distancia y el seguimiento.
4. **Tarifas de los planes**, y si el dueño puede cambiar de plan por su cuenta.
5. **Diseño:** aprobar la v2 o pedir cambios ([comparación](../../.ayp-local/rediseno/comparacion.html)); fotos reales de los comercios; nombre de marca al abrir otra ciudad; nombre e ícono definitivos de la app.
6. **Publicación:** alojamiento, dominio y base de datos administrada; cuentas de tienda; generación y custodia de la llave de firma; almacén compartido para los límites si hay varias instancias.
7. **Herramienta:** Impeccable v4.13.2 está disponible con `npx impeccable update`. No se ejecutó.
