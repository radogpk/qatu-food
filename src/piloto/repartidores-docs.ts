import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { env } from "../lib/entorno.ts";

type Base = Pool | PoolClient;
export type TipoDocRepartidor = "dni" | "licencia" | "soat" | "tarjeta_propiedad" | "foto";

const TIPOS_VALIDOS = new Set<TipoDocRepartidor>(["dni", "licencia", "soat", "tarjeta_propiedad", "foto"]);
const VEHICULOS_SIN_MOTOR = new Set(["bicicleta", "a_pie"]);

export function claveCifrado(override?: string): Buffer {
  const raw = (override ?? env("CLAVE_DOCUMENTOS") ?? "").trim();
  if (process.env.NODE_ENV === "production" && !override) {
    if (raw.length < 32) {
      throw new PurchaseError(500, "CLAVE_DOCUMENTOS_FALTANTE", "Falta QATU_CLAVE_DOCUMENTOS (>= 32 caracteres) en producción.");
    }
    return createHash("sha256").update(raw).digest();
  }
  if (!raw) {
    console.warn(JSON.stringify({ nivel: "warn", evento: "clave_documentos_local_temporal" }));
    return createHash("sha256").update("qatu-clave-documentos-dev-solo-local").digest();
  }
  return createHash("sha256").update(raw).digest();
}

export function cifrarBuffer(plano: Buffer, claveOverride?: string): { cifrado: Buffer; iv: Buffer; tag: Buffer } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", claveCifrado(claveOverride), iv);
  const cifrado = Buffer.concat([cipher.update(plano), cipher.final()]);
  return { cifrado, iv, tag: cipher.getAuthTag() };
}

export function descifrarBuffer(cifrado: Buffer, iv: Buffer, tag: Buffer, claveOverride?: string): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", claveCifrado(claveOverride), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]);
}

export async function subirDocumentoRepartidor(
  db: Base,
  riderId: string,
  tipo: string,
  archivo: Buffer,
) {
  if (!TIPOS_VALIDOS.has(tipo as TipoDocRepartidor)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Tipo de documento no válido.");
  }
  if (!archivo?.length || archivo.length > 5 * 1024 * 1024) {
    throw new PurchaseError(400, "ARCHIVO_INVALIDO", "El documento debe pesar hasta 5 MB.");
  }
  let webp: Buffer;
  try {
    const { default: sharp } = await import("sharp");
    webp = await sharp(archivo)
      .rotate()
      .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new PurchaseError(400, "IMAGEN_INVALIDA", "No se pudo procesar la imagen del documento.");
  }
  const { cifrado, iv, tag } = cifrarBuffer(webp);
  const { rows: [doc] } = await db.query<{ id: string }>(
    `INSERT INTO driver_documents(rider_id, doc_type, mime_type, encrypted_blob, iv, auth_tag, key_version, status, delete_after)
     VALUES($1, $2, 'image/webp', $3, $4, $5, 1, 'pendiente', NULL)
     ON CONFLICT (rider_id, doc_type) DO UPDATE SET
       encrypted_blob=EXCLUDED.encrypted_blob, iv=EXCLUDED.iv, auth_tag=EXCLUDED.auth_tag,
       key_version=1, status='pendiente', review_note=NULL, delete_after=NULL, created_at=now()
     RETURNING id`,
    [riderId, tipo, cifrado, iv, tag],
  );
  await db.query("UPDATE delivery_riders SET docs_status='pendiente', docs_review_note=NULL WHERE id=$1", [riderId]);
  return { id: doc.id, tipo, estado: "pendiente" };
}

export async function leerDocumentoRepartidor(db: Base, docId: string, adminLogin = "sistema") {
  const { rows: [r] } = await db.query<{
    id: string;
    rider_id: string;
    doc_type: string;
    mime_type: string;
    encrypted_blob: Buffer;
    iv: Buffer;
    auth_tag: Buffer;
  }>("SELECT id, rider_id, doc_type, mime_type, encrypted_blob, iv, auth_tag FROM driver_documents WHERE id=$1", [docId]);
  if (!r) throw new PurchaseError(404, "NO_ENCONTRADO", "Documento no encontrado.");
  const buffer = descifrarBuffer(r.encrypted_blob, r.iv, r.auth_tag);
  await db.query(
    `INSERT INTO admin_audit(actor, accion, entidad, entidad_id, despues)
     VALUES($1, 'leer_documento_repartidor', 'documento', $2, $3::jsonb)`,
    [adminLogin, r.id, JSON.stringify({ riderId: r.rider_id, tipo: r.doc_type })],
  );
  return { id: r.id, riderId: r.rider_id, tipo: r.doc_type, mimeType: r.mime_type, buffer };
}

