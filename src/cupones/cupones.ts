import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion } from "../gestion/sesion";

// 020 · Cupones del comercio: porcentaje (1–50 %) o monto fijo, con mínimo, vigencia y usos.
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export { descuento, evaluarCupon, canjearCupon, huellaContacto, normalizarCodigo, type Cupon } from "./canje";
import { normalizarCodigo } from "./canje";

function soloDueno(personal: Personal) {
  if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño gestiona los cupones.");
}

export async function listarCupones(pool: Pool, personal: Personal) {
  soloDueno(personal);
  const { rows } = await pool.query(`SELECT c.id, c.code AS codigo, c.kind AS tipo, c.value AS valor, c.min_cents AS "minimoCentimos",
      c.starts_on::text AS desde, c.ends_on::text AS hasta, c.max_uses AS "usosMaximos", c.uses AS usos, c.active AS activo,
      coalesce((SELECT sum(r.discount_cents) FROM coupon_redemptions r WHERE r.coupon_id=c.id), 0)::int AS "descontadoCentimos"
    FROM coupons c WHERE c.merchant_id=$1 ORDER BY c.created_at DESC`, [personal.comercio]);
  return { cupones: rows };
}

export async function crearCupon(pool: Pool, personal: Personal, d: Record<string, unknown>) {
  soloDueno(personal);
  const codigo = normalizarCodigo(d.codigo);
  if (!/^[A-Z0-9]{4,20}$/.test(codigo)) throw new ErrorGestion(400, "El código lleva de 4 a 20 letras o números.", "CUPON_INVALIDO");
  if (d.tipo !== "porcentaje" && d.tipo !== "monto") throw new ErrorGestion(400, "Elige porcentaje o monto fijo.");
  const valor = Number(d.valor), minimo = d.minimoCentimos == null ? 0 : Number(d.minimoCentimos);
  const usos = d.usosMaximos == null || d.usosMaximos === "" ? null : Number(d.usosMaximos);
  if (!Number.isInteger(valor) || (d.tipo === "porcentaje" ? valor < 1 || valor > 50 : valor < 100 || valor > 50000))
    throw new ErrorGestion(400, d.tipo === "porcentaje" ? "El porcentaje va de 1 a 50." : "El monto va de S/ 1 a S/ 500.", "VALOR_INVALIDO");
  if (!Number.isInteger(minimo) || minimo < 0 || minimo > 1_000_000) throw new ErrorGestion(400, "Revisa la compra mínima.");
  if (usos !== null && (!Number.isInteger(usos) || usos < 1 || usos > 100_000)) throw new ErrorGestion(400, "Revisa los usos máximos.");
  const desde = String(d.desde ?? ""), hasta = String(d.hasta ?? "");
  if (!FECHA.test(desde) || !FECHA.test(hasta) || hasta < desde) throw new ErrorGestion(400, "Revisa las fechas de vigencia.", "VIGENCIA_INVALIDA");
  const id = randomUUID();
  try {
    await pool.query(`INSERT INTO coupons(id,merchant_id,code,kind,value,min_cents,starts_on,ends_on,max_uses,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, personal.comercio, codigo, d.tipo, valor, minimo, desde, hasta, usos, personal.login]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErrorGestion(409, "Ya existe un cupón con ese código.", "CUPON_DUPLICADO");
    if ((e as { code?: string }).code === "22008" || (e as { code?: string }).code === "22007") throw new ErrorGestion(400, "Revisa las fechas de vigencia.", "VIGENCIA_INVALIDA");
    throw e;
  }
  return { id, codigo };
}

export async function cambiarCupon(pool: Pool, personal: Personal, id: string, d: Record<string, unknown>) {
  soloDueno(personal);
  if (typeof d.activo !== "boolean") throw new ErrorGestion(400, "Indica si el cupón queda activo.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErrorGestion(404, "Cupón no encontrado.");
  const { rowCount } = await pool.query("UPDATE coupons SET active=$3 WHERE id=$1 AND merchant_id=$2", [id, personal.comercio, d.activo]);
  if (!rowCount) throw new ErrorGestion(404, "Cupón no encontrado.");
  return { id, activo: d.activo };
}
