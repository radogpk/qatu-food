import type { PoolClient, Pool } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";

// 030 · Horario nocturno sin efectivo del operador (medida de seguridad de las grandes apps): en ese horario el pedido o el
// Envío con reparto se paga con Yape o Plin. Lo decide el operador; desactivado si no fija horario.
export async function exigirEfectivoPermitido(db: Pool | PoolClient, carrierId: string, medioPago: string, fecha: Date = ahoraLima()) {
  if (medioPago !== "efectivo") return;
  const { rows: [r] } = await db.query<{ no: boolean; desde: string | null; hasta: string | null }>(
    `SELECT CASE
        WHEN cash_night_from IS NULL THEN false
        WHEN cash_night_from <= cash_night_to THEN ($2::timestamptz AT TIME ZONE 'America/Lima')::time >= cash_night_from AND ($2::timestamptz AT TIME ZONE 'America/Lima')::time < cash_night_to
        ELSE ($2::timestamptz AT TIME ZONE 'America/Lima')::time >= cash_night_from OR ($2::timestamptz AT TIME ZONE 'America/Lima')::time < cash_night_to
      END AS no,
      to_char(cash_night_from,'HH24:MI') AS desde, to_char(cash_night_to,'HH24:MI') AS hasta
     FROM delivery_carriers WHERE id=$1`, [carrierId, fecha.toISOString()]);
  if (r?.no) throw new PurchaseError(409, "EFECTIVO_NOCTURNO",
    `Por seguridad, de ${r.desde} a ${r.hasta} el reparto no recibe efectivo. Paga con Yape o Plin.`);
}
