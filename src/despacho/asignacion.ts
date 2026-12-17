import type { Pool, PoolClient } from "pg";
import { PurchaseError, texto, transaction } from "../compra-servidor/validacion.ts";
import { calcularRuta } from "../mapa/rutas.ts";
import { versionLegalActual } from "../piloto/legales.ts";

// 029 · Asignación automática de viajes y Envíos a los repartidores de un operador aliado.
// Un viaje se ofrece a UN repartidor a la vez con plazo de respuesta; si rechaza o vence, pasa al siguiente. Si nadie puede
// tomarlo, queda «sin repartidor» (alerta al despachador y al local) y el despachador puede asignarlo a mano.
// Garantías ante concurrencia: el viaje se bloquea con FOR UPDATE al ofrecer, aceptar o asignar; los índices únicos parciales
// impiden dos ofertas pendientes por viaje o por repartidor; y aceptar exige que el viaje siga sin repartidor.

export type Objetivo = { tipo: "viaje"; id: string } | { tipo: "envio"; id: string };
type Destino = { carrierId: string; estado: string; riderId: string | null; zona: string | null; lat: number | null; lng: number | null; efectivo: boolean };

/** 030 · Motivos para soltar un viaje antes del recojo o reasignarlo después (como en las grandes apps: lista cerrada). */
export const MOTIVOS_SOLTAR: Record<string, string> = {
  moto_averiada: "Vehículo averiado", accidente: "Accidente", demora_local: "Demora en el local", otro: "Otro motivo",
};
function motivoSoltar(datos: Record<string, unknown>) {
  const motivo = datos.motivo;
  if (typeof motivo !== "string" || !(motivo in MOTIVOS_SOLTAR)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige el motivo.");
  const nota = datos.nota == null || datos.nota === "" ? null : texto(datos.nota, "el detalle", 300);
  if (motivo === "otro" && !nota) throw new PurchaseError(400, "DATOS_INVALIDOS", "Cuenta brevemente qué pasó.");
  return { motivo, nota };
}

const ACTIVOS_VIAJE = "('aceptado','retirado')", ACTIVOS_ENVIO = "('aceptado','recogido')";
/** Viajes y envíos en curso de un repartidor (su carga). */
export const CARGA_SQL = (r: string) => `((SELECT count(*) FROM delivery_trips t WHERE t.rider_id=${r} AND t.state IN ${ACTIVOS_VIAJE})
  + (SELECT count(*) FROM parcels p WHERE p.rider_id=${r} AND p.state IN ${ACTIVOS_ENVIO}))::int`;

async function bloquear(client: PoolClient, o: Objetivo): Promise<Destino | null> {
  const { rows: [d] } = o.tipo === "viaje"
    ? await client.query(`SELECT t.carrier_id AS "carrierId", t.state AS estado, t.rider_id AS "riderId", t.zone AS zona,
        b.lat::float8 AS lat, b.lng::float8 AS lng, o.payment_method='efectivo' AS efectivo FROM delivery_trips t JOIN orders o ON o.id=t.order_id JOIN branches b ON b.id=o.branch_id
        WHERE t.order_id=$1 FOR UPDATE OF t`, [o.id])
    : await client.query(`SELECT carrier_id AS "carrierId", state AS estado, rider_id AS "riderId", NULL::text AS zona,
        origin_lat::float8 AS lat, origin_lng::float8 AS lng, payment_method='efectivo' AS efectivo FROM parcels WHERE id=$1 FOR UPDATE`, [o.id]);
  return d ?? null;
}
/**
 * Orden de bloqueo en todo el motor: viaje o envío → repartidor → oferta. Si aun así PostgreSQL aborta por interbloqueo
 * (40P01) o serialización (40001), la transacción completa se repite: todas las operaciones del motor son idempotentes.
 */
export async function conReintento<T>(pool: Pool, operacion: (client: PoolClient) => Promise<T>, intentos = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await transaction(pool, operacion); }
    catch (e) {
      const codigo = (e as { code?: string }).code;
      if (i >= intentos || (codigo !== "40P01" && codigo !== "40001")) throw e;
      await new Promise(r => setTimeout(r, 10 + Math.random() * 40 * i));
    }
  }
}
async function reintentar<T>(op: () => Promise<T>, intentos = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await op(); }
    catch (e) {
      const codigo = (e as { code?: string }).code;
      if (i >= intentos || (codigo !== "40P01" && codigo !== "40001")) throw e;
      await new Promise(r => setTimeout(r, 10 + Math.random() * 40 * i));
    }
  }
}
const tabla = (o: Objetivo) => o.tipo === "viaje" ? { t: "delivery_trips", k: "order_id" } : { t: "parcels", k: "id" };
const columnaOferta = (o: Objetivo) => o.tipo === "viaje" ? "order_id" : "parcel_id";

