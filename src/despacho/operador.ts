import { createHash,randomBytes,scrypt,timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { PurchaseError,texto,transaction } from "../compra-servidor/validacion.ts";
import { sumarSelloAlEntregar } from "../marketing/fidelizacion.ts";
import { liberarPresupuestosPedido } from "../marketing/promociones.ts";
import { premiarReferidoAlEntregar, revertirReferidoPorDevolucion } from "../marketing/referidos.ts";
import { retirarOfertas } from "./asignacion.ts";

/** 029 · Quien usa el portal: el despachador del operador (usuario del aliado) o uno de sus repartidores. */
export type SesionReparto = { id:string; login:string; rol:"despachador"|"repartidor"; riderId:string|null; nombre:string; debeCambiarClave:boolean };

const derivar=promisify(scrypt);
const huella=(s:string)=>createHash("sha256").update(s).digest("hex");
export async function autenticarOperador(pool: Pool,usuario: unknown,clave: unknown) {
  const login=texto(usuario,"el usuario",128), password=texto(clave,"la contraseña",256);
  // El usuario es único entre despachadores y repartidores (se comprueba al dar de alta).
  const row=(await pool.query(`SELECT id,password_hash,NULL::text AS rider FROM delivery_carriers WHERE login=$1 AND active
    UNION ALL SELECT r.carrier_id,r.password_hash,r.id FROM delivery_riders r JOIN delivery_carriers a ON a.id=r.carrier_id
      WHERE r.login=$1 AND r.status='activo' AND a.active LIMIT 1`,[login])).rows[0];
  const [,sal,digest]=(row?.password_hash ?? "scrypt:0000000000000000:"+"0".repeat(128)).split(":");
  const candidate=await derivar(password,sal,64) as Buffer;
  if (!timingSafeEqual(candidate,Buffer.from(digest,"hex")) || !row) throw new PurchaseError(401,"ACCESO_DENEGADO","Revisa tu usuario de operador y contraseña.");
  const token=randomBytes(32).toString("hex");
  await pool.query("INSERT INTO delivery_sessions(token_hash,carrier_id,rider_id,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",[huella(token),row.id,row.rider]);
  return token;
}
export async function sesionOperador(pool: Pool,token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new PurchaseError(401,"SESION_REQUERIDA","Inicia sesión como aliado.");
  const r=await pool.query(`SELECT a.id, coalesce(r.login,a.login) AS login, CASE WHEN s.rider_id IS NULL THEN 'despachador' ELSE 'repartidor' END AS rol,
      s.rider_id AS "riderId", coalesce(r.name,'Despacho') AS nombre, coalesce(r.must_change_password,false) AS "debeCambiarClave"
    FROM delivery_sessions s JOIN delivery_carriers a ON a.id=s.carrier_id LEFT JOIN delivery_riders r ON r.id=s.rider_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active AND (s.rider_id IS NULL OR r.status='activo')`,[huella(token)]);
  if (!r.rowCount) throw new PurchaseError(401,"SESION_REQUERIDA","Inicia sesión como aliado.");
  return r.rows[0] as SesionReparto;
}
export async function salirOperador(pool: Pool,token: string) {
  await pool.query("DELETE FROM delivery_sessions WHERE token_hash=$1",[huella(token)]);
}
export async function viajesOperador(pool: Pool,carrierId: string,riderId: string|null=null) {
  const q=await pool.query(`SELECT o.reference AS referencia,o.branch_id AS sede,m.name AS comercio,o.origin AS origen,
    t.state AS estado,o.status AS "estadoPedido",to_char(t.service_date,'YYYY-MM-DD') AS fecha,t.zone AS zona,t.slot AS franja,
    (t.service_date+t.slot_start) AT TIME ZONE 'America/Lima' AS "inicioRetiro",
    now() >= ((t.service_date+t.slot_start) AT TIME ZONE 'America/Lima') AS "puedeRetirarAhora",
    CASE WHEN t.state IN ('aceptado','retirado') THEN t.destination END AS direccion,
    CASE WHEN t.state IN ('aceptado','retirado') AND t.dest_lat IS NOT NULL THEN jsonb_build_object('lat',t.dest_lat::float8,'lng',t.dest_lng::float8) END AS "destinoPunto",
    CASE WHEN t.state IN ('aceptado','retirado') THEN o.buyer_name END AS comprador,
    CASE WHEN t.state IN ('aceptado','retirado') THEN o.buyer_contact END AS contacto, o.pickup_address AS recojo,
    (o.total_cents::bigint+t.fee_cents)::float8 AS "totalCentimos",
    o.payment_method AS "medioPago", o.cash_tendered_cents AS "pagaConCentimos", o.payment_state AS "estadoPago",
    t.carrier_cents AS "gananciaCentimos", t.created_at AS "solicitadoEn",
    CASE WHEN b.lat IS NOT NULL THEN jsonb_build_object('lat',b.lat::float8,'lng',b.lng::float8) END AS "recojoPunto",
    CASE WHEN o.cash_tendered_cents IS NULL THEN NULL ELSE (o.cash_tendered_cents - (o.total_cents + t.fee_cents))::int END AS "vueltoCentimos",
    t.rider_id AS repartidor, r.name AS "repartidorNombre", t.unassigned_since AS "sinRepartidorDesde",
    (SELECT f.rider_id FROM delivery_offers f WHERE f.order_id=t.order_id AND f.state='pendiente') AS "ofrecidoA"
    FROM delivery_trips t JOIN orders o ON o.id=t.order_id JOIN branches b ON b.id=o.branch_id
    JOIN merchants m ON m.id=b.merchant_id LEFT JOIN delivery_riders r ON r.id=t.rider_id
    WHERE t.carrier_id=$1 AND ($2::text IS NULL OR t.rider_id=$2) ORDER BY t.created_at DESC,o.reference LIMIT 200`,[carrierId,riderId]);
  return {viajes:q.rows};
}
const destinos:Record<string,string[]> = {
  solicitado:["aceptado","rechazado"], aceptado:["retirado","incidencia"], retirado:["entregado","incidencia"]
};
export async function actuarOperador(pool: Pool,carrierId: string,ref: string,datos: Record<string,unknown>,riderId: string|null=null) {
  const estado=texto(datos.estado,"la acción",30), intento=texto(datos.intento,"el identificador de intento",128);
  const necesitaMotivo=estado==="rechazado" || estado==="incidencia";
  const motivo=necesitaMotivo ? texto(datos.motivo,"el motivo",300) : "";
  return transaction(pool,async client=>{
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[carrierId,intento]);
    const previo=(await client.query("SELECT reference,state,reason FROM delivery_attempts WHERE carrier_id=$1 AND attempt=$2",[carrierId,intento])).rows[0];
    if (previo) {
      if (previo.reference!==ref || previo.state!==estado || previo.reason!==motivo) throw new PurchaseError(409,"INTENTO_DISTINTO","Este intento ya se utilizó con otros datos.");
      return {referencia:ref,estado};
    }
    // La gestión del comercio toma primero el pedido. El aliado usa el mismo orden de bloqueo.
    const pedido=(await client.query(`SELECT o.id,o.status FROM orders o JOIN delivery_trips t ON t.order_id=o.id
      WHERE o.reference=$1 AND t.carrier_id=$2 FOR UPDATE OF o`,[ref,carrierId])).rows[0];
    if (!pedido) throw new PurchaseError(404,"VIAJE_DESCONOCIDO","El viaje no pertenece a este aliado.");
    const viaje=(await client.query(`SELECT state, clock_timestamp() >= ((service_date+slot_start) AT TIME ZONE 'America/Lima')
      AS "horaHabilitada" FROM delivery_trips WHERE order_id=$1 FOR UPDATE`,[pedido.id])).rows[0];
    if (!destinos[viaje.state]?.includes(estado)) throw new PurchaseError(409,"ESTADO_INVALIDO","El viaje ya no admite esta acción.");
    // 029 · El repartidor solo mueve sus propios viajes; aceptar o rechazar lo hace con la oferta.
    if (riderId) {
      const suyo=(await client.query("SELECT rider_id FROM delivery_trips WHERE order_id=$1",[pedido.id])).rows[0];
      if (suyo.rider_id!==riderId) throw new PurchaseError(404,"VIAJE_DESCONOCIDO","Este viaje no está asignado a ti.");
      if (viaje.state==="solicitado") throw new PurchaseError(409,"ESTADO_INVALIDO","Responde la oferta para tomar el viaje.");
      // 030 · El repartidor no cancela pedidos: antes del recojo suelta el viaje; después, el despachador reasigna (incidencia).
      if (estado==="incidencia") throw new PurchaseError(403,"INCIDENCIA_DEL_DESPACHO","Avisa a tu despachador: él registra la incidencia y reasigna el pedido.");
    }
    if (estado==="retirado" && pedido.status!=="listo") throw new PurchaseError(409,"FALTA_PREPARAR","El comercio debe marcar el pedido listo antes del retiro.");
    if (estado==="retirado" && !viaje.horaHabilitada) {
      throw new PurchaseError(409,"FRANJA_FUTURA","Espera el inicio de la franja reservada para retirar el pedido.");
    }
    await client.query(`UPDATE delivery_trips SET state=$2,
      picked_up_at=CASE WHEN $2='retirado' THEN clock_timestamp() ELSE picked_up_at END,
      delivered_at=CASE WHEN $2='entregado' THEN clock_timestamp() ELSE delivered_at END WHERE order_id=$1`,[pedido.id,estado]);
    await client.query("INSERT INTO delivery_events(order_id,state,actor,reason) VALUES($1,$2,$3,$4)",[pedido.id,estado,riderId ?? carrierId,motivo||null]);
    if (viaje.state==="solicitado") await retirarOfertas(client,{tipo:"viaje",id:pedido.id},estado==="aceptado" ? "Lo tomó el despachador" : "Rechazado por el despachador");
    if (estado==="entregado" || necesitaMotivo) {
      const final=estado==="entregado" ? estado : "cancelado";
      await client.query("UPDATE orders SET status=$2 WHERE id=$1",[pedido.id,final]);
      await client.query("INSERT INTO order_events(order_id,status,actor,reason) VALUES($1,$2,$3,$4)",[pedido.id,final,carrierId,motivo||null]);
    }
    if (estado==="entregado") {
      // 014: si el pago digital seguía pendiente, el aliado lo cobró en la puerta.
      await client.query("UPDATE payment_proofs SET decision='confirmado',decided_by=$2,decided_at=now() WHERE order_id=$1 AND decision IS NULL",[pedido.id,carrierId]);
      await client.query(`UPDATE orders SET payment_state='confirmado',payment_confirmed_at=clock_timestamp(),payment_confirmed_by=$2
        WHERE id=$1 AND payment_state IS NOT NULL AND payment_state<>'confirmado'`,[pedido.id,carrierId]);
      const { rows: [ordInfo] } = await client.query<{
        branch_id: string; buyer_contact: string; total_cents: number; stamp_discount_cents: number;
      }>("SELECT branch_id, buyer_contact, total_cents, stamp_discount_cents FROM orders WHERE id=$1", [pedido.id]);
      if (ordInfo) {
        await premiarReferidoAlEntregar(client, pedido.id);
        await sumarSelloAlEntregar(client, {
          branchId: ordInfo.branch_id,
          contacto: ordInfo.buyer_contact,
          totalProductosCentimos: ordInfo.total_cents,
          usoCanjeSello: (ordInfo.stamp_discount_cents ?? 0) > 0,
        });
      }
    } else if (necesitaMotivo) {
      await revertirReferidoPorDevolucion(client, pedido.id, motivo || "Cancelado en despacho");
      await liberarPresupuestosPedido(client, pedido.id, 1);
    }
    await client.query("INSERT INTO delivery_attempts(carrier_id,attempt,reference,state,reason) VALUES($1,$2,$3,$4,$5)",
      [carrierId,intento,ref,estado,motivo]);
    return {referencia:ref,estado};
  });
}

