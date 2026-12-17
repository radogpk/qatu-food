import type { PoolClient } from "pg";
import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import { PurchaseError } from "../compra-servidor/validacion";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { leerPoligono, leerPunto } from "./distancia";

// 016 · Configuración del reparto por distancia desde /admin: ubicación de sedes, polígonos, tarifa y recargos.

function entero(valor: unknown, campo: string, min: number, max: number) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max)
    throw new ErrorGestion(400, `Revisa ${campo}: debe ser un número entero entre ${min} y ${max}.`);
  return valor;
}
function convertir<T>(f: () => T): T {
  try { return f(); } catch (e) { if (e instanceof PurchaseError) throw new ErrorGestion(e.status, e.message, e.code); throw e; }
}

export async function repartoAdmin() {
  const db = getPool();
  const [aliados, tarifas, zonas, reglas, recargos, sedes] = await Promise.all([
    db.query("SELECT id, login, active AS activo FROM delivery_carriers ORDER BY id"),
    db.query(`SELECT carrier_id AS "aliado", active AS activa, included_m AS "incluidosM", per_km_cents AS "porKmCentimos",
      max_m AS "maxM", extra_share_bps AS "extraBps" FROM delivery_pricing`),
    db.query(`SELECT carrier_id AS aliado, zone AS zona, polygon AS poligono FROM delivery_zones`),
    db.query(`SELECT DISTINCT carrier_id AS aliado, zone AS zona, slot AS franja FROM delivery_rules ORDER BY 1, 2, 3`),
    db.query(`SELECT id::text, carrier_id AS aliado, name AS nombre, cents AS centimos, slot AS franja, active AS activo
      FROM delivery_surcharges ORDER BY id`),
    db.query(`SELECT b.id, b.name AS nombre, m.name AS comercio, b.lat::float8 AS lat, b.lng::float8 AS lng, d.carrier_id AS aliado
      FROM branches b JOIN merchants m ON m.id=b.merchant_id LEFT JOIN delivery_branches d ON d.branch_id=b.id ORDER BY m.name, b.name`),
  ]);
  return {
    aliados: aliados.rows.map(a => {
      const nombres = Array.from(new Set(reglas.rows.filter(r => r.aliado === a.id).map(r => r.zona as string)));
      return { ...a, tarifa: tarifas.rows.find(t => t.aliado === a.id) ?? null,
        franjas: Array.from(new Set(reglas.rows.filter(r => r.aliado === a.id).map(r => r.franja as string))),
        zonas: nombres.map(zona => ({ zona, poligono: zonas.rows.find(z => z.aliado === a.id && z.zona === zona)?.poligono ?? null })),
        recargos: recargos.rows.filter(r => r.aliado === a.id) };
    }),
    sedes: sedes.rows,
  };
}

async function aliadoExiste(db: PoolClient, id: string) {
  const { rowCount } = await db.query("SELECT 1 FROM delivery_carriers WHERE id=$1", [id]);
  if (!rowCount) throw new ErrorGestion(404, "Aliado de reparto no encontrado.");
}

export async function guardarTarifa(admin: Administrador, aliado: string, datos: Record<string, unknown>) {
  if (typeof datos.activa !== "boolean") throw new ErrorGestion(400, "Indica si la tarifa por distancia está activa.");
  const t = { activa: datos.activa, incluidosM: entero(datos.incluidosM, "los metros incluidos", 0, 50000),
    porKmCentimos: entero(datos.porKmCentimos, "el precio por km", 0, 10000), maxM: entero(datos.maxM, "la distancia máxima", 500, 50000),
    extraBps: entero(datos.extraBps, "la parte del aliado", 0, 10000) };
  if (t.incluidosM > t.maxM) throw new ErrorGestion(400, "Los metros incluidos no pueden superar la distancia máxima.");
  return enTransaccion(async db => {
    await aliadoExiste(db, aliado);
    const antes = (await db.query(`SELECT active AS activa, included_m AS "incluidosM", per_km_cents AS "porKmCentimos", max_m AS "maxM",
      extra_share_bps AS "extraBps" FROM delivery_pricing WHERE carrier_id=$1 FOR UPDATE`, [aliado])).rows[0] ?? null;
    await db.query(`INSERT INTO delivery_pricing(carrier_id,active,included_m,per_km_cents,max_m,extra_share_bps) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT (carrier_id) DO UPDATE SET active=$2, included_m=$3, per_km_cents=$4, max_m=$5, extra_share_bps=$6, updated_at=now()`,
    [aliado, t.activa, t.incluidosM, t.porKmCentimos, t.maxM, t.extraBps]);
    await auditar(db, admin, "tarifa_distancia", "aliado", aliado, null, antes, t);
    return t;
  });
}

