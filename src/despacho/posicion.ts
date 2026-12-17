import type { Pool } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { leerPunto } from "./distancia.ts";
import { recorridoM } from "../lib/geo.ts";
import { calcularRuta } from "../mapa/rutas.ts";

// 017 · Seguimiento del repartidor en vivo, con retención limitada.
export const INTERVALO_MINIMO_MS = 5_000;          // un punto cada 5 s como máximo; los demás se ignoran
export const VIGENCIA_PUBLICA_MIN = 10;             // el comprador no ve puntos más viejos
export const RETENCION_TRAS_CIERRE_H = 24;          // borrar 24 h después de cerrar el viaje
export const RETENCION_MAXIMA_H = 48;               // y nunca guardar más de 48 h
export const RADIO_PLAUSIBLE_M = 60_000;            // un punto a más de 60 km de la sede se rechaza

export async function registrarPosicion(pool: Pool, carrierId: string, ref: string, datos: Record<string, unknown>) {
  const punto = leerPunto({ lat: datos.lat, lng: datos.lng });
  if (!punto) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la latitud y la longitud.");
  const precision = datos.precisionM == null ? null : Number(datos.precisionM);
  if (precision !== null && (!Number.isFinite(precision) || precision < 0)) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la precisión.");
  const { rows: [viaje] } = await pool.query(`SELECT t.order_id, t.state, b.lat::float8 AS lat, b.lng::float8 AS lng,
      (SELECT max(recorded_at) FROM delivery_positions p WHERE p.order_id=t.order_id) AS ultimo
    FROM delivery_trips t JOIN orders o ON o.id=t.order_id JOIN branches b ON b.id=o.branch_id
    WHERE o.reference=$1 AND t.carrier_id=$2`, [ref, carrierId]);
  if (!viaje) throw new PurchaseError(404, "VIAJE_DESCONOCIDO", "El viaje no pertenece a este aliado.");
  if (!["aceptado", "retirado"].includes(viaje.state))
    throw new PurchaseError(409, "VIAJE_NO_EN_CURSO", "Solo se comparte la ubicación de un viaje aceptado o en camino.");
  if (viaje.lat !== null && recorridoM({ lat: viaje.lat, lng: viaje.lng }, punto) > RADIO_PLAUSIBLE_M)
    throw new PurchaseError(400, "UBICACION_IMPROBABLE", "La ubicación está demasiado lejos de la sede.");
  if (viaje.ultimo && Date.now() - new Date(viaje.ultimo).getTime() < INTERVALO_MINIMO_MS) return { guardada: false };
  await pool.query("INSERT INTO delivery_positions(order_id,carrier_id,lat,lng,accuracy_m) VALUES($1,$2,$3,$4,$5)",
    [viaje.order_id, carrierId, punto.lat, punto.lng, precision === null ? null : Math.min(5000, Math.round(precision))]);
  return { guardada: true };
}

/** Lo que ve el comprador: sede, destino y último punto del repartidor, solo mientras el pedido está en camino. */
export async function enVivoPublico(pool: Pool, trackingHash: string) {
  const { rows: [r] } = await pool.query(`SELECT t.state, b.lat::float8 AS "sedeLat", b.lng::float8 AS "sedeLng",
      t.dest_lat::float8 AS "destinoLat", t.dest_lng::float8 AS "destinoLng",
      p.lat::float8 AS lat, p.lng::float8 AS lng, p.accuracy_m AS "precisionM", p.recorded_at AS "actualizadoEn"
    FROM orders o JOIN delivery_trips t ON t.order_id=o.id JOIN branches b ON b.id=o.branch_id
    LEFT JOIN LATERAL (SELECT lat, lng, accuracy_m, recorded_at FROM delivery_positions WHERE order_id=t.order_id
      AND recorded_at > now() - make_interval(mins => $2) ORDER BY recorded_at DESC LIMIT 1) p ON true
    WHERE o.tracking_hash=$1`, [trackingHash, VIGENCIA_PUBLICA_MIN]);
  if (!r || r.state !== "retirado" || r.lat === null) return null;
  const repartidor = { lat: r.lat, lng: r.lng };
  const destino = r.destinoLat === null ? null : { lat: r.destinoLat, lng: r.destinoLng };
  const ruta = destino ? calcularRuta(repartidor, destino) : null;
  return { repartidor, precisionM: r.precisionM, actualizadoEn: r.actualizadoEn,
    sede: r.sedeLat === null ? null : { lat: r.sedeLat, lng: r.sedeLng }, destino,
    faltanM: ruta ? ruta.distanciaM : null,
    etaMin: ruta ? ruta.duracionMin : null,
    polilinea: ruta ? ruta.polilinea : null };
}
