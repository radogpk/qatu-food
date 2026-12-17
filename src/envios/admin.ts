import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { leerTarifa } from "./envios";

// 027 · /admin → Envíos: tarifas PROVISIONALES, envíos recientes y liquidación con el aliado.

function entero(valor: unknown, campo: string, min: number, max: number) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max)
    throw new ErrorGestion(400, `Revisa ${campo}: debe ser un número entero entre ${min} y ${max}.`);
  return valor;
}

export async function enviosAdmin() {
  const pool = getPool();
  const tarifa = await leerTarifa(pool);
  const aliados = (await pool.query("SELECT id, active AS activo FROM delivery_carriers ORDER BY id")).rows;
  const { rows: recientes } = await pool.query(`SELECT reference AS referencia, state AS estado, carrier_id AS aliado, description AS descripcion,
      size AS tamano, distance_m AS "distanciaM", fee_cents AS "totalCentimos", carrier_cents AS "aliadoCentimos", payment_method AS "medioPago",
      provisional, created_at AS "creadoEn", settled_at AS "liquidadoEn"
    FROM parcels ORDER BY created_at DESC LIMIT 30`);
  const { rows: porLiquidar } = await pool.query(`SELECT carrier_id AS aliado, count(*)::int AS envios,
      sum(fee_cents)::int AS "cobradoCentimos", sum(carrier_cents)::int AS "aliadoCentimos", sum(fee_cents - carrier_cents)::int AS "plataformaCentimos"
    FROM parcels WHERE state='entregado' AND settled_at IS NULL GROUP BY carrier_id ORDER BY carrier_id`);
  const { rows: [ingresos] } = await pool.query(`SELECT coalesce(sum(centimos),0)::int AS centimos FROM caja_plataforma WHERE concepto='envio_paqueteria'`);
  return { tarifa, aliados, recientes, porLiquidar, ingresosCentimos: ingresos.centimos };
}

export async function guardarTarifaEnvios(admin: Administrador, d: Record<string, unknown>) {
  if (typeof d.activa !== "boolean" || typeof d.provisional !== "boolean") throw new ErrorGestion(400, "Indica si Envíos está activo y si las tarifas son provisionales.");
  const t = {
    carrierId: d.aliado == null || d.aliado === "" ? null : String(d.aliado), activa: d.activa, provisional: d.provisional,
    baseCentimos: entero(d.baseCentimos, "la tarifa base", 0, 100_000), incluidosM: entero(d.incluidosM, "los metros incluidos", 0, 50_000),
    porKmCentimos: entero(d.porKmCentimos, "el precio por km", 0, 10_000), minimoCentimos: entero(d.minimoCentimos, "el mínimo", 0, 100_000),
    maxM: entero(d.maxM, "el alcance máximo", 500, 60_000), medianoCentimos: entero(d.medianoCentimos, "el recargo mediano", 0, 100_000),
    grandeCentimos: entero(d.grandeCentimos, "el recargo grande", 0, 100_000), aliadoBps: entero(d.aliadoBps, "la parte del aliado", 0, 10_000),
  };
  if (t.baseCentimos === 0 && t.minimoCentimos === 0 && t.porKmCentimos === 0) throw new ErrorGestion(400, "Envíos necesita un precio mayor que cero.");
  return enTransaccion(async db => {
    if (t.carrierId && !(await db.query("SELECT 1 FROM delivery_carriers WHERE id=$1", [t.carrierId])).rowCount) throw new ErrorGestion(404, "Aliado no encontrado.");
    const antes = await leerTarifa(db, true);
    await db.query(`UPDATE parcel_rates SET carrier_id=$1, active=$2, provisional=$3, base_cents=$4, included_m=$5, per_km_cents=$6, min_cents=$7,
        max_m=$8, medium_cents=$9, large_cents=$10, carrier_bps=$11, updated_by=$12, updated_at=now() WHERE id=1`,
      [t.carrierId, t.activa, t.provisional, t.baseCentimos, t.incluidosM, t.porKmCentimos, t.minimoCentimos, t.maxM, t.medianoCentimos,
        t.grandeCentimos, t.aliadoBps, admin.login]);
    const { actualizadoPor: _p, actualizadoEn: _e, ...previo } = antes;
    void _p; void _e;
    await auditar(db, admin, "tarifa_envios", "tarifa_envios", "1", null, previo, t);
    return t;
  });
}

/** Cierra lo entregado y no liquidado de un aliado: el aliado se queda su parte y la plataforma registra su ingreso. */
export async function liquidarEnvios(admin: Administrador, aliado: string) {
  if (!/^[\w-]{1,64}$/.test(aliado)) throw new ErrorGestion(404, "Aliado no encontrado.");
  return enTransaccion(async db => {
    const { rows } = await db.query(`SELECT id, reference, fee_cents, carrier_cents, (delivered_at AT TIME ZONE 'America/Lima')::date::text AS dia
      FROM parcels WHERE carrier_id=$1 AND state='entregado' AND settled_at IS NULL ORDER BY delivered_at FOR UPDATE`, [aliado]);
    if (!rows.length) throw new ErrorGestion(409, "No hay envíos entregados por liquidar para este aliado.");
    for (const e of rows) {
      const plataforma = e.fee_cents - e.carrier_cents;
      if (plataforma > 0) await db.query(`INSERT INTO caja_plataforma(referencia,fecha,comercio,concepto,centimos,detalle)
        VALUES($1,$2::date,NULL,'envio_paqueteria',$3,$4) ON CONFLICT (referencia) DO NOTHING`,
        ["envio:" + e.reference, e.dia, plataforma, `Envío ${e.reference}: S/ ${(e.fee_cents / 100).toFixed(2)} cobrados, aliado S/ ${(e.carrier_cents / 100).toFixed(2)}`]);
    }
    await db.query("UPDATE parcels SET settled_at=now(), settled_by=$2 WHERE id = ANY($1::uuid[])", [rows.map(r => r.id), admin.login]);
    const resumen = { envios: rows.length, cobradoCentimos: rows.reduce((s, r) => s + r.fee_cents, 0),
      aliadoCentimos: rows.reduce((s, r) => s + r.carrier_cents, 0) };
    const total = { ...resumen, plataformaCentimos: resumen.cobradoCentimos - resumen.aliadoCentimos };
    await auditar(db, admin, "envios_liquidados", "envio", aliado, null, null, total);
    return total;
  });
}
