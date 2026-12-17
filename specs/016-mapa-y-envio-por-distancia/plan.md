# Plan técnico de la ubicación y el envío por distancia

La migración `db/migrations/020-reparto-por-distancia.sql` añade `branches.lat/lng` (ambos o ninguno), `delivery_zones` (polígono por aliado y zona), `delivery_pricing` (activa, metros incluidos, precio por km, máximo, parte del aliado en lo adicional), `delivery_surcharges` (nombre, monto, franja opcional, activo) y en `delivery_trips` el destino (`dest_lat`, `dest_lng`), `distance_m` y `fee_detail`. El seed ficticio ubica las sedes A1 y B1 en Huamanga, dibuja la zona «Centro» y deja la tarifa apagada, de modo que las compras anteriores no cambian.

- `src/lib/geo.ts`: `recorridoM` (haversine × 1,3) y `dentro` (trazado de rayos), sin dependencias, compartidos por el servidor y el navegador.
- `src/despacho/distancia.ts`: `leerPunto`, `leerPoligono`, `mapaSede` y `tarifaConDistancia`. `src/despacho/cotizacion.ts` la usa al cotizar y al reservar, de modo que el bloqueo de cupo y la comparación de tarifa siguen siendo los mismos.
- `src/despacho/reparto-admin.ts`: configuración con auditoría. API en `/api/v1/admin/reparto…` y `GET /api/v1/despacho/mapa`.
- Interfaz: `src/compra/ubicacion.tsx` (croquis SVG, geolocalización, coordenadas y estimado), integrado en `src/compra/entrega.tsx`; desglose bajo «Envío» en la carta; vista «Reparto» en `/admin`.
- Mapa con calles (si el fundador lo decide): sustituir el fondo de `Croquis` por teselas de un proveedor contratado, con su atribución; el cálculo no cambia.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