export async function guardarZona(admin: Administrador, aliado: string, zona: string, datos: Record<string, unknown>) {
  const poligono = convertir(() => leerPoligono(datos.poligono));
  return enTransaccion(async db => {
    const { rowCount } = await db.query("SELECT 1 FROM delivery_rules WHERE carrier_id=$1 AND zone=$2 LIMIT 1", [aliado, zona]);
    if (!rowCount) throw new ErrorGestion(404, "Zona no encontrada para ese aliado.");
    const antes = (await db.query("SELECT polygon FROM delivery_zones WHERE carrier_id=$1 AND zone=$2 FOR UPDATE", [aliado, zona])).rows[0]?.polygon ?? null;
    await db.query(`INSERT INTO delivery_zones(carrier_id,zone,polygon) VALUES($1,$2,$3::jsonb)
      ON CONFLICT (carrier_id,zone) DO UPDATE SET polygon=$3::jsonb, updated_at=now()`, [aliado, zona, JSON.stringify(poligono)]);
    await auditar(db, admin, "zona_poligono", "zona", `${aliado}/${zona}`, null, antes, poligono);
    return { zona, poligono };
  });
}

export async function crearRecargo(admin: Administrador, aliado: string, datos: Record<string, unknown>) {
  const nombre = typeof datos.nombre === "string" ? datos.nombre.trim().replace(/\s+/g, " ") : "";
  if (nombre.length < 2 || nombre.length > 40) throw new ErrorGestion(400, "El recargo necesita un nombre de 2 a 40 caracteres.");
  const centimos = entero(datos.centimos, "el monto del recargo", 1, 5000);
  const franja = datos.franja == null || datos.franja === "" ? null : String(datos.franja);
  return enTransaccion(async db => {
    await aliadoExiste(db, aliado);
    if (franja && !(await db.query("SELECT 1 FROM delivery_rules WHERE carrier_id=$1 AND slot=$2 LIMIT 1", [aliado, franja])).rowCount)
      throw new ErrorGestion(400, "Esa franja no existe para el aliado.");
    const { rows } = await db.query(`INSERT INTO delivery_surcharges(carrier_id,name,cents,slot) VALUES($1,$2,$3,$4) RETURNING id::text`,
      [aliado, nombre, centimos, franja]);
    await auditar(db, admin, "recargo_creado", "recargo", rows[0].id, null, null, { aliado, nombre, centimos, franja });
    return { id: rows[0].id, nombre, centimos, franja, activo: false };
  });
}

export async function cambiarRecargo(admin: Administrador, id: string, datos: Record<string, unknown>) {
  if (typeof datos.activo !== "boolean") throw new ErrorGestion(400, "Indica si el recargo está activo.");
  if (!/^\d{1,12}$/.test(id)) throw new ErrorGestion(404, "Recargo no encontrado.");
  return enTransaccion(async db => {
    const { rows } = await db.query("SELECT active FROM delivery_surcharges WHERE id=$1 FOR UPDATE", [id]);
    if (!rows[0]) throw new ErrorGestion(404, "Recargo no encontrado.");
    await db.query("UPDATE delivery_surcharges SET active=$2 WHERE id=$1", [id, datos.activo]);
    await auditar(db, admin, datos.activo ? "recargo_activado" : "recargo_desactivado", "recargo", id, null, { activo: rows[0].active }, { activo: datos.activo });
    return { id, activo: datos.activo };
  });
}

export async function ubicarSede(admin: Administrador, sede: string, datos: Record<string, unknown>) {
  const punto = convertir(() => leerPunto({ lat: datos.lat, lng: datos.lng }));
  return enTransaccion(async db => {
    const { rows } = await db.query("SELECT merchant_id, lat::float8 AS lat, lng::float8 AS lng FROM branches WHERE id=$1 FOR UPDATE", [sede]);
    if (!rows[0]) throw new ErrorGestion(404, "Sede no encontrada.");
    await db.query("UPDATE branches SET lat=$2, lng=$3 WHERE id=$1", [sede, punto!.lat, punto!.lng]);
    await auditar(db, admin, "sede_ubicada", "sede", sede, rows[0].merchant_id, { lat: rows[0].lat, lng: rows[0].lng }, punto);
    return { id: sede, ...punto! };
  });
}
