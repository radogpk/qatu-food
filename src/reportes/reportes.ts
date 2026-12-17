import type { Pool } from "pg";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion } from "../gestion/sesion";

// 019 · Reportes de ventas: pedidos cerrados por fecha de cierre en America/Lima.
export const MAX_DIAS = 92;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CANAL = `CASE WHEN o.external_attempt IS NOT NULL THEN 'venta externa' WHEN o.origin='marketplace' THEN 'vitrina' ELSE 'web propia' END`;
const COMISION = `CASE WHEN o.origin='marketplace' AND o.external_attempt IS NULL THEN round(o.total_cents::numeric * o.rate_bps / 10000)::bigint ELSE 0 END`;

export type Rango = { desde: string; hasta: string };

export function hoyLima() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}

export function leerRango(parametros: URLSearchParams): Rango {
  const hoy = hoyLima();
  const desde = parametros.get("desde") ?? hoy, hasta = parametros.get("hasta") ?? desde;
  const valida = (f: string) => FECHA.test(f) && !Number.isNaN(Date.parse(f + "T00:00:00Z")) && new Date(f + "T00:00:00Z").toISOString().startsWith(f);
  if (!valida(desde) || !valida(hasta)) throw new ErrorGestion(400, "Revisa las fechas del reporte.", "RANGO_INVALIDO");
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1;
  if (dias < 1 || dias > MAX_DIAS) throw new ErrorGestion(400, `El rango debe tener de 1 a ${MAX_DIAS} días.`, "RANGO_INVALIDO");
  return { desde, hasta };
}

// Pedidos cerrados en el rango, con su fecha de cierre local; $1 desde, $2 hasta, $3 comercio (o NULL), $4 sede (o NULL).
const cerrados = `WITH cierre AS (
    SELECT e.order_id, min(e.created_at) AS cerrado_en FROM order_events e WHERE e.status IN ('recogido','entregado') GROUP BY e.order_id)
  SELECT o.id, o.reference, o.branch_id, b.merchant_id, o.total_cents::bigint AS productos, coalesce(t.fee_cents,0)::bigint AS envio,
    ${COMISION} AS comision, ${CANAL} AS canal, CASE WHEN t.order_id IS NULL THEN 'recojo' ELSE 'delivery' END AS modalidad,
    o.payment_method AS medio, (c.cerrado_en AT TIME ZONE 'America/Lima') AS cierre_local
  FROM orders o JOIN cierre c ON c.order_id=o.id JOIN branches b ON b.id=o.branch_id
  LEFT JOIN delivery_trips t ON t.order_id=o.id AND t.state='entregado'
  WHERE o.status IN ('recogido','entregado')
    AND (c.cerrado_en AT TIME ZONE 'America/Lima')::date BETWEEN $1::date AND $2::date
    AND ($3::text IS NULL OR b.merchant_id=$3) AND ($4::text IS NULL OR o.branch_id=$4)`;

function sumar(filas: { productos: string; envio: string; comision: string }[]) {
  const pedidos = filas.length;
  const productos = filas.reduce((t, f) => t + Number(f.productos), 0);
  const envios = filas.reduce((t, f) => t + Number(f.envio), 0);
  const comision = filas.reduce((t, f) => t + Number(f.comision), 0);
  return { pedidos, productosCentimos: productos, enviosCentimos: envios, comisionCentimos: comision,
    ticketPromedioCentimos: pedidos ? Math.round(productos / pedidos) : 0 };
}
function agrupar<T extends Record<string, unknown>>(filas: T[], clave: (f: T) => string) {
  const grupos = new Map<string, T[]>();
  for (const f of filas) grupos.set(clave(f), [...(grupos.get(clave(f)) ?? []), f]);
  return [...grupos].map(([nombre, g]) => ({ nombre, ...sumar(g as never) })).sort((a, b) => b.productosCentimos - a.productosCentimos || a.nombre.localeCompare(b.nombre));
}
function soloDueno(personal: Personal, sede: string | null) {
  if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño ve los reportes de ventas.");
  return sede;
}
async function sedeDelComercio(pool: Pool, personal: Personal, sede: string | null) {
  if (!sede) return null;
  const { rows } = await pool.query("SELECT 1 FROM branches WHERE id=$1 AND merchant_id=$2", [sede, personal.comercio]);
  if (!rows.length) throw new ErrorGestion(403, "Esta sede no pertenece a tu comercio.");
  return sede;
}

