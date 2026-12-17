# Procedencia de las imágenes publicadas

Registro exigido por el rediseño 021: cada imagen que se sirve debe decir de dónde viene y para qué sirve.

| Archivo | Tamaño | Procedencia | Uso permitido |
| --- | --- | --- | --- |
| `imagenes/pollo.jpg` | 73 KB | Ilustración de ensayo incorporada el 19 nov 2026 con los comercios ficticios (`db/seed/comercios-demo.json`, `db/migrations/003-presentacion.sql`). Su origen exacto no quedó registrado. | Solo datos de ensayo. |
| `imagenes/pizza.jpg` | 56 KB, 467 × 240 | Igual que la anterior. | Solo datos de ensayo. |
| `imagenes/pizza-especial.jpg` | 10 KB, 187 × 80 | Igual que la anterior. | Solo datos de ensayo. |
| `imagenes/papas.jpg` | 4 KB, 111 × 88 | Igual que la anterior. | Solo datos de ensayo. |
| `marca/qatu-192.png`, `marca/qatu-512.png` e íconos de la app (Android, iOS, web) | — | Ícono de Qatu Food generado el 7 dic 2026 con `scripts/generar-iconos.mjs`: flor del retablo (dibujo propio) y Barlow Condensed 700 (SIL OFL 1.1). Reemplaza la marca AYP del 19 nov 2026. | Marca propia. |
| `marca/flor.svg` | 1 KB | Flor del retablo dibujada en el proyecto el 6 dic 2026 (021). | Marca propia. |
| `imagenes/demo/productos/*.jpg`, `imagenes/demo/portadas/*.jpg`, `imagenes/demo/logos/*.jpg` | 121 archivos, 1,3 MB | Ilustraciones vectoriales dibujadas en el proyecto el 7 dic 2026 (026) con `scripts/ilustraciones-demo.mjs` y rasterizadas con el Chromium local. Los logos usan iniciales en Barlow Condensed (SIL OFL 1.1). No contienen material de terceros. | Solo la semilla de demostración (`pnpm run db:demo`); no se muestran en producción sin `QATU_DEMO=1` (alias temporal `AYP_DEMO`). |
| `imagenes/demo/fotos/*.webp`, `imagenes/demo/fotos/portadas/*.webp` | 86 archivos (59 productos, 27 portadas), 3,5 MB | Fotos con licencia libre (51 CC BY 2.0, 7 CC0, 1 dominio público) halladas con la API pública de Openverse el 7 dic 2026 (027), revisadas a mano (sin personas reconocibles ni marcas), recortadas y convertidas a WebP con `scripts/fotos-demo-descargar.mjs`. Autor, enlace y licencia de cada una en [`imagenes/demo/ATRIBUCION.md`](demo/ATRIBUCION.md). Las ilustraciones de `productos/` y `portadas/` quedan como respaldo (arena, curitas y tamal). | Solo la semilla de demostración; no se muestran en producción sin `QATU_DEMO=1`. Para publicar con ellas hay que conservar la atribución. |

Antes de publicar, cada comercio real sube sus propias fotos desde «Carta» en `/gestion`, y se retiran estas cuatro imágenes de ensayo. Son pequeñas y se ven blandas a tamaño de portada; no deben usarse en materiales públicos.
