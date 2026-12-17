import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { ESTADOS_SIN_COSTO } from "./promocion";

// 027 · Administración de las promociones de envío gratis (/admin → Reparto).

function entero(valor: unknown, campo: string, min: number, max: number, opcional = false): number | null {
  if (opcional && (valor === null || valor === undefined || valor === "")) return null;
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max)
    throw new ErrorGestion(400, `Revisa ${campo}: debe ser un número entero entre ${min} y ${max}.`);
  return valor;
}
function fecha(valor: unknown, campo: string) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || new Date(valor + "T12:00:00Z").toISOString().slice(0, 10) !== valor)
    throw new ErrorGestion(400, `Revisa ${campo} (AAAA-MM-DD).`);
  return valor;
}

/** Promociones con su costo acumulado (envíos entregados y en curso) para /admin. */
export async function promocionesAdmin() {
  const { rows } = await getPool().query(`SELECT p.id::text, p.name AS nombre, p.zone AS zona, to_char(p.starts_on,'YYYY-MM-DD') AS desde,
      to_char(p.ends_on,'YYYY-MM-DD') AS hasta, p.min_order_cents AS "minimoCentimos", p.max_per_order_cents AS "topeCentimos",
      p.budget_cents AS "presupuestoCentimos", p.active AS activa,
      count(t.order_id) FILTER (WHERE t.state NOT IN ${ESTADOS_SIN_COSTO})::int AS pedidos,
      coalesce(sum(t.promo_cents) FILTER (WHERE t.state NOT IN ${ESTADOS_SIN_COSTO}),0)::int AS "comprometidoCentimos",
      coalesce(sum(t.promo_cents) FILTER (WHERE t.state='entregado'),0)::int AS "costoCentimos"
    FROM delivery_promotions p LEFT JOIN delivery_trips t ON t.promo_id=p.id
    GROUP BY p.id ORDER BY p.active DESC, p.ends_on DESC, p.id DESC`);
  const zonas = (await getPool().query("SELECT DISTINCT zone AS zona FROM delivery_rules ORDER BY 1")).rows.map(r => r.zona as string);
  return { promociones: rows, zonas,
    costoTotalCentimos: rows.reduce((s, p) => s + (p.costoCentimos as number), 0) };
}

export async function crearPromocion(admin: Administrador, datos: Record<string, unknown>) {
  const nombre = typeof datos.nombre === "string" ? datos.nombre.trim().replace(/\s+/g, " ") : "";
  if (nombre.length < 2 || nombre.length > 60) throw new ErrorGestion(400, "La promoción necesita un nombre de 2 a 60 caracteres.");
  const desde = fecha(datos.desde, "el inicio"), hasta = fecha(datos.hasta, "el fin");
  if (hasta < desde) throw new ErrorGestion(400, "El fin debe ser igual o posterior al inicio.");
  if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 > 366) throw new ErrorGestion(400, "Una promoción dura como máximo un año.");
  const zona = datos.zona == null || datos.zona === "" ? null : String(datos.zona);
  const p = { nombre, zona, desde, hasta,
    minimoCentimos: entero(datos.minimoCentimos ?? 0, "el pedido mínimo", 0, 1_000_000)!,
    topeCentimos: entero(datos.topeCentimos, "el tope por pedido", 1, 100_000, true),
    presupuestoCentimos: entero(datos.presupuestoCentimos, "el presupuesto total", 1, 100_000_000, true) };
  return enTransaccion(async db => {
    if (zona && !(await db.query("SELECT 1 FROM delivery_rules WHERE zone=$1 LIMIT 1", [zona])).rowCount)
      throw new ErrorGestion(400, "Esa zona de reparto no existe.");
    const { rows } = await db.query(`INSERT INTO delivery_promotions(name,zone,starts_on,ends_on,min_order_cents,max_per_order_cents,budget_cents,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text`, [nombre, zona, desde, hasta, p.minimoCentimos, p.topeCentimos, p.presupuestoCentimos, admin.login]);
    await auditar(db, admin, "promocion_creada", "promocion", rows[0].id, null, null, p);
    return { id: rows[0].id, ...p, activa: true };
  });
}

export async function cambiarPromocion(admin: Administrador, id: string, datos: Record<string, unknown>) {
  if (typeof datos.activa !== "boolean") throw new ErrorGestion(400, "Indica si la promoción está activa.");
  if (!/^\d{1,12}$/.test(id)) throw new ErrorGestion(404, "Promoción no encontrada.");
  return enTransaccion(async db => {
    const { rows } = await db.query("SELECT active FROM delivery_promotions WHERE id=$1 FOR UPDATE", [id]);
    if (!rows[0]) throw new ErrorGestion(404, "Promoción no encontrada.");
    await db.query("UPDATE delivery_promotions SET active=$2 WHERE id=$1", [id, datos.activa]);
    await auditar(db, admin, datos.activa ? "promocion_activada" : "promocion_pausada", "promocion", id, null, { activa: rows[0].active }, { activa: datos.activa });
    return { id, activa: datos.activa };
  });
}
