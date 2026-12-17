import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion, requiereDueno } from "../gestion/sesion";
import type { MedioPago } from "../lib/pagos";
import type { Corte, Linea, Periodo } from "./modelo";

export function validarDia(valor: unknown): string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < "2000-01-01" || valor > "9999-12-30")
    throw new ErrorGestion(400, "Selecciona una fecha válida.");
  const fecha = new Date(valor + "T12:00:00Z");
  if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor)
    throw new ErrorGestion(400, "Revisa el día del periodo.");
  return valor;
}

function centimos(valor: unknown, admiteNegativo = false): number {
  if (typeof valor !== "number" || !Number.isSafeInteger(valor) || Math.abs(valor) > 4_294_967_294 ||
      (!admiteNegativo && valor < 0)) throw new ErrorGestion(400, "Ingresa un importe válido en céntimos.");
  return valor;
}

type Entrega = {
  referencia: string; origen: Linea["origen"]; medio_pago: MedioPago; prepagado: boolean; entregado_en: Date;
  productos_centimos: string; envio_centimos: string; operador_centimos: string; comision_centimos: string; promocion_centimos: string | null;
  promo_local_cents: string | null; promo_platform_cents: string | null; stamp_discount_cents: string | null; referral_discount_cents: string | null;
  rendido_centimos: string | null; rendido_por: string | null; rendido_en: Date | null;
  ajuste_centimos: string | null; motivo: string | null; ajustado_por: string | null; ajustado_en: Date | null;
};

function linea(dato: Entrega): Linea {
  const productos = Number(dato.productos_centimos);
  const envio = Number(dato.envio_centimos);
  const operador = Number(dato.operador_centimos);
  const comision = Number(dato.comision_centimos);
  const promocion = Number(dato.promocion_centimos ?? 0);
  const promoLocalCentimos = Number(dato.promo_local_cents ?? 0);
  const promoPlataformaCentimos = Number(dato.promo_platform_cents ?? 0);
  const descuentoSelloCentimos = Number(dato.stamp_discount_cents ?? 0);
  const descuentoReferidoCentimos = Number(dato.referral_discount_cents ?? 0);
  const rendido = dato.rendido_centimos === null ? null : Number(dato.rendido_centimos);
  const ajuste = dato.ajuste_centimos === null ? null : Number(dato.ajuste_centimos);
  // 014: con Yape o Plin confirmado antes de la entrega, el aliado no cobra ni rinde efectivo.
  const esperado = dato.prepagado ? 0 : productos + envio;
  const subsidioPlataforma = promoPlataformaCentimos + descuentoReferidoCentimos;
  return {
    referencia: dato.referencia, origen: dato.origen, medioPago: dato.medio_pago, prepagado: dato.prepagado === true,
    entregadoEn: dato.entregado_en.toISOString(),
    // 027 / 034 · La plataforma absorbe `promoPlataformaCentimos` y `descuentoReferidoCentimos`; el local absorbe `promoLocalCentimos` y `descuentoSelloCentimos` (ya descontados de `productos`).
    productos, envio, operador, comision,
    comercio: productos + subsidioPlataforma - comision,
    plataforma: envio - operador + comision - subsidioPlataforma,
    promocion, promoLocalCentimos, promoPlataformaCentimos, descuentoSelloCentimos, descuentoReferidoCentimos,
    esperado, rendido, rendidoPor: dato.rendido_por, rendidoEn: dato.rendido_en?.toISOString() ?? null,
    ajuste, motivo: dato.motivo, ajustadoPor: dato.ajustado_por, ajustadoEn: dato.ajustado_en?.toISOString() ?? null,
    saldo: esperado - (rendido ?? 0) - (ajuste ?? 0),
  };
}

