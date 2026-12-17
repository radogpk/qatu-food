// 017 · Borra las posiciones de repartidores fuera de su plazo de retención (027: también las de Envíos).
// Uso: node --env-file=.env.local scripts/depurar-posiciones.mjs [--simular]
import pg from "pg";
import { localConnection } from "./db.mjs";
import { pathToFileURL } from "node:url";

export async function depurar(db, simular = false) {
  const condicion = `p.recorded_at < now() - interval '48 hours'
    OR (t.state NOT IN ('aceptado','retirado') AND COALESCE(t.delivered_at,
      (SELECT max(e.created_at) FROM delivery_events e WHERE e.order_id=t.order_id), p.recorded_at) < now() - interval '24 hours')`;
  const sql = simular
    ? `SELECT count(*)::int AS n FROM delivery_positions p JOIN delivery_trips t ON t.order_id=p.order_id WHERE ${condicion}`
    : `WITH borrar AS (SELECT p.id FROM delivery_positions p JOIN delivery_trips t ON t.order_id=p.order_id WHERE ${condicion})
       DELETE FROM delivery_positions WHERE id IN (SELECT id FROM borrar) RETURNING id`;
  const r = await db.query(sql);
  // 027 · Posiciones de Envíos: mismos plazos (24 h tras cerrar, 48 h como máximo).
  const condicionEnvios = `q.recorded_at < now() - interval '48 hours'
    OR (e.state NOT IN ('aceptado','recogido') AND COALESCE(e.closed_at, q.recorded_at) < now() - interval '24 hours')`;
  const e = await db.query(simular
    ? `SELECT count(*)::int AS n FROM parcel_positions q JOIN parcels e ON e.id=q.parcel_id WHERE ${condicionEnvios}`
    : `DELETE FROM parcel_positions WHERE id IN (SELECT q.id FROM parcel_positions q JOIN parcels e ON e.id=q.parcel_id WHERE ${condicionEnvios})`);
  return simular ? r.rows[0].n + e.rows[0].n : r.rowCount + e.rowCount;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const pool = new pg.Pool({ connectionString: localConnection().href });
  const simular = process.argv.includes("--simular");
  try {
    const n = await depurar(pool, simular);
    console.log(simular ? `Se borrarían ${n} posiciones.` : `Se borraron ${n} posiciones.`);
  } finally { await pool.end(); }
}
