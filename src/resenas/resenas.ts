import type { Pool } from "pg";
import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion } from "../gestion/sesion";

// 018 · Reseñas de pedidos: una por pedido cerrado, respuesta del comercio y moderación con auditoría.
export const PLAZO_DIAS = 14;              // se califica hasta 14 días después del cierre
export const MINIMO_PUBLICO = 3;           // el promedio solo se publica con 3 reseñas o más
export const VENTANA_PUBLICA_DIAS = 180;   // el promedio considera los últimos 180 días
export const MAX_PUBLICAS = 10;

const DATOS_PERSONALES = [/(?:\+?51[\s-]?)?9(?:[\s.-]?\d){8}/, /[\w.+-]+@[\w-]+\.[\w.]+/, /https?:\/\/|www\.|\b[\w-]+\.(?:com|pe|net|org|io)\b/i];

function estrellas(valor: unknown, nombre: string, opcional = false): number | null {
  if (opcional && (valor === undefined || valor === null)) return null;
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1 || valor > 5)
    throw new ErrorGestion(400, `Califica ${nombre} con 1 a 5 estrellas.`, "CALIFICACION_INVALIDA");
  return valor;
}
function textoCorto(valor: unknown, nombre: string, opcional: boolean): string | null {
  if (opcional && (valor === undefined || valor === null || (typeof valor === "string" && !valor.trim()))) return null;
  if (typeof valor !== "string" || valor.trim().length < 3 || valor.trim().length > 280)
    throw new ErrorGestion(400, `Escribe ${nombre} de 3 a 280 caracteres.`);
  const limpio = valor.trim().replace(/\s+/g, " ");
  if (DATOS_PERSONALES.some(r => r.test(limpio)))
    throw new ErrorGestion(400, "No incluyas celulares, correos ni enlaces: la opinión es pública.", "DATOS_PERSONALES");
  return limpio;
}
function puedeAtender(personal: Personal) {
  if (personal.rol === "cocina") throw new ErrorGestion(403, "Tu rol no tiene acceso a las reseñas.");
}

const pedidoPorHuella = `SELECT o.id, o.status, o.reference, b.merchant_id, o.branch_id, t.carrier_id,
    (SELECT min(e.created_at) FROM order_events e WHERE e.order_id=o.id AND e.status IN ('recogido','entregado')) AS cerrado_en,
    r.food_stars, r.delivery_stars, r.comment, r.created_at AS resena_en
  FROM orders o JOIN branches b ON b.id=o.branch_id
  LEFT JOIN delivery_trips t ON t.order_id=o.id
  LEFT JOIN order_reviews r ON r.order_id=o.id
  WHERE o.tracking_hash=$1`;

/** Lo que el seguimiento informa sobre la reseña: la existente o si todavía se puede calificar. */
export async function resenaDelPedido(pool: Pool, huella: string) {
  const { rows: [p] } = await pool.query(pedidoPorHuella, [huella]);
  if (!p) return null;
  if (p.resena_en) return { resena: { comida: p.food_stars, reparto: p.delivery_stars, comentario: p.comment } };
  const vigente = p.cerrado_en && Date.now() - new Date(p.cerrado_en).getTime() <= PLAZO_DIAS * 86_400_000;
  return vigente ? { puedeResenar: true, conReparto: !!p.carrier_id } : null;
}

export async function calificarPedido(pool: Pool, huella: string, datos: Record<string, unknown>) {
  const comida = estrellas(datos.comida, "la comida");
  const reparto = estrellas(datos.reparto, "el reparto", true);
  const comentario = textoCorto(datos.comentario, "tu comentario", true);
  const { rows: [p] } = await pool.query(pedidoPorHuella, [huella]);
  if (!p) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
  if (!["recogido", "entregado"].includes(p.status) || !p.cerrado_en)
    throw new ErrorGestion(409, "Podrás calificar cuando recibas o recojas tu pedido.", "PEDIDO_NO_CERRADO");
  if (p.resena_en) throw new ErrorGestion(409, "Este pedido ya tiene tu reseña.", "RESENA_DUPLICADA");
  if (Date.now() - new Date(p.cerrado_en).getTime() > PLAZO_DIAS * 86_400_000)
    throw new ErrorGestion(409, `Las reseñas se reciben hasta ${PLAZO_DIAS} días después de la entrega.`, "RESENA_VENCIDA");
  if (reparto !== null && !p.carrier_id) throw new ErrorGestion(400, "Este pedido no tuvo reparto.", "CALIFICACION_INVALIDA");
  const { rowCount } = await pool.query(`INSERT INTO order_reviews(order_id,merchant_id,branch_id,carrier_id,food_stars,delivery_stars,comment)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (order_id) DO NOTHING`,
  [p.id, p.merchant_id, p.branch_id, p.carrier_id, comida, reparto, comentario]);
  if (!rowCount) throw new ErrorGestion(409, "Este pedido ya tiene tu reseña.", "RESENA_DUPLICADA");
  return { guardada: true, resena: { comida, reparto, comentario } };
}

