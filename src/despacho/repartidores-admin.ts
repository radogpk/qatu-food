import type { Pool } from "pg";
import { PurchaseError, transaction } from "../compra-servidor/validacion.ts";
import { auditar, type Administrador } from "../admin/administracion.ts";
import { ErrorGestion } from "../gestion/sesion.ts";
import { barrerOfertas } from "./asignacion.ts";
import { accionRepartidor, altaRepartidor, cuadreDelDia, listarRepartidores } from "./repartidores.ts";

// 029 · La administración ve a todos los repartidores, da de alta, suspende o da de baja, y revisa el cuadre por repartidor.
// Cada acción queda en la auditoría de administración (sin celular ni documento).
const traducir = async <T>(op: () => Promise<T>) => {
  try { return await op(); } catch (e) {
    if (e instanceof PurchaseError) throw new ErrorGestion(e.status, e.message, e.code);
    throw e;
  }
};

export async function repartidoresAdmin(pool: Pool, fecha: string | null) {
  return traducir(async () => {
    await barrerOfertas(pool);
    const [lista, cuadre, operadores, alertas] = await Promise.all([
      listarRepartidores(pool, null), cuadreDelDia(pool, null, null, fecha),
      pool.query(`SELECT id, login, active AS activo, on_shift AS "enTurno", offer_seconds AS "plazoS" FROM delivery_carriers ORDER BY id`),
      pool.query(`SELECT 'viaje' AS tipo, o.reference AS referencia, t.carrier_id AS operador, m.name AS comercio, t.unassigned_since AS desde
          FROM delivery_trips t JOIN orders o ON o.id=t.order_id JOIN branches b ON b.id=o.branch_id JOIN merchants m ON m.id=b.merchant_id
          WHERE t.state='solicitado' AND t.unassigned_since IS NOT NULL
        UNION ALL SELECT 'envio', p.reference, p.carrier_id, 'Envío punto a punto', p.unassigned_since FROM parcels p
          WHERE p.state='solicitado' AND p.unassigned_since IS NOT NULL ORDER BY desde LIMIT 50`)]);
    return { ...lista, cuadre, operadores: operadores.rows, sinRepartidor: alertas.rows };
  });
}

export async function altaRepartidorAdmin(pool: Pool, admin: Administrador, datos: Record<string, unknown>) {
  return traducir(async () => {
    const operador = typeof datos.operador === "string" ? datos.operador : "";
    const r = await altaRepartidor(pool, operador, "admin:" + admin.login, datos);
    await transaction(pool, c => auditar(c, admin, "alta_repartidor", "repartidor", r.id, null, null, { operador, usuario: r.usuario }));
    return r;
  });
}

export async function accionRepartidorAdmin(pool: Pool, admin: Administrador, riderId: string, datos: Record<string, unknown>) {
  return traducir(async () => {
    const r = await accionRepartidor(pool, null, "admin:" + admin.login, riderId, datos);
    await transaction(pool, c => auditar(c, admin, String(datos.accion) + "_repartidor", "repartidor", riderId, null, null,
      { accion: datos.accion, capacidad: datos.capacidad ?? null, zona: datos.zona ?? null }, typeof datos.motivo === "string" ? datos.motivo : null));
    return r;
  });
}