async function pendientes(db: PoolClient, sede: string, dia: string, referencia?: string) {
  const { rows } = await db.query<Entrega>(`
    SELECT e.*, o.promo_local_cents, o.promo_platform_cents, o.stamp_discount_cents, o.referral_discount_cents,
           r.rendido_centimos, r.rendido_por, r.rendido_en,
           r.ajuste_centimos, r.motivo, r.ajustado_por, r.ajustado_en
      FROM entregas_para_liquidar e
      JOIN orders o ON o.reference = e.referencia
      LEFT JOIN liquidacion_rendiciones r USING (referencia)
     WHERE e.sede = $1 AND ($3::text IS NULL OR e.referencia = $3)
       AND e.entregado_en >= ($2::date::timestamp AT TIME ZONE 'America/Lima')
       AND e.entregado_en < (($2::date + 1)::timestamp AT TIME ZONE 'America/Lima')
       AND NOT EXISTS (SELECT 1 FROM liquidacion_lineas l WHERE l.referencia = e.referencia)
     ORDER BY e.referencia`, [sede, dia, referencia ?? null]);
  return rows.map(linea);
}

function huella(filas: Linea[]) {
  return createHash("sha256").update(JSON.stringify(filas)).digest("hex");
}

async function historial(db: PoolClient, sede: string, dia: string): Promise<Corte[]> {
  const { rows } = await db.query(`
    SELECT c.id, c.numero, c.cerrado_por, c.cerrado_en,
           jsonb_agg(l.detalle ORDER BY l.referencia) AS lineas
      FROM liquidacion_cortes c JOIN liquidacion_lineas l ON l.corte = c.id
     WHERE c.sede = $1 AND c.dia = $2::date
     GROUP BY c.id ORDER BY c.numero DESC`, [sede, dia]);
  return rows.map(c => ({ id: c.id, numero: c.numero, cerradoPor: c.cerrado_por,
    cerradoEn: c.cerrado_en.toISOString(), lineas: c.lineas }));
}