export async function listarDocumentosAdmin(db: Base) {
  const { rows } = await db.query(
    `SELECT r.id AS "riderId", r.name AS nombre, r.login, r.vehicle AS vehiculo,
            r.docs_status AS "estadoDocs", r.docs_review_note AS motivo,
            r.training_completed AS "capacitacionCompleta",
            coalesce((
              SELECT json_agg(json_build_object('id', d.id, 'tipo', d.doc_type, 'estado', d.status, 'creadoEn', d.created_at::text) ORDER BY d.doc_type)
              FROM driver_documents d WHERE d.rider_id = r.id
            ), '[]'::json) AS documentos
       FROM delivery_riders r
      ORDER BY (r.docs_status='pendiente') DESC, r.created_at DESC LIMIT 50`,
  );
  return rows;
}

export async function revisarDocumentosRepartidor(
  db: Base,
  riderId: string,
  decision: "aprobado" | "rechazado",
  motivo?: string,
  adminLogin = "admin",
) {
  const nota = String(motivo ?? "").trim();
  if (decision === "rechazado" && nota.length < 4) {
    throw new PurchaseError(400, "MOTIVO_REQUERIDO", "Indica el motivo del rechazo.");
  }
  const { rows: [rider] } = await db.query<{ vehicle: string }>(
    "SELECT vehicle FROM delivery_riders WHERE id=$1",
    [riderId],
  );
  if (!rider) throw new PurchaseError(404, "NO_ENCONTRADO", "Repartidor no encontrado.");

  if (decision === "aprobado") {
    const requeridos: TipoDocRepartidor[] = VEHICULOS_SIN_MOTOR.has(rider.vehicle)
      ? ["dni", "foto"]
      : ["dni", "foto", "licencia", "soat", "tarjeta_propiedad"];
    const { rows: docs } = await db.query<{ doc_type: string }>(
      "SELECT doc_type FROM driver_documents WHERE rider_id=$1",
      [riderId],
    );
    const presentes = new Set(docs.map(d => d.doc_type));
    const faltantes = requeridos.filter(req => !presentes.has(req));
    if (faltantes.length > 0) {
      throw new PurchaseError(409, "DOCUMENTOS_INCOMPLETOS", `Faltan documentos obligatorios: ${faltantes.join(", ")}.`);
    }
    await db.query("UPDATE driver_documents SET status='aprobado', review_note=NULL, delete_after=NULL WHERE rider_id=$1", [riderId]);
    await db.query("UPDATE delivery_riders SET docs_status='aprobado', docs_review_note=NULL, docs_reviewed_at=now() WHERE id=$1", [riderId]);
  } else {
    await db.query(
      "UPDATE driver_documents SET status='rechazado', review_note=$2, delete_after=now() + interval '30 days' WHERE rider_id=$1",
      [riderId, nota],
    );
    await db.query(
      "UPDATE delivery_riders SET docs_status='rechazado', docs_review_note=$2, docs_reviewed_at=now() WHERE id=$1",
      [riderId, nota],
    );
  }
  await db.query(
    `INSERT INTO admin_audit(actor, accion, entidad, entidad_id, motivo, despues)
     VALUES($1, $2, 'repartidor', $3, $4, $5::jsonb)`,
    [
      adminLogin,
      decision === "aprobado" ? "aprobar_documentos" : "rechazar_documentos",
      riderId,
      nota || null,
      JSON.stringify({ decision }),
    ],
  );
  return { riderId, estado: decision };
}

export async function actualizarCapacitacionRepartidor(
  db: Base,
  riderId: string,
  checklist: { efectivo?: boolean; seguridad?: boolean; trato?: boolean },
) {
  const completo = Boolean(checklist.efectivo && checklist.seguridad && checklist.trato);
  await db.query(
    `UPDATE delivery_riders SET training_checklist=$2::jsonb, training_completed=$3 WHERE id=$1`,
    [riderId, JSON.stringify({ efectivo: !!checklist.efectivo, seguridad: !!checklist.seguridad, trato: !!checklist.trato }), completo],
  );
  return { riderId, capacitacionCompleta: completo };
}

export async function depurarDocumentosRechazadosVencidos(db: Base): Promise<number> {
  const r = await db.query("DELETE FROM driver_documents WHERE delete_after <= now()");
  return r.rowCount ?? 0;
}
