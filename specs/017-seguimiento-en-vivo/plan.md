# Plan técnico del seguimiento en vivo

La migración `db/migrations/021-seguimiento-en-vivo.sql` crea `delivery_positions` (viaje, aliado, coordenadas, precisión, hora), con índices por viaje y por fecha y borrado en cascada con el viaje.

- `src/despacho/posicion.ts`: `registrarPosicion` (propiedad, estado, validación, plausibilidad, un punto cada 5 s) y `enVivoPublico` (solo en camino, punto de menos de 10 minutos, distancia restante con `recorridoM`). Constantes de vigencia y retención en el mismo archivo.
- API: `POST /api/v1/operador/viajes/<ref>/posicion` y el bloque `enVivo` en `GET /api/v1/seguimiento/<token>`. `viajesOperador` añade `destinoPunto`.
- Interfaz: `CompartirUbicacion` en `src/app/aliado/portal.tsx` (`watchPosition`) y `src/compra/en-vivo.tsx` en el seguimiento, que ya se actualiza cada 10 s.
- `scripts/depurar-posiciones.mjs` (`pnpm run posiciones:depurar`), pensado para ejecutarse cada hora en operación.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