async function transaccion<T>(pool: Pool, lectura: boolean, operacion: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query(lectura ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    const resultado = await operacion(db);
    await db.query("COMMIT");
    return resultado;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}

export async function consultar(pool: Pool, personal: Personal, fecha: unknown): Promise<Periodo> {
  requiereDueno(personal);
  const dia = validarDia(fecha);
  return transaccion(pool, true, async db => {
    const filas = await pendientes(db, personal.sede, dia);
    const { rows: [sop] } = await db.query<{ descuento: number }>(
      `SELECT coalesce(sum(approved_amount_cents),0)::int AS descuento FROM support_cases
        WHERE branch_id=$1 AND status='resuelto' AND cost_bearer='comercio'
          AND (resolved_at AT TIME ZONE 'America/Lima')::date = $2::date`,
      [personal.sede, dia]);
    return { sede: personal.sede, nombreSede: personal.nombreSede, dia,
      pendientes: filas, firma: huella(filas), cortes: await historial(db, personal.sede, dia),
      descuentosSoporteCentimos: sop?.descuento ?? 0 };
  });
}

async function cerrar(db: PoolClient, personal: Personal, dia: string, firma: unknown) {
  if (typeof firma !== "string" || !/^[a-f0-9]{64}$/.test(firma)) throw new ErrorGestion(400, "Falta la revisión del periodo.");
  const anterior = await db.query("SELECT id FROM liquidacion_cortes WHERE sede=$1 AND dia=$2 AND firma=$3", [personal.sede, dia, firma]);
  if (anterior.rows[0]) return { corte: String(anterior.rows[0].id) };
  const filas = await pendientes(db, personal.sede, dia);
  if (!filas.length) throw new ErrorGestion(409, "No hay entregas pendientes para este corte.");
  if (huella(filas) !== firma) throw new ErrorGestion(409, "El periodo cambió. Actualiza y revisa las entregas antes de cerrar.");
  if (filas.some(fila => fila.rendido === null || fila.saldo !== 0))
    throw new ErrorGestion(409, "Cada entrega debe tener una rendición y su saldo debe ser cero.");
  const { rows } = await db.query(`
    INSERT INTO liquidacion_cortes (sede,dia,numero,firma,cerrado_por)
    SELECT $1, $2::date, COALESCE(max(numero),0)+1, $3, $4 FROM liquidacion_cortes WHERE sede=$1 AND dia=$2
    RETURNING id`, [personal.sede, dia, firma, personal.login]);
  const id = rows[0].id as string;
  await db.query(`INSERT INTO liquidacion_lineas (referencia,corte,detalle)
    SELECT value->>'referencia', $1, value FROM jsonb_array_elements($2::jsonb)`, [id, JSON.stringify(filas)]);
  // 027 · El envío gratis es un gasto promocional de la plataforma: queda en la caja del fundador al cerrar el corte.
  for (const fila of filas.filter(f => f.promocion > 0)) {
    await db.query(`INSERT INTO caja_plataforma(referencia,fecha,comercio,concepto,centimos,detalle)
      SELECT $1,$2::date,merchant_id,'promocion_envio',$4,$5 FROM branches WHERE id=$3 ON CONFLICT (referencia) DO NOTHING`,
    ["promo-envio:" + fila.referencia, dia, personal.sede, fila.promocion, `Envío gratis del pedido ${fila.referencia} (promoción de la plataforma)`]);
  }
  return { corte: id };
}

export async function registrar(pool: Pool, personal: Personal, datos: Record<string, unknown>) {
  requiereDueno(personal);
  const dia = validarDia(datos.dia);
  const accion = datos.accion;
  if (!["cerrar","rendir","ajustar"].includes(String(accion))) throw new ErrorGestion(400, "Elige una acción de liquidación.");
  return transaccion(pool, false, async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["liquidacion/" + personal.sede + "/" + dia]);
    if (accion === "cerrar") return cerrar(db, personal, dia, datos.firma);
    const referencia = datos.referencia;
    if (typeof referencia !== "string" || !referencia || referencia.length > 120) throw new ErrorGestion(400, "Revisa la referencia de la entrega.");
    const [fila] = await pendientes(db, personal.sede, dia, referencia);
    // Una respuesta perdida puede reintentarse incluso después de cerrar el periodo.
    const historica = fila ? null : (await db.query<{detalle: Linea}>(`
      SELECT l.detalle FROM liquidacion_lineas l JOIN liquidacion_cortes c ON c.id=l.corte
      WHERE l.referencia=$1 AND c.sede=$2 AND c.dia=$3`, [referencia, personal.sede, dia])).rows[0]?.detalle;
    const actual = fila ?? historica;
    if (!actual) throw new ErrorGestion(404, "No se encontró la entrega en este periodo.");
    const importe = centimos(datos.centimos, accion === "ajustar");
    if (accion === "rendir") {
      if (actual.rendido !== null) {
        if (actual.rendido === importe) return { referencia };
        throw new ErrorGestion(409, "La rendición original ya quedó registrada. Revisa la diferencia.");
      }
      await db.query("INSERT INTO liquidacion_rendiciones (referencia,rendido_centimos,rendido_por) VALUES ($1,$2,$3)", [referencia, importe, personal.login]);
    } else {
      if (typeof datos.motivo !== "string" || !datos.motivo.trim() || datos.motivo.trim().length > 300)
        throw new ErrorGestion(400, "Escribe el motivo del ajuste (máximo 300 caracteres).");
      const motivo = datos.motivo.trim();
      if (actual.ajuste !== null) {
        if (actual.ajuste === importe && actual.motivo === motivo) return { referencia };
        throw new ErrorGestion(409, "La entrega ya tiene un ajuste registrado.");
      }
      if (actual.rendido === null || actual.saldo === 0 || importe !== actual.saldo)
        throw new ErrorGestion(409, "El ajuste debe explicar el saldo completo de la rendición.");
      await db.query(`UPDATE liquidacion_rendiciones SET ajuste_centimos=$2,motivo=$3,ajustado_por=$4,ajustado_en=now()
        WHERE referencia=$1`, [referencia, importe, motivo, personal.login]);
    }
    return { referencia };
  });
}
