import { getPool } from "../lib/db";
import type { Personal } from "./modelo";

export type AvisoGestion = {
  referencia: string;
  estado: "recibido" | "confirmado";
  modo: "recojo" | "delivery";
  fecha: string;
  cantidadProductos: number;
};

/**
 * Pedidos de la sede que esperan acción del rol: por aceptar (gestión) o por preparar (cocina).
 * Solo proyecta datos operativos: nunca importes, comprador ni contacto.
 */
export async function avisosGestion(personal: Personal): Promise<{ porAtender: AvisoGestion[] }> {
  const estado = personal.rol === "cocina" ? "confirmado" : "recibido";
  const { rows } = await getPool().query<AvisoGestion>(`
    SELECT o.reference AS referencia, o.status AS estado,
      CASE WHEN t.order_id IS NULL THEN 'recojo' ELSE 'delivery' END AS modo,
      to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS fecha,
      CASE WHEN o.external_summary <> '' THEN 1
        ELSE (SELECT COALESCE(sum(i.quantity),0)::int FROM order_items i WHERE i.order_id = o.id) END AS "cantidadProductos"
    FROM orders o LEFT JOIN delivery_trips t ON t.order_id = o.id
    WHERE o.branch_id = $1 AND o.status = $2
    ORDER BY o.created_at DESC, o.reference
    LIMIT 100`, [personal.sede, estado]);
  return { porAtender: rows };
}