/** Ofrece el viaje o envío al repartidor más adecuado. Debe llamarse dentro de una transacción. */
export async function ofrecer(client: PoolClient, o: Objetivo): Promise<{ ofrecidoA?: string; sinRepartidor?: boolean; modo?: "operador" }> {
  const d = await bloquear(client, o);
  if (!d || d.estado !== "solicitado" || d.riderId) return {};
  const col = columnaOferta(o);
  const pendiente = await client.query(`SELECT 1 FROM delivery_offers WHERE ${col}=$1 AND state='pendiente'`, [o.id]);
  if (pendiente.rowCount) return {};
  const { rows: [{ total }] } = await client.query("SELECT count(*)::int AS total FROM delivery_riders WHERE carrier_id=$1 AND status='activo'", [d.carrierId]);
  // Un operador sin repartidores registrados sigue como antes: su despachador acepta los viajes.
  if (!total) return { modo: "operador" };
  // Orden: menor tiempo estimado de llegada al local por ruta de calles, luego su zona, menor carga y más tiempo esperando.
  const { rows: candidatos } = await client.query<{
    id: string; lastLat: number | null; lastLng: number | null; mismaZona: boolean; carga: number; esperaMs: number;
  }>(`
    WITH c AS (
      SELECT r.id, r.capacity, r.available_since, r.zone, ${CARGA_SQL("r.id")} AS carga,
        CASE WHEN r.last_lat IS NOT NULL AND r.last_seen_at > now() - interval '30 minutes' THEN r.last_lat::float8 END AS "lastLat",
        CASE WHEN r.last_lng IS NOT NULL AND r.last_seen_at > now() - interval '30 minutes' THEN r.last_lng::float8 END AS "lastLng"
      FROM delivery_riders r
      WHERE r.carrier_id=$1 AND r.status='activo' AND r.on_shift
        AND r.docs_status='aprobado' AND r.training_completed=true AND r.legal_version=$5
        AND NOT EXISTS (SELECT 1 FROM delivery_offers f WHERE f.rider_id=r.id AND f.state='pendiente')
        AND NOT EXISTS (SELECT 1 FROM delivery_offers f WHERE f.rider_id=r.id AND f.${col}=$3::uuid AND f.state IN ('rechazada','vencida','retirada'))
        AND NOT EXISTS (SELECT 1 FROM delivery_rider_releases x WHERE x.rider_id=r.id AND x.${col}=$3::uuid)
        AND (NOT $4::boolean OR (SELECT a.cash_limit_cents FROM delivery_carriers a WHERE a.id=r.carrier_id) IS NULL
          OR rider_saldo_efectivo(r.id) < (SELECT a.cash_limit_cents FROM delivery_carriers a WHERE a.id=r.carrier_id)))
    SELECT id, "lastLat", "lastLng", (zone IS NOT DISTINCT FROM $2) AS "mismaZona", carga,
      coalesce(extract(epoch FROM available_since), 0)::float8 AS "esperaMs"
    FROM c WHERE carga < capacity`,
    [d.carrierId, d.zona, o.id, d.efectivo, versionLegalActual()]);
  const destinoLocal = d.lat !== null && d.lng !== null ? { lat: d.lat, lng: d.lng } : null;
  const ordenados = candidatos.map(c => {
    const tiempoS = destinoLocal && c.lastLat !== null && c.lastLng !== null
      ? calcularRuta({ lat: c.lastLat, lng: c.lastLng }, destinoLocal).duracionS
      : Infinity;
    return { ...c, tiempoS };
  }).sort((a, b) =>
    a.tiempoS - b.tiempoS ||
    Number(b.mismaZona) - Number(a.mismaZona) ||
    a.carga - b.carga ||
    a.esperaMs - b.esperaMs ||
    a.id.localeCompare(b.id));
  const { rows: [{ segundos }] } = await client.query("SELECT offer_seconds AS segundos FROM delivery_carriers WHERE id=$1", [d.carrierId]);
  for (const { id } of ordenados) {
    // Otro proceso pudo ofrecerle algo en este instante: el índice único lo impide y se prueba con el siguiente.
    await client.query("SAVEPOINT oferta");
    try {
      await client.query(`INSERT INTO delivery_offers(carrier_id,rider_id,${col},expires_at)
        VALUES($1,$2,$3,clock_timestamp() + make_interval(secs => $4))`, [d.carrierId, id, o.id, segundos]);
      await client.query("RELEASE SAVEPOINT oferta");
      const { t, k } = tabla(o);
      await client.query(`UPDATE ${t} SET unassigned_since=NULL WHERE ${k}=$1`, [o.id]);
      return { ofrecidoA: id };
    } catch (e) {
      await client.query("ROLLBACK TO SAVEPOINT oferta");
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  const { t, k } = tabla(o);
  await client.query(`UPDATE ${t} SET unassigned_since=coalesce(unassigned_since, clock_timestamp()) WHERE ${k}=$1`, [o.id]);
  return { sinRepartidor: true };
}

/** Retira las ofertas pendientes de un viaje o envío (lo tomó el despachador, se canceló o se asignó a mano). */
export async function retirarOfertas(client: PoolClient, o: Objetivo, motivo: string) {
  await client.query(`UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason=$2
    WHERE ${columnaOferta(o)}=$1 AND state='pendiente'`, [o.id, motivo]);
}

/**
 * Barrido: vence las ofertas cuyo plazo pasó y vuelve a ofrecer lo que sigue sin repartidor (también cuando alguien se puso
 * disponible). Se ejecuta en las consultas del portal, de la gestión y de la administración; es idempotente.
 */
export async function barrerOfertas(pool: Pool, carrierId?: string) {
  await reintentar(() => pool.query(`UPDATE delivery_offers f SET state='retirada', responded_at=clock_timestamp(), reason='Ya no está disponible'
    WHERE f.state='pendiente' AND ($1::text IS NULL OR f.carrier_id=$1) AND (
      EXISTS (SELECT 1 FROM delivery_trips t WHERE t.order_id=f.order_id AND (t.state<>'solicitado' OR t.rider_id IS NOT NULL))
      OR EXISTS (SELECT 1 FROM parcels p WHERE p.id=f.parcel_id AND (p.state<>'solicitado' OR p.rider_id IS NOT NULL)))`, [carrierId ?? null]));
  const vencidas = await reintentar(() => pool.query(`UPDATE delivery_offers SET state='vencida', responded_at=clock_timestamp(), reason='Sin respuesta en el plazo'
    WHERE state='pendiente' AND expires_at <= clock_timestamp() AND ($1::text IS NULL OR carrier_id=$1)
    RETURNING order_id, parcel_id`, [carrierId ?? null]));
  const { rows: pendientes } = await pool.query(`SELECT tipo, id FROM (
    SELECT 'viaje' AS tipo, t.order_id::text AS id, t.released_at AS soltado, t.created_at AS creado FROM delivery_trips t
      WHERE t.state='solicitado' AND t.rider_id IS NULL AND ($1::text IS NULL OR t.carrier_id=$1)
        AND NOT EXISTS (SELECT 1 FROM delivery_offers f WHERE f.order_id=t.order_id AND f.state='pendiente')
        AND EXISTS (SELECT 1 FROM delivery_riders r WHERE r.carrier_id=t.carrier_id AND r.status='activo')
    UNION ALL
    SELECT 'envio', p.id::text, p.released_at, p.created_at FROM parcels p
      WHERE p.state='solicitado' AND p.rider_id IS NULL AND ($1::text IS NULL OR p.carrier_id=$1)
        AND NOT EXISTS (SELECT 1 FROM delivery_offers f WHERE f.parcel_id=p.id AND f.state='pendiente')
        AND EXISTS (SELECT 1 FROM delivery_riders r WHERE r.carrier_id=p.carrier_id AND r.status='activo')
    ) x ORDER BY (soltado IS NULL), soltado, creado LIMIT 50`, [carrierId ?? null]);
  let ofrecidas = 0;
  for (const o of pendientes as Objetivo[]) {
    const r = await conReintento(pool, client => ofrecer(client, o));
    if (r.ofrecidoA) ofrecidas++;
  }
  return { vencidas: vencidas.rowCount ?? 0, ofrecidas };
}

/** Ofertas pendientes de un repartidor, con lo que necesita para decidir (sin datos del comprador). */
export async function ofertasRepartidor(pool: Pool, riderId: string) {
  const { rows } = await pool.query(`
    SELECT f.id::text AS id, 'viaje' AS tipo, o.reference AS referencia, m.name AS comercio, o.pickup_address AS recojo, t.zone AS zona,
      t.slot AS franja, t.carrier_cents AS "gananciaCentimos", t.distance_m AS "distanciaM",
      (o.total_cents::bigint + t.fee_cents)::int AS "cobrarCentimos", o.payment_method AS "medioPago", o.payment_state AS "estadoPago",
      f.expires_at AS "venceEn", greatest(0, ceil(extract(epoch FROM f.expires_at - clock_timestamp())))::int AS "restanS",
      extract(epoch FROM f.expires_at - f.offered_at)::int AS "plazoS"
    FROM delivery_offers f JOIN delivery_trips t ON t.order_id=f.order_id JOIN orders o ON o.id=t.order_id
      JOIN branches b ON b.id=o.branch_id JOIN merchants m ON m.id=b.merchant_id
    WHERE f.rider_id=$1 AND f.state='pendiente' AND f.expires_at > clock_timestamp()
    UNION ALL
    SELECT f.id::text, 'envio', p.reference, 'Envío punto a punto', p.origin_address, NULL, p.size, p.carrier_cents, p.distance_m,
      p.fee_cents, p.payment_method, NULL, f.expires_at, greatest(0, ceil(extract(epoch FROM f.expires_at - clock_timestamp())))::int,
      extract(epoch FROM f.expires_at - f.offered_at)::int
    FROM delivery_offers f JOIN parcels p ON p.id=f.parcel_id
    WHERE f.rider_id=$1 AND f.state='pendiente' AND f.expires_at > clock_timestamp()`, [riderId]);
  return { ofertas: rows };
}

/** El repartidor acepta o rechaza su oferta. Idempotente: repetir la misma respuesta no cambia nada. */
export async function responderOferta(pool: Pool, rider: { id: string; carrierId: string }, ofertaId: string, datos: Record<string, unknown>) {
  if (!/^\d{1,18}$/.test(ofertaId)) throw new PurchaseError(404, "OFERTA_DESCONOCIDA", "No encontramos esa oferta.");
  const decision = datos.decision;
  if (decision !== "aceptar" && decision !== "rechazar") throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige aceptar o rechazar.");
  const motivo = decision === "rechazar" && datos.motivo != null && datos.motivo !== "" ? texto(datos.motivo, "el motivo", 300) : null;
  const pendiente: { siguiente: Objetivo | null } = { siguiente: null };
  const r = await conReintento(pool, async client => {
    const { rows: [previa] } = await client.query(`SELECT rider_id, order_id::text AS "orderId", parcel_id::text AS "parcelId" FROM delivery_offers WHERE id=$1`, [ofertaId]);
    if (!previa || previa.rider_id !== rider.id) throw new PurchaseError(404, "OFERTA_DESCONOCIDA", "No encontramos esa oferta.");
    const o: Objetivo = previa.orderId ? { tipo: "viaje", id: previa.orderId } : { tipo: "envio", id: previa.parcelId };
    await bloquear(client, o);
    await client.query("SELECT 1 FROM delivery_riders WHERE id=$1 FOR UPDATE", [rider.id]);
    const { rows: [f] } = await client.query(`SELECT id, state, expires_at <= clock_timestamp() AS vencida FROM delivery_offers WHERE id=$1 FOR UPDATE`, [ofertaId]);
    const final = decision === "aceptar" ? "aceptada" : "rechazada";
    if (f.state !== "pendiente") {
      if (f.state === final) return { estado: final };
      throw new PurchaseError(409, "OFERTA_NO_DISPONIBLE", "Esta oferta ya no está disponible.");
    }
    if (f.vencida) {
      await client.query("UPDATE delivery_offers SET state='vencida', responded_at=clock_timestamp(), reason='Sin respuesta en el plazo' WHERE id=$1", [f.id]);
      pendiente.siguiente = o;
      return { error: true as const };
    }
    if (decision === "rechazar") {
      await client.query("UPDATE delivery_offers SET state='rechazada', responded_at=clock_timestamp(), reason=$2 WHERE id=$1", [f.id, motivo]);
      await ofrecer(client, o);
      return { estado: final };
    }
    // Aceptar: el repartidor debe seguir activo y con cupo; el viaje, sin repartidor.
    const { rows: [rep] } = await client.query(`SELECT status, docs_status, training_completed, legal_version, capacity, ${CARGA_SQL("r.id")} AS carga FROM delivery_riders r WHERE r.id=$1`, [rider.id]);
    if (rep.status !== "activo") throw new PurchaseError(403, "REPARTIDOR_SUSPENDIDO", "Tu cuenta no está activa. Habla con tu despachador.");
    if (rep.docs_status !== "aprobado" || !rep.training_completed) {
      throw new PurchaseError(403, "REPARTIDOR_NO_HABILITADO", "Tus documentos y capacitación deben estar aprobados para tomar ofertas.");
    }
    if (rep.legal_version !== versionLegalActual()) {
      throw new PurchaseError(409, "ACEPTAR_TERMINOS", "Debes aceptar los términos para repartidores vigentes.");
    }
    if (rep.carga >= rep.capacity) {
      await client.query("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason='Repartidor sin cupo' WHERE id=$1", [f.id]);
      await ofrecer(client, o);
      return { sinCupo: true as const };
    }
    const d = await bloquear(client, o);
    if (!d || d.estado !== "solicitado" || d.riderId) {
      await client.query("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason='Ya no está disponible' WHERE id=$1", [f.id]);
      return { tomado: true as const };
    }
    await client.query("UPDATE delivery_offers SET state='aceptada', responded_at=clock_timestamp() WHERE id=$1", [f.id]);
    if (o.tipo === "viaje") {
      await client.query("UPDATE delivery_trips SET state='aceptado', rider_id=$2, unassigned_since=NULL WHERE order_id=$1", [o.id, rider.id]);
      await client.query("INSERT INTO delivery_events(order_id,state,actor) VALUES($1,'aceptado',$2)", [o.id, rider.id]);
    } else {
      await client.query("UPDATE parcels SET state='aceptado', rider_id=$2, unassigned_since=NULL, accepted_at=clock_timestamp() WHERE id=$1", [o.id, rider.id]);
      await client.query("INSERT INTO parcel_events(parcel_id,state,actor,attempt) VALUES($1,'aceptado',$2,$3)", [o.id, rider.id, "oferta-" + f.id]);
    }
    return { estado: final };
  });
  const siguiente = pendiente.siguiente;
  if (siguiente) {
    await conReintento(pool, client => ofrecer(client, siguiente));
    throw new PurchaseError(409, "OFERTA_VENCIDA", "Se acabó el tiempo para responder esta oferta.");
  }
  if ("tomado" in r) throw new PurchaseError(409, "VIAJE_TOMADO", "Este viaje ya no está disponible.");
  if ("sinCupo" in r) throw new PurchaseError(409, "SIN_CUPO_REPARTIDOR", "Ya llevas el máximo de viajes a la vez; la oferta pasó a otro repartidor.");
  return r;
}

/** Asignación manual del despachador: a un repartidor activo del operador, con cupo. También reasigna antes del recojo. */
export async function asignarManual(pool: Pool, carrierId: string, actor: string, tipo: "viaje" | "envio", ref: string, datos: Record<string, unknown>) {
  const riderId = texto(datos.repartidor, "el repartidor", 40);
  const resultado = await conReintento(pool, async client => {
    const { rows: [fila] } = tipo === "viaje"
      ? await client.query("SELECT t.order_id::text AS id FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1 AND t.carrier_id=$2", [ref, carrierId])
      : await client.query("SELECT id::text FROM parcels WHERE reference=$1 AND carrier_id=$2", [ref, carrierId]);
    if (!fila) throw new PurchaseError(404, "VIAJE_DESCONOCIDO", "El viaje no pertenece a este operador.");
    const o: Objetivo = { tipo, id: fila.id };
    const d = await bloquear(client, o);
    if (d && (d.estado === "retirado" || d.estado === "recogido")) return reasignarEnCamino(client, o, d, carrierId, actor, ref, riderId, datos);
    if (!d || !["solicitado", "aceptado"].includes(d.estado)) throw new PurchaseError(409, "ESTADO_INVALIDO", "Este viaje ya no se puede asignar.");
    const { rows: [rep] } = await client.query(`SELECT id, name, status, docs_status, training_completed, legal_version, capacity, ${CARGA_SQL("r.id")} AS carga FROM delivery_riders r
      WHERE r.id=$1 AND r.carrier_id=$2 FOR UPDATE`, [riderId, carrierId]);
    if (!rep) throw new PurchaseError(404, "REPARTIDOR_DESCONOCIDO", "Ese repartidor no es de este operador.");
    if (rep.status !== "activo") throw new PurchaseError(409, "REPARTIDOR_SUSPENDIDO", "El repartidor no está activo.");
    if (rep.docs_status !== "aprobado" || !rep.training_completed) {
      throw new PurchaseError(409, "REPARTIDOR_NO_HABILITADO", "El repartidor no tiene documentos aprobados ni capacitación completa.");
    }
    if (rep.legal_version !== versionLegalActual()) {
      throw new PurchaseError(409, "ACEPTAR_TERMINOS", "El repartidor debe aceptar los términos vigentes antes de recibir viajes.");
    }
    if (d.riderId === rep.id) return { referencia: ref, repartidor: rep.id };
    if (rep.carga >= rep.capacity) throw new PurchaseError(409, "SIN_CUPO_REPARTIDOR", "El repartidor ya lleva el máximo de viajes a la vez.");
    await retirarOfertas(client, o, "Asignado por el despachador");
    const motivo = (d.riderId ? "Reasignado a " : "Asignado a ") + rep.name;
    if (tipo === "viaje") {
      await client.query("UPDATE delivery_trips SET state='aceptado', rider_id=$2, unassigned_since=NULL WHERE order_id=$1", [o.id, rep.id]);
      await client.query("INSERT INTO delivery_events(order_id,state,actor,reason) VALUES($1,'aceptado',$2,$3)", [o.id, actor, motivo]);
    } else {
      await client.query(`UPDATE parcels SET state='aceptado', rider_id=$2, unassigned_since=NULL,
        accepted_at=coalesce(accepted_at, clock_timestamp()) WHERE id=$1`, [o.id, rep.id]);
      await client.query("INSERT INTO parcel_events(parcel_id,state,actor,reason) VALUES($1,'aceptado',$2,$3)", [o.id, actor, motivo]);
    }
    if (rep.carga + 1 >= rep.capacity) {
      await client.query(`UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason='Asignado a otro viaje por el despachador'
        WHERE rider_id=$1 AND state='pendiente'`, [rep.id]);
    }
    return { referencia: ref, repartidor: rep.id };
  });
  // Lo que se le soltó al repartidor se ofrece a otro, ya fuera de esta transacción.
  await barrerOfertas(pool, carrierId);
  return resultado;
}

/**
 * 030 · Reasignación después del recojo (incidencia: accidente, avería…). Solo el despachador; el pedido sigue en curso.
 * El despachador decide quién cobra la ganancia del viaje: el repartidor anterior o el nuevo. El efectivo lo cobra quien entrega.
 */
async function reasignarEnCamino(client: PoolClient, o: Objetivo, d: Destino, carrierId: string, actor: string, ref: string,
    riderId: string, datos: Record<string, unknown>) {
  const { motivo, nota } = motivoSoltar(datos);
  const pago = datos.pago;
  if (pago !== "anterior" && pago !== "nuevo") throw new PurchaseError(400, "DATOS_INVALIDOS", "Decide quién cobra este viaje.");
  if (d.riderId === riderId) return { referencia: ref, repartidor: riderId };
  if (!d.riderId) throw new PurchaseError(409, "ESTADO_INVALIDO", "Este viaje lo lleva el despachador.");
  const { rows: [rep] } = await client.query(`SELECT id, name, status, capacity, ${CARGA_SQL("r.id")} AS carga FROM delivery_riders r
    WHERE r.id=$1 AND r.carrier_id=$2 FOR UPDATE`, [riderId, carrierId]);
  if (!rep) throw new PurchaseError(404, "REPARTIDOR_DESCONOCIDO", "Ese repartidor no es de este operador.");
  if (rep.status !== "activo") throw new PurchaseError(409, "REPARTIDOR_SUSPENDIDO", "El repartidor no está activo.");
  if (rep.carga >= rep.capacity) throw new PurchaseError(409, "SIN_CUPO_REPARTIDOR", "El repartidor ya lleva el máximo de viajes a la vez.");
  const pagado = pago === "anterior" ? d.riderId : null;
  const texto = `Incidencia: ${MOTIVOS_SOLTAR[motivo]}. Reasignado a ${rep.name}`;
  if (o.tipo === "viaje") {
    await client.query("UPDATE delivery_trips SET rider_id=$2, paid_rider_id=$3 WHERE order_id=$1", [o.id, rep.id, pagado]);
    await client.query("INSERT INTO delivery_events(order_id,state,actor,reason) VALUES($1,$2,$3,$4)", [o.id, d.estado, actor, texto]);
  } else {
    await client.query("UPDATE parcels SET rider_id=$2, paid_rider_id=$3 WHERE id=$1", [o.id, rep.id, pagado]);
    await client.query("INSERT INTO parcel_events(parcel_id,state,actor,reason) VALUES($1,$2,$3,$4)", [o.id, d.estado, actor, texto]);
  }
  await client.query(`INSERT INTO delivery_rider_releases(carrier_id,rider_id,${columnaOferta(o)},kind,reason,note,new_rider_id,paid_to,actor)
    VALUES($1,$2,$3,'reasignado',$4,$5,$6,$7,$8)`, [carrierId, d.riderId, o.id, motivo, nota, rep.id, pago, actor]);
  return { referencia: ref, repartidor: rep.id, pagoA: pago };
}

/**
 * 030 · El repartidor suelta un viaje que aceptó, SOLO antes de recogerlo (práctica de Uber Eats, DiDi Food, Rappi y PedidosYa).
 * El pedido no se cancela: vuelve a la asignación automática con prioridad, sin ofrecérselo de nuevo a quien lo soltó, y se avisa
 * al local. No cobra nada de ese viaje. Después del recojo solo el despachador reasigna (incidencia). Idempotente.
 */
export async function soltarViaje(pool: Pool, rider: { id: string; carrierId: string }, tipo: "viaje" | "envio", ref: string, datos: Record<string, unknown>) {
  const { motivo, nota } = motivoSoltar(datos);
  return conReintento(pool, async client => {
    const { rows: [fila] } = tipo === "viaje"
      ? await client.query(`SELECT t.order_id::text AS id, o.branch_id AS sede FROM delivery_trips t JOIN orders o ON o.id=t.order_id
          WHERE o.reference=$1 AND t.carrier_id=$2`, [ref, rider.carrierId])
      : await client.query("SELECT id::text, NULL AS sede FROM parcels WHERE reference=$1 AND carrier_id=$2", [ref, rider.carrierId]);
    if (!fila) throw new PurchaseError(404, "VIAJE_DESCONOCIDO", "Este viaje no está asignado a ti.");
    const o: Objetivo = { tipo, id: fila.id };
    const d = await bloquear(client, o);
    if (!d || d.riderId !== rider.id) {
      const ya = await client.query(`SELECT 1 FROM delivery_rider_releases WHERE rider_id=$1 AND ${columnaOferta(o)}=$2 AND kind='soltado'`, [rider.id, o.id]);
      if (ya.rowCount) return { referencia: ref, estado: "soltado", repetido: true };
      throw new PurchaseError(404, "VIAJE_DESCONOCIDO", "Este viaje no está asignado a ti.");
    }
    if (d.estado !== "aceptado") throw new PurchaseError(409, "YA_RECOGIDO", "Ya recogiste este pedido: no se puede soltar. Informa la incidencia a tu despachador.");
    await client.query("SELECT 1 FROM delivery_riders WHERE id=$1 FOR UPDATE", [rider.id]);
    const razon = "Soltado por el repartidor: " + MOTIVOS_SOLTAR[motivo];
    if (tipo === "viaje") {
      await client.query(`UPDATE delivery_trips SET state='solicitado', rider_id=NULL, paid_rider_id=NULL, unassigned_since=clock_timestamp(),
        released_at=clock_timestamp() WHERE order_id=$1`, [o.id]);
      await client.query("INSERT INTO delivery_events(order_id,state,actor,reason) VALUES($1,'solicitado',$2,$3)", [o.id, rider.id, razon]);
      await client.query("SELECT push_encolar('sede', $1, 'viaje_soltado', $2, $3, '/gestion', false, 1800, $4)",
        [fila.sede, "Buscando otro repartidor", `El repartidor soltó el pedido ${ref} antes de recogerlo. Ya se ofrece a otro.`, "soltado:" + o.id + ":" + rider.id]);
    } else {
      await client.query(`UPDATE parcels SET state='solicitado', rider_id=NULL, paid_rider_id=NULL, accepted_at=NULL,
        unassigned_since=clock_timestamp(), released_at=clock_timestamp() WHERE id=$1`, [o.id]);
      await client.query("INSERT INTO parcel_events(parcel_id,state,actor,reason) VALUES($1,'solicitado',$2,$3)", [o.id, rider.id, razon]);
    }
    await client.query(`INSERT INTO delivery_rider_releases(carrier_id,rider_id,${columnaOferta(o)},kind,reason,note,actor)
      VALUES($1,$2,$3,'soltado',$4,$5,$2)`, [rider.carrierId, rider.id, o.id, motivo, nota]);
    const r = await ofrecer(client, o);
    return { referencia: ref, estado: "soltado", ofrecidoA: r.ofrecidoA ? true : false };
  });
}
