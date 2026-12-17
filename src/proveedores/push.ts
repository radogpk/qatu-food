import type { Pool } from "pg";
import { ErrorGestion } from "../gestion/sesion";
import { nombreProveedor } from "./proveedores";

// 024 · Notificaciones push simuladas. El seguimiento registra un dispositivo para su pedido; un disparador de la base
// (026-proveedores.sql) deja un mensaje por dispositivo en `push_simulado` cuando cambia el estado del pedido o de su pago.
const MAX_DISPOSITIVOS = 3;
const TOKEN = /^[A-Za-z0-9:_-]{20,200}$/;
const PLATAFORMAS = ["android", "ios", "web"] as const;

export async function registrarDispositivo(pool: Pool, huellaSeguimiento: string, datos: Record<string, unknown>) {
  if (nombreProveedor("push") === "ninguno") {
    return { registrado: false, desactivado: true };
  }
  const dispositivo = datos.dispositivo, plataforma = datos.plataforma ?? "android";
  if (typeof dispositivo !== "string" || !TOKEN.test(dispositivo)) throw new ErrorGestion(400, "Identificador de dispositivo inválido.");
  if (typeof plataforma !== "string" || !(PLATAFORMAS as readonly string[]).includes(plataforma)) throw new ErrorGestion(400, "Plataforma inválida.");
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const { rows: [o] } = await db.query<{ id: string }>("SELECT id FROM orders WHERE tracking_hash=$1 FOR UPDATE", [huellaSeguimiento]);
    if (!o) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
    const { rows: [ya] } = await db.query("SELECT 1 FROM push_devices WHERE order_id=$1 AND device_token=$2", [o.id, dispositivo]);
    if (!ya) {
      const { rows: [{ n }] } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM push_devices WHERE order_id=$1", [o.id]);
      if (n >= MAX_DISPOSITIVOS) throw new ErrorGestion(409, "Este pedido ya avisa a 3 dispositivos.", "DEMASIADOS_DISPOSITIVOS");
      await db.query("INSERT INTO push_devices(order_id, device_token, platform) VALUES($1,$2,$3)", [o.id, dispositivo, plataforma]);
    }
    await db.query("COMMIT");
    return { registrado: true };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
}

/** Bandeja de administración: lo que se habría enviado. El identificador del dispositivo se muestra recortado. */
export async function bandejaPush(pool: Pool, limite = 50) {
  const { rows } = await pool.query<{ id: string; dispositivo: string; plataforma: string; titulo: string; cuerpo: string; creadoEn: Date }>(
    `SELECT p.id::text, d.device_token AS dispositivo, d.platform AS plataforma, p.titulo, p.cuerpo, p.creado_en AS "creadoEn"
     FROM push_simulado p JOIN push_devices d ON d.id=p.device_id ORDER BY p.id DESC LIMIT $1`, [limite]);
  return rows.map(r => ({ ...r, dispositivo: r.dispositivo.slice(0, 6) + "…" + r.dispositivo.slice(-4) }));
}