export async function reporteComercio(pool: Pool, personal: Personal, parametros: URLSearchParams) {
  const rango = leerRango(parametros);
  const sede = await sedeDelComercio(pool, personal, soloDueno(personal, parametros.get("filtroSede")));
  const { rows } = await pool.query(cerrados + " ORDER BY c.cerrado_en", [rango.desde, rango.hasta, personal.comercio, sede]);
  const ids = rows.map(r => r.id);
  const { rows: platos } = await pool.query(`SELECT i.name AS nombre, sum(i.quantity)::int AS unidades, sum(i.quantity * i.unit_cents)::bigint AS centimos
    FROM order_items i WHERE i.order_id = ANY($1::uuid[]) GROUP BY i.name ORDER BY unidades DESC, centimos DESC, nombre LIMIT 10`, [ids]);
  const { rows: [anulados] } = await pool.query(`SELECT count(*)::int AS total FROM orders o JOIN branches b ON b.id=o.branch_id
    WHERE o.status IN ('cancelado','rechazado') AND b.merchant_id=$3 AND ($4::text IS NULL OR o.branch_id=$4)
      AND (o.created_at AT TIME ZONE 'America/Lima')::date BETWEEN $1::date AND $2::date`, [rango.desde, rango.hasta, personal.comercio, sede]);
  const dia = (f: { cierre_local: Date }) => fechaLocal(f.cierre_local);
  return { ...rango, sede, totales: sumar(rows), anulados: anulados.total,
    porDia: agrupar(rows, dia).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    porCanal: agrupar(rows, f => f.canal), porModalidad: agrupar(rows, f => f.modalidad), porMedio: agrupar(rows, f => f.medio),
    platos: platos.map(p => ({ nombre: p.nombre, unidades: p.unidades, centimos: Number(p.centimos) })) };
}

// `AT TIME ZONE` devuelve un timestamp sin zona que pg lee como hora local del servidor: se formatea con sus partes locales.
function fechaLocal(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function horaLocal(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
const soles = (c: number | string) => (Number(c) / 100).toFixed(2);

export async function csvComercio(pool: Pool, personal: Personal, parametros: URLSearchParams) {
  const rango = leerRango(parametros);
  const sede = await sedeDelComercio(pool, personal, soloDueno(personal, parametros.get("filtroSede")));
  const { rows } = await pool.query(cerrados + " ORDER BY c.cerrado_en", [rango.desde, rango.hasta, personal.comercio, sede]);
  const lineas = [["fecha", "hora", "referencia", "sede", "canal", "modalidad", "medio_pago", "productos_soles", "envio_soles", "comision_ayp_soles"],
    ...rows.map(r => [fechaLocal(r.cierre_local), horaLocal(r.cierre_local), r.reference, r.branch_id, r.canal, r.modalidad, r.medio,
      soles(r.productos), soles(r.envio), soles(r.comision)])];
  // Una celda que empieza con = + - @ se abre como fórmula en una hoja de cálculo: se antepone un apóstrofo.
  const celda = (texto: string) => { const v = /^[=+\-@]/.test(texto) ? "'" + texto : texto; return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  return { nombre: `ventas-${personal.slug}-${rango.desde}-a-${rango.hasta}.csv`,
    contenido: "﻿" + lineas.map(l => l.map(v => celda(String(v))).join(";")).join("\r\n") + "\r\n" };
}

export async function reporteAdmin(pool: Pool, parametros: URLSearchParams) {
  const rango = leerRango(parametros);
  const { rows } = await pool.query(cerrados, [rango.desde, rango.hasta, null, null]);
  const { rows: nombres } = await pool.query("SELECT id, name FROM merchants");
  const nombre = new Map(nombres.map(m => [m.id, m.name]));
  const comercios = agrupar(rows, f => f.merchant_id).map(c => ({ ...c, comercio: c.nombre, nombre: nombre.get(c.nombre) ?? c.nombre }));
  // 027 · Costo del envío gratis (lo paga la plataforma) y Envíos punto a punto entregados en el rango.
  const { rows: [promo] } = await pool.query(`SELECT count(*)::int AS pedidos, coalesce(sum(promo_cents),0)::int AS centimos FROM delivery_trips
    WHERE state='entregado' AND promo_cents > 0 AND (delivered_at AT TIME ZONE 'America/Lima')::date BETWEEN $1::date AND $2::date`, [rango.desde, rango.hasta]);
  const { rows: [envios] } = await pool.query(`SELECT count(*)::int AS envios, coalesce(sum(fee_cents),0)::int AS "cobradoCentimos",
      coalesce(sum(fee_cents - carrier_cents),0)::int AS "plataformaCentimos" FROM parcels
    WHERE state='entregado' AND (delivered_at AT TIME ZONE 'America/Lima')::date BETWEEN $1::date AND $2::date`, [rango.desde, rango.hasta]);
  const { rows: [promoMkt] } = await pool.query<{
    localCentimos: number; plataformaCentimos: number; sellosCentimos: number; referidosCentimos: number;
  }>(
    `SELECT coalesce(sum(o.promo_local_cents),0)::int AS "localCentimos",
            coalesce(sum(o.promo_platform_cents),0)::int AS "plataformaCentimos",
            coalesce(sum(o.stamp_discount_cents),0)::int AS "sellosCentimos",
            coalesce(sum(o.referral_discount_cents),0)::int AS "referidosCentimos"
       FROM orders o
       LEFT JOIN delivery_trips t ON t.order_id=o.id
      WHERE o.status IN ('recogido','entregado')
        AND (coalesce(t.delivered_at, o.created_at) AT TIME ZONE 'America/Lima')::date BETWEEN $1::date AND $2::date`,
    [rango.desde, rango.hasta],
  );
  return {
    ...rango,
    totales: sumar(rows),
    comercios,
    envioGratis: { pedidos: promo.pedidos, costoCentimos: promo.centimos },
    marketing: promoMkt ?? { localCentimos: 0, plataformaCentimos: 0, sellosCentimos: 0, referidosCentimos: 0 },
    envios,
  };
}