export async function resenasComercio(pool: Pool, personal: Personal) {
  puedeAtender(personal);
  const { rows } = await pool.query(`SELECT o.reference AS referencia, r.branch_id AS sede, r.food_stars AS comida,
      r.delivery_stars AS reparto, r.comment AS comentario, r.created_at AS "creadaEn", r.reply AS respuesta,
      r.replied_at AS "respondidaEn", r.hidden_at IS NOT NULL AS oculta
    FROM order_reviews r JOIN orders o ON o.id=r.order_id WHERE r.merchant_id=$1 ORDER BY r.created_at DESC LIMIT 100`, [personal.comercio]);
  return { resenas: rows };
}

export async function responderResena(pool: Pool, personal: Personal, referencia: string, datos: Record<string, unknown>) {
  puedeAtender(personal);
  const respuesta = textoCorto(datos.respuesta, "la respuesta", false);
  const { rows: [r] } = await pool.query(`SELECT r.order_id, r.reply FROM order_reviews r JOIN orders o ON o.id=r.order_id
    WHERE o.reference=$1 AND r.merchant_id=$2`, [referencia, personal.comercio]);
  if (!r) throw new ErrorGestion(404, "Reseña no encontrada para este comercio.");
  const { rowCount } = await pool.query("UPDATE order_reviews SET reply=$2, replied_at=now(), replied_by=$3 WHERE order_id=$1 AND reply IS NULL",
    [r.order_id, respuesta, personal.login]);
  if (!rowCount) throw new ErrorGestion(409, "Esta reseña ya fue respondida.", "YA_RESPONDIDA");
  return { referencia, respondida: true };
}

/** Lo público: promedio (con 3 reseñas o más) y opiniones recientes, sin datos del comprador. */
export async function resenasPublicas(pool: Pool, slug: string) {
  const { rows: [m] } = await pool.query("SELECT id FROM merchants WHERE slug=$1", [slug]);
  if (!m) return null;
  const { rows: [t] } = await pool.query(`SELECT count(*)::int AS total, round(avg(food_stars)::numeric, 1)::float8 AS promedio
    FROM order_reviews WHERE merchant_id=$1 AND hidden_at IS NULL AND created_at > now() - make_interval(days => $2)`, [m.id, VENTANA_PUBLICA_DIAS]);
  const { rows } = await pool.query(`SELECT food_stars AS comida, comment AS comentario, created_at::date::text AS fecha, reply AS respuesta
    FROM order_reviews WHERE merchant_id=$1 AND hidden_at IS NULL AND comment IS NOT NULL ORDER BY created_at DESC LIMIT $2`, [m.id, MAX_PUBLICAS]);
  return { total: t.total, promedio: t.total >= MINIMO_PUBLICO ? t.promedio : null, opiniones: rows };
}

export async function resenasAdmin(pool: Pool) {
  const { rows } = await pool.query(`SELECT r.order_id::text AS id, m.name AS comercio, r.branch_id AS sede, r.food_stars AS comida,
      r.delivery_stars AS reparto, r.carrier_id AS aliado, r.comment AS comentario, r.reply AS respuesta, r.created_at AS "creadaEn",
      r.hidden_at IS NOT NULL AS oculta, r.hidden_reason AS motivo
    FROM order_reviews r JOIN merchants m ON m.id=r.merchant_id ORDER BY r.created_at DESC LIMIT 200`);
  const { rows: aliados } = await pool.query(`SELECT carrier_id AS aliado, count(*)::int AS total,
      round(avg(delivery_stars)::numeric, 1)::float8 AS promedio
    FROM order_reviews WHERE carrier_id IS NOT NULL AND delivery_stars IS NOT NULL AND hidden_at IS NULL GROUP BY carrier_id ORDER BY carrier_id`);
  return { resenas: rows, aliados };
}

export async function moderarResena(admin: Administrador, id: string, datos: Record<string, unknown>) {
  if (typeof datos.oculta !== "boolean") throw new ErrorGestion(400, "Indica si la reseña queda oculta.");
  if (typeof datos.motivo !== "string" || datos.motivo.trim().length < 5 || datos.motivo.trim().length > 200)
    throw new ErrorGestion(400, "Escribe el motivo de 5 a 200 caracteres.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErrorGestion(404, "Reseña no encontrada.");
  const oculta = datos.oculta, motivo = datos.motivo.trim();
  return enTransaccion(async db => {
    const { rows: [r] } = await db.query("SELECT merchant_id, hidden_at IS NOT NULL AS oculta FROM order_reviews WHERE order_id=$1 FOR UPDATE", [id]);
    if (!r) throw new ErrorGestion(404, "Reseña no encontrada.");
    await db.query(`UPDATE order_reviews SET hidden_at=CASE WHEN $2 THEN now() END, hidden_by=CASE WHEN $2 THEN $3 END,
      hidden_reason=CASE WHEN $2 THEN $4 END WHERE order_id=$1`, [id, oculta, admin.login, motivo]);
    await auditar(db, admin, oculta ? "resena_ocultar" : "resena_mostrar", "resena", id, r.merchant_id, { oculta: r.oculta }, { oculta }, motivo);
    return { id, oculta };
  });
}
