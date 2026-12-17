import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { normalizarCelular } from "../soporte/saldo.ts";
import { fechaLimaStr, horaLimaStr } from "../tiempos/calculos.ts";

type Base = Pool | PoolClient;

export async function obtenerConsentimientoMarketing(db: Base, contacto: string) {
  const phone = normalizarCelular(contacto);
  if (!phone) return { aceptado: false, aceptadoEn: null as string | null, revocadoEn: null as string | null };
  const { rows: [r] } = await db.query<{
    accepted: boolean; accepted_at: string | null; revoked_at: string | null;
  }>("SELECT accepted, accepted_at::text, revoked_at::text FROM marketing_consents WHERE buyer_phone=$1", [phone]);
  return {
    aceptado: Boolean(r?.accepted && !r?.revoked_at),
    aceptadoEn: r?.accepted_at ?? null,
    revocadoEn: r?.revoked_at ?? null,
  };
}

export async function actualizarConsentimientoMarketing(
  db: Base,
  contacto: string,
  aceptado: boolean,
  ahora = ahoraLima(),
) {
  const phone = normalizarCelular(contacto);
  if (!phone) throw new PurchaseError(400, "DATOS_INVALIDOS", "Teléfono requerido.");
  const nowIso = ahora.toISOString();
  await db.query(
    `INSERT INTO marketing_consents(buyer_phone, accepted, accepted_at, revoked_at, updated_at)
     VALUES($1, $2, CASE WHEN $2 THEN $3::timestamptz ELSE NULL END, CASE WHEN $2 THEN NULL ELSE $3::timestamptz END, $3::timestamptz)
     ON CONFLICT (buyer_phone) DO UPDATE SET
       accepted = $2,
       accepted_at = CASE WHEN $2 THEN $3::timestamptz ELSE marketing_consents.accepted_at END,
       revoked_at = CASE WHEN $2 THEN NULL ELSE $3::timestamptz END,
       updated_at = $3::timestamptz`,
    [phone, aceptado, nowIso],
  );
  return obtenerConsentimientoMarketing(db, phone);
}

/**
 * Envía una novedad promocional simulada al comprador (bandeja Novedades).
 * Exige consentimiento Ley 29733 activo, máximo 1 aviso/día y horario 09:00–21:00 Lima.
 */
export async function enviarNovedadMarketing(
  db: Base,
  params: { contacto: string; titulo: string; cuerpo: string; url?: string; ahora?: Date },
) {
  const phone = normalizarCelular(params.contacto);
  if (!phone) throw new PurchaseError(400, "DATOS_INVALIDOS", "Teléfono requerido.");
  const ahora = params.ahora ?? ahoraLima();

  const consent = await obtenerConsentimientoMarketing(db, phone);
  if (!consent.aceptado) {
    throw new PurchaseError(403, "SIN_CONSENTIMIENTO", "El comprador no otorgó consentimiento para avisos promocionales.");
  }

  const hora = Number(horaLimaStr(ahora).split(":")[0]);
  if (hora < 9 || hora >= 21) {
    throw new PurchaseError(409, "HORARIO_NO_PERMITIDO", "No se envían avisos promocionales entre las 21:00 y las 09:00.");
  }

  const hoy = fechaLimaStr(ahora);
  const { rows: [cnt] } = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM marketing_news WHERE buyer_phone=$1 AND sent_date=$2::date",
    [phone, hoy],
  );
  if ((cnt?.n ?? 0) >= 1) {
    throw new PurchaseError(429, "LIMITE_DIARIO_NOVEDADES", "Máximo 1 aviso promocional por día.");
  }

  const titulo = params.titulo.trim().slice(0, 100);
  const cuerpo = params.cuerpo.trim().slice(0, 260);
  const url = (params.url ?? "/").trim() || "/";
  if (!titulo || !cuerpo) throw new PurchaseError(400, "DATOS_INVALIDOS", "Título y cuerpo obligatorios.");

  const { rows: [ins] } = await db.query<{ id: string }>(
    `INSERT INTO marketing_news(buyer_phone, title, body, target_url, sent_date, created_at)
     VALUES($1,$2,$3,$4,$5::date,$6::timestamptz) RETURNING id`,
    [phone, titulo, cuerpo, url, hoy, ahora.toISOString()],
  );
  return { id: ins.id, enviado: true, proveedor: "simulado" };
}

export async function listarNovedadesComprador(db: Base, contacto: string) {
  const phone = normalizarCelular(contacto);
  if (!phone) return [];
  const { rows } = await db.query(
    `SELECT id, title AS titulo, body AS cuerpo, target_url AS url, read_at AS "leidoEn",
            sent_date::text AS fecha, created_at AS "creadoEn"
       FROM marketing_news WHERE buyer_phone=$1 ORDER BY created_at DESC LIMIT 30`,
    [phone],
  );
  return rows;
}

export async function marcarNovedadLeida(db: Base, contacto: string, id: string) {
  const phone = normalizarCelular(contacto);
  if (!phone) return { ok: false };
  await db.query("UPDATE marketing_news SET read_at=now() WHERE id=$1 AND buyer_phone=$2 AND read_at IS NULL", [id, phone]);
  return { ok: true };
}
