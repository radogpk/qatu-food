import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { dentro, type Punto, type Vertice } from "../lib/geo.ts";
import { distanciaRutaM } from "../mapa/rutas.ts";

export { dentro, distanciaRutaM as recorridoM, type Punto, type Vertice };

type Base = Pool | PoolClient;
export type Desglose = {
  baseCentimos: number; distanciaM: number; incluidosM: number; kmAdicionales: number; porKmCentimos: number;
  recargos: { nombre: string; centimos: number }[];
};

export function leerPunto(valor: unknown): Punto | null {
  if (valor == null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la ubicación de entrega.");
  const { lat, lng } = valor as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la latitud y la longitud de la entrega.");
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

export function leerPoligono(valor: unknown): Vertice[] {
  if (!Array.isArray(valor) || valor.length < 3 || valor.length > 200) throw new PurchaseError(400, "POLIGONO_INVALIDO", "La zona necesita de 3 a 200 vértices.");
  return valor.map(v => {
    if (!Array.isArray(v) || v.length !== 2) throw new PurchaseError(400, "POLIGONO_INVALIDO", "Cada vértice es [latitud, longitud].");
    const p = leerPunto({ lat: v[0], lng: v[1] });
    if (!p) throw new PurchaseError(400, "POLIGONO_INVALIDO", "Cada vértice es [latitud, longitud].");
    return [p.lat, p.lng] as Vertice;
  });
}

async function datosAliado(base: Base, carrierId: string) {
  const [tarifa, zonas, recargos] = await Promise.all([
    base.query(`SELECT active AS activa, included_m AS "incluidosM", per_km_cents AS "porKmCentimos", max_m AS "maxM",
      extra_share_bps AS "extraBps" FROM delivery_pricing WHERE carrier_id=$1`, [carrierId]),
    base.query("SELECT zone AS zona, polygon AS poligono FROM delivery_zones WHERE carrier_id=$1 ORDER BY zone", [carrierId]),
    base.query("SELECT name AS nombre, cents AS centimos, slot AS franja FROM delivery_surcharges WHERE carrier_id=$1 AND active ORDER BY id", [carrierId]),
  ]);
  return { tarifa: tarifa.rows[0] as { activa: boolean; incluidosM: number; porKmCentimos: number; maxM: number; extraBps: number } | undefined,
    zonas: zonas.rows as { zona: string; poligono: Vertice[] }[], recargos: recargos.rows as { nombre: string; centimos: number; franja: string | null }[] };
}

async function ubicacionSede(base: Base, sede: string): Promise<Punto | null> {
  const { rows } = await base.query("SELECT lat::float8 AS lat, lng::float8 AS lng FROM branches WHERE id=$1", [sede]);
  return rows[0]?.lat == null ? null : { lat: rows[0].lat, lng: rows[0].lng };
}

/** Croquis público de una sede: su ubicación, las zonas de su aliado y si el envío se cobra por distancia. */
export async function mapaSede(base: Base, sede: string) {
  const { rows } = await base.query(`SELECT b.carrier_id FROM delivery_branches b JOIN delivery_carriers a ON a.id=b.carrier_id AND a.active
    WHERE b.branch_id=$1`, [sede]);
  const ubicacion = await ubicacionSede(base, sede);
  if (!rows[0]) return { sede: ubicacion, zonas: [], porDistancia: null };
  const { tarifa, zonas, recargos } = await datosAliado(base, rows[0].carrier_id);
  return { sede: ubicacion, zonas,
    porDistancia: tarifa?.activa && ubicacion ? { incluidosM: tarifa.incluidosM, porKmCentimos: tarifa.porKmCentimos, maxM: tarifa.maxM, recargos } : null };
}

/**
 * Ajusta la tarifa de una franja con la ubicación de entrega. Si el aliado no tiene tarifa por distancia activa
 * (o la sede no tiene ubicación) devuelve la tarifa de la franja tal cual. Con polígonos definidos, el punto
 * debe caer en la zona elegida.
 */
export async function tarifaConDistancia(base: Base, sede: string, opcion: { carrierId: string; zona: string; franja: string;
  envioCentimos: number; operadorCentimos: number }, punto: Punto | null) {
  const { tarifa, zonas, recargos } = await datosAliado(base, opcion.carrierId);
  const origen = await ubicacionSede(base, sede);
  const porDistancia = !!(tarifa?.activa && origen);
  if (porDistancia && !punto) throw new PurchaseError(400, "UBICACION_REQUERIDA", "Marca en el croquis o escribe la ubicación de entrega para calcular el envío.");
  if (punto && zonas.length) {
    const contiene = zonas.find(z => dentro(z.poligono, punto));
    if (!contiene) throw new PurchaseError(409, "FUERA_DE_COBERTURA", "La ubicación está fuera de las zonas de reparto. Puedes elegir recojo.");
    if (contiene.zona !== opcion.zona) throw new PurchaseError(409, "ZONA_NO_COINCIDE", `La ubicación está en la zona ${contiene.zona}. Elige esa zona.`);
  }
  const distanciaM = punto && origen ? distanciaRutaM(origen, punto) : null;
  if (!porDistancia || !tarifa || distanciaM === null)
    return { envioCentimos: opcion.envioCentimos, operadorCentimos: opcion.operadorCentimos, distanciaM, desglose: null };
  if (distanciaM > tarifa.maxM) throw new PurchaseError(409, "FUERA_DE_ALCANCE",
    `La entrega está a unos ${(distanciaM / 1000).toFixed(1)} km; el máximo es ${(tarifa.maxM / 1000).toFixed(1)} km. Puedes elegir recojo.`);
  const kmAdicionales = Math.ceil(Math.max(0, distanciaM - tarifa.incluidosM) / 1000);
  const aplicables = recargos.filter(r => r.franja === null || r.franja === opcion.franja).map(r => ({ nombre: r.nombre, centimos: r.centimos }));
  const extra = kmAdicionales * tarifa.porKmCentimos + aplicables.reduce((s, r) => s + r.centimos, 0);
  const desglose: Desglose = { baseCentimos: opcion.envioCentimos, distanciaM, incluidosM: tarifa.incluidosM, kmAdicionales,
    porKmCentimos: tarifa.porKmCentimos, recargos: aplicables };
  return { envioCentimos: opcion.envioCentimos + extra,
    operadorCentimos: opcion.operadorCentimos + Math.round(extra * tarifa.extraBps / 10000), distanciaM, desglose };
}

/** Zona que contiene un punto (para elegirla sola en la compra). */
export async function zonaDelPunto(base: Base, sede: string, punto: Punto) {
  const mapa = await mapaSede(base, sede);
  const zona = mapa.zonas.find(z => dentro(z.poligono, punto))?.zona ?? null;
  return { zona, distanciaM: mapa.sede ? distanciaRutaM(mapa.sede, punto) : null };
}