/** 028 · Turno del aliado: disponible o no, y lo hecho hoy (hora de Lima) en viajes de pedidos y Envíos. */
export async function turnoOperador(pool: Pool,carrierId: string) {
  const { rows: [a] } = await pool.query(`SELECT on_shift AS disponible, shift_changed_at AS desde FROM delivery_carriers WHERE id=$1`,[carrierId]);
  const { rows: [v] } = await pool.query(`SELECT count(*)::int AS viajes, coalesce(sum(t.carrier_cents),0)::int AS ganancia,
      coalesce(sum(CASE WHEN o.payment_method='efectivo' THEN o.total_cents+t.fee_cents ELSE 0 END),0)::int AS efectivo
    FROM delivery_trips t JOIN orders o ON o.id=t.order_id
    WHERE t.carrier_id=$1 AND t.state='entregado' AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=(now() AT TIME ZONE 'America/Lima')::date`,[carrierId]);
  const { rows: [e] } = await pool.query(`SELECT count(*)::int AS envios, coalesce(sum(carrier_cents),0)::int AS ganancia,
      coalesce(sum(CASE WHEN payment_method='efectivo' THEN fee_cents ELSE 0 END),0)::int AS efectivo
    FROM parcels WHERE carrier_id=$1 AND state='entregado' AND (delivered_at AT TIME ZONE 'America/Lima')::date=(now() AT TIME ZONE 'America/Lima')::date`,[carrierId]);
  return { disponible: a.disponible as boolean, desde: a.desde as string | null,
    hoy: { viajes: v.viajes as number, envios: e.envios as number, gananciaCentimos: (v.ganancia + e.ganancia) as number,
      efectivoCentimos: (v.efectivo + e.efectivo) as number } };
}
export async function cambiarTurno(pool: Pool,carrierId: string,datos: Record<string,unknown>) {
  if (typeof datos.disponible!=="boolean" || Object.keys(datos).some(k=>k!=="disponible")) throw new PurchaseError(400,"DATOS_INVALIDOS","Indica si estás disponible.");
  await transaction(pool,async client=>{
    const { rows: [a] } = await client.query("SELECT on_shift FROM delivery_carriers WHERE id=$1 FOR UPDATE",[carrierId]);
    if (a.on_shift===datos.disponible) return;
    await client.query("UPDATE delivery_carriers SET on_shift=$2, shift_changed_at=now() WHERE id=$1",[carrierId,datos.disponible]);
    await client.query("INSERT INTO delivery_shift_events(carrier_id,on_shift) VALUES($1,$2)",[carrierId,datos.disponible]);
  });
  return turnoOperador(pool,carrierId);
}
