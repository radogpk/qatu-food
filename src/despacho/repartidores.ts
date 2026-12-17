import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { ahoraLima } from "../lib/reloj.ts";
import { PurchaseError, texto, transaction } from "../compra-servidor/validacion.ts";
import { claveCorrecta, claveTemporal, claveValida, hashClave } from "../lib/claves.ts";
import { CARGA_SQL, barrerOfertas } from "./asignacion.ts";

// 029 · Cuentas de repartidor dentro de un operador aliado. Datos personales mínimos (Ley 29733): nombre, celular, vehículo,
// placa y documento. El documento se muestra enmascarado; el celular solo lo ven el despachador y la administración (nunca
// el comprador). La baja borra acceso, celular y documento, cierra sus sesiones y conserva el nombre para el historial.

const VEHICULOS = ["moto", "bicicleta", "auto", "a pie"] as const;
const enmascarar = (doc: string | null) => doc ? "•".repeat(Math.max(0, doc.length - 3)) + doc.slice(-3) : null;
const permitidos = (datos: Record<string, unknown>, claves: string[]) => {
  const extra = Object.keys(datos).filter(k => !claves.includes(k));
  if (extra.length) throw new PurchaseError(400, "DATOS_INVALIDOS", "Hay datos que no corresponden: " + extra.join(", ") + ".");
};

function leerAlta(datos: Record<string, unknown>) {
  permitidos(datos, ["nombre", "usuario", "celular", "vehiculo", "placa", "tipoDocumento", "documento", "capacidad", "zona", "operador"]);
  const nombre = texto(datos.nombre, "el nombre", 80);
  if (nombre.length < 2) throw new PurchaseError(400, "DATOS_INVALIDOS", "Escribe el nombre del repartidor.");
  const login = texto(datos.usuario, "el usuario", 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(login)) throw new PurchaseError(400, "DATOS_INVALIDOS", "El usuario usa de 3 a 40 letras minúsculas, números, punto o guion.");
  const celular = String(datos.celular ?? "").replace(/\D/g, "");
  if (!/^9\d{8}$/.test(celular)) throw new PurchaseError(400, "DATOS_INVALIDOS", "El celular tiene 9 dígitos y empieza con 9.");
  const vehiculo = datos.vehiculo;
  if (!VEHICULOS.includes(vehiculo as typeof VEHICULOS[number])) throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige el vehículo.");
  const placa = datos.placa == null || datos.placa === "" ? null : String(datos.placa).toUpperCase().replace(/\s/g, "");
  if (vehiculo === "moto" || vehiculo === "auto") {
    if (!placa || !/^[A-Z0-9-]{4,10}$/.test(placa)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Escribe la placa del vehículo.");
  } else if (placa !== null && !/^[A-Z0-9-]{4,10}$/.test(placa)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa la placa.");
  const tipo = datos.tipoDocumento ?? "DNI";
  const documento = String(datos.documento ?? "").toUpperCase().replace(/\s/g, "");
  if (tipo === "DNI" ? !/^\d{8}$/.test(documento) : tipo === "CE" ? !/^[A-Z0-9]{9,12}$/.test(documento) : true)
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa el documento: DNI de 8 dígitos o carné de extranjería de 9 a 12 caracteres.");
  const capacidad = datos.capacidad == null ? 1 : Number(datos.capacidad);
  if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 3) throw new PurchaseError(400, "DATOS_INVALIDOS", "La capacidad va de 1 a 3 viajes a la vez.");
  const zona = datos.zona == null || datos.zona === "" ? null : texto(datos.zona, "la zona", 60);
  return { nombre, login, celular, vehiculo: vehiculo as string, placa, tipo: tipo as string, documento, capacidad, zona };
}

/** Alta de un repartidor por el despachador o la administración. Devuelve la clave temporal una sola vez. */
export async function altaRepartidor(pool: Pool, carrierId: string, actor: string, datos: Record<string, unknown>) {
  const a = leerAlta(datos);
  const clave = claveTemporal();
  const hash = await hashClave(clave);
  return transaction(pool, async client => {
    const { rows: [op] } = await client.query("SELECT 1 FROM delivery_carriers WHERE id=$1 AND active", [carrierId]);
    if (!op) throw new PurchaseError(404, "OPERADOR_DESCONOCIDO", "El operador no existe o no está activo.");
    // El usuario es único entre despachadores y repartidores.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('login-reparto'), hashtext($1))", [a.login]);
    const usado = await client.query("SELECT 1 FROM delivery_carriers WHERE login=$1 UNION ALL SELECT 1 FROM delivery_riders WHERE login=$1", [a.login]);
    if (usado.rowCount) throw new PurchaseError(409, "USUARIO_EXISTENTE", "Ese usuario ya existe. Elige otro.");
    const id = "R" + randomBytes(5).toString("hex").toUpperCase();
    await client.query(`INSERT INTO delivery_riders(id,carrier_id,login,password_hash,name,phone,vehicle,plate,doc_type,doc_number,capacity,zone)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, carrierId, a.login, hash, a.nombre, a.celular, a.vehiculo, a.placa, a.tipo, a.documento, a.capacidad, a.zona]);
    await client.query("INSERT INTO delivery_rider_events(rider_id,action,actor,detail) VALUES($1,'alta',$2,$3)",
      [id, actor, JSON.stringify({ usuario: a.login, vehiculo: a.vehiculo, capacidad: a.capacidad })]);
    return { id, usuario: a.login, claveTemporal: clave };
  });
}

/** Repartidores del operador con su estado: disponible, no disponible, en viaje, suspendido o de baja. */
export async function listarRepartidores(pool: Pool, carrierId: string | null) {
  const { rows } = await pool.query(`SELECT r.id, r.carrier_id AS operador, r.login AS usuario, r.name AS nombre, r.phone AS celular, r.vehicle AS vehiculo,
      r.plate AS placa, r.doc_type AS "tipoDocumento", r.doc_number AS documento, r.status AS cuenta, r.capacity AS capacidad, r.zone AS zona,
      r.on_shift AS "enTurno", r.must_change_password AS "debeCambiarClave", ${CARGA_SQL("r.id")} AS carga,
      (SELECT count(*)::int FROM delivery_offers f WHERE f.rider_id=r.id AND f.state='pendiente') AS "ofertasPendientes",
      r.last_seen_at AS "ultimaUbicacion", r.created_at AS "altaEn",
      -- 030 · Tasas de los últimos 7 días y soltados de hoy (hora de Lima). Sin castigos automáticos: solo avisan al despachador.
      (SELECT count(*) FILTER (WHERE f.state='aceptada')::int FROM delivery_offers f WHERE f.rider_id=r.id AND f.offered_at > now() - interval '7 days') AS "aceptadas7d",
      (SELECT count(*) FILTER (WHERE f.state IN ('aceptada','rechazada','vencida'))::int FROM delivery_offers f WHERE f.rider_id=r.id AND f.offered_at > now() - interval '7 days') AS "respondidas7d",
      (SELECT count(*)::int FROM delivery_rider_releases x WHERE x.rider_id=r.id AND x.kind='soltado' AND x.created_at > now() - interval '7 days') AS "soltados7d",
      (SELECT count(*)::int FROM delivery_rider_releases x WHERE x.rider_id=r.id AND x.kind='soltado'
        AND (x.created_at AT TIME ZONE 'America/Lima')::date = (now() AT TIME ZONE 'America/Lima')::date) AS "soltadosHoy",
      c.release_alert_threshold AS "umbralSoltados", rider_saldo_efectivo(r.id) AS "saldoEfectivoCentimos", c.cash_limit_cents AS "limiteEfectivoCentimos"
    FROM delivery_riders r JOIN delivery_carriers c ON c.id=r.carrier_id WHERE ($1::text IS NULL OR r.carrier_id=$1)
    ORDER BY (r.status='baja'), r.status, r.name`, [carrierId]);
  return { repartidores: rows.map(r => ({ ...r, documento: enmascarar(r.documento),
    estado: r.cuenta !== "activo" ? r.cuenta : r.carga > 0 ? "en viaje" : r.enTurno ? "disponible" : "no disponible",
    tasaAceptacion: r.respondidas7d ? Math.round(100 * r.aceptadas7d / r.respondidas7d) : null,
    tasaSoltados: r.aceptadas7d ? Math.round(100 * r.soltados7d / r.aceptadas7d) : null,
    alertaSoltados: r.cuenta !== "baja" && r.soltadosHoy >= r.umbralSoltados,
    topeEfectivo: r.cuenta !== "baja" && r.limiteEfectivoCentimos !== null && r.saldoEfectivoCentimos >= r.limiteEfectivoCentimos })) };
}

/** Suspender, reactivar, dar de baja o cambiar la capacidad. La baja es definitiva y anonimiza. */
export async function accionRepartidor(pool: Pool, carrierId: string | null, actor: string, riderId: string, datos: Record<string, unknown>) {
  const accion = datos.accion;
  if (!["suspender", "reactivar", "baja", "capacidad", "zona"].includes(accion as string)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Acción no reconocida.");
  permitidos(datos, ["accion", "motivo", "capacidad", "zona"]);
  const motivo = accion === "suspender" || accion === "baja" ? texto(datos.motivo, "el motivo", 300) : null;
  const r = await transaction(pool, async client => {
    const { rows: [r] } = await client.query(`SELECT id, carrier_id, status, ${CARGA_SQL("r.id")} AS carga FROM delivery_riders r
      WHERE r.id=$1 AND ($2::text IS NULL OR r.carrier_id=$2) FOR UPDATE`, [riderId, carrierId]);
    if (!r) throw new PurchaseError(404, "REPARTIDOR_DESCONOCIDO", "Ese repartidor no es de este operador.");
    if (r.status === "baja") throw new PurchaseError(409, "REPARTIDOR_DE_BAJA", "El repartidor ya fue dado de baja.");
    let detalle: Record<string, unknown> = { motivo };
    if (accion === "suspender" || accion === "baja") {
      if (r.carga > 0) throw new PurchaseError(409, "REPARTIDOR_EN_VIAJE", "Tiene viajes en curso. Reasígnalos antes.");
      await client.query(`UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason=$2 WHERE rider_id=$1 AND state='pendiente'`,
        [r.id, accion === "baja" ? "Repartidor dado de baja" : "Repartidor suspendido"]);
      await client.query("DELETE FROM delivery_sessions WHERE rider_id=$1", [r.id]);
      if (accion === "suspender") await client.query("UPDATE delivery_riders SET status='suspendido', on_shift=false WHERE id=$1", [r.id]);
      else {
        await client.query(`UPDATE delivery_riders SET status='baja', on_shift=false, login=NULL, password_hash=NULL, phone=NULL, doc_number=NULL,
          doc_type=NULL, plate=NULL, last_lat=NULL, last_lng=NULL, last_seen_at=NULL, removed_at=now() WHERE id=$1`, [r.id]);
        await client.query("UPDATE driver_documents SET delete_after=now() + interval '30 days' WHERE rider_id=$1 AND delete_after IS NULL", [r.id]);
      }
    } else if (accion === "reactivar") {
      if (r.status !== "suspendido") throw new PurchaseError(409, "ESTADO_INVALIDO", "Solo se reactiva a un repartidor suspendido.");
      await client.query("UPDATE delivery_riders SET status='activo' WHERE id=$1", [r.id]);
    } else if (accion === "capacidad") {
      const capacidad = Number(datos.capacidad);
      if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 3) throw new PurchaseError(400, "DATOS_INVALIDOS", "La capacidad va de 1 a 3 viajes a la vez.");
      await client.query("UPDATE delivery_riders SET capacity=$2 WHERE id=$1", [r.id, capacidad]);
      detalle = { capacidad };
    } else {
      const zona = datos.zona == null || datos.zona === "" ? null : texto(datos.zona, "la zona", 60);
      await client.query("UPDATE delivery_riders SET zone=$2 WHERE id=$1", [r.id, zona]);
      detalle = { zona };
    }
    await client.query("INSERT INTO delivery_rider_events(rider_id,action,actor,detail) VALUES($1,$2,$3,$4)", [r.id, accion, actor, JSON.stringify(detalle)]);
    return r.carrier_id as string;
  });
  // Lo que se le retiró vuelve a ofrecerse a otro.
  if (accion === "suspender" || accion === "baja" || accion === "capacidad") await barrerOfertas(pool, r);
  return { id: riderId, accion };
}

/**
 * 030 · Reglas del operador: tope de efectivo en mano (S/, vacío = sin tope), horario nocturno sin efectivo (hora de Lima,
 * vacío = desactivado) y cuántos viajes soltados en el día alertan al despachador.
 */
export async function ajustarReglas(pool: Pool, carrierId: string, datos: Record<string, unknown>) {
  permitidos(datos, ["limiteEfectivoCentimos", "sinEfectivoDesde", "sinEfectivoHasta", "umbralSoltados"]);
  const limite = datos.limiteEfectivoCentimos == null || datos.limiteEfectivoCentimos === "" ? null : Number(datos.limiteEfectivoCentimos);
  if (limite !== null && (!Number.isInteger(limite) || limite < 0 || limite > 1_000_000)) throw new PurchaseError(400, "DATOS_INVALIDOS", "El tope de efectivo va de S/ 0 a S/ 10 000.");
  const hora = (v: unknown) => v == null || v === "" ? null : typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : (() => { throw new PurchaseError(400, "DATOS_INVALIDOS", "Escribe la hora como 21:00."); })();
  const desde = hora(datos.sinEfectivoDesde), hasta = hora(datos.sinEfectivoHasta);
  if ((desde === null) !== (hasta === null)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica desde y hasta qué hora no se acepta efectivo, o deja ambas vacías.");
  if (desde !== null && desde === hasta) throw new PurchaseError(400, "DATOS_INVALIDOS", "El horario sin efectivo debe durar al menos un minuto.");
  const umbral = datos.umbralSoltados == null ? 3 : Number(datos.umbralSoltados);
  if (!Number.isInteger(umbral) || umbral < 1 || umbral > 20) throw new PurchaseError(400, "DATOS_INVALIDOS", "La alerta va de 1 a 20 viajes soltados al día.");
  await pool.query("UPDATE delivery_carriers SET cash_limit_cents=$2, cash_night_from=$3, cash_night_to=$4, release_alert_threshold=$5 WHERE id=$1",
    [carrierId, limite, desde, hasta, umbral]);
  // Con un tope más alto, lo que esperaba por efectivo puede ofrecerse ya.
  await barrerOfertas(pool, carrierId);
  return reglasOperador(pool, carrierId);
}

export async function reglasOperador(pool: Pool, carrierId: string) {
  const { rows: [c] } = await pool.query(`SELECT offer_seconds AS "plazoS", cash_limit_cents AS "limiteEfectivoCentimos",
      to_char(cash_night_from,'HH24:MI') AS "sinEfectivoDesde", to_char(cash_night_to,'HH24:MI') AS "sinEfectivoHasta",
      release_alert_threshold AS "umbralSoltados",
      CASE
        WHEN cash_night_from IS NULL THEN false
        WHEN cash_night_from <= cash_night_to THEN ($2::timestamptz AT TIME ZONE 'America/Lima')::time >= cash_night_from AND ($2::timestamptz AT TIME ZONE 'America/Lima')::time < cash_night_to
        ELSE ($2::timestamptz AT TIME ZONE 'America/Lima')::time >= cash_night_from OR ($2::timestamptz AT TIME ZONE 'America/Lima')::time < cash_night_to
      END AS "sinEfectivoAhora" FROM delivery_carriers WHERE id=$1`, [carrierId, ahoraLima().toISOString()]);
  return c;
}

/** Plazo para responder las ofertas del operador (15 a 300 s). */
export async function ajustarPlazo(pool: Pool, carrierId: string, datos: Record<string, unknown>) {
  permitidos(datos, ["plazoS"]);
  const plazo = Number(datos.plazoS);
  if (!Number.isInteger(plazo) || plazo < 15 || plazo > 300) throw new PurchaseError(400, "DATOS_INVALIDOS", "El plazo va de 15 a 300 segundos.");
  await pool.query("UPDATE delivery_carriers SET offer_seconds=$2 WHERE id=$1", [carrierId, plazo]);
  return { plazoS: plazo };
}

// ---- Sesión y turno del repartidor ----

/** El repartidor cambia su clave temporal (o la suya) y queda listo para recibir viajes. */
export async function cambiarClaveRepartidor(pool: Pool, riderId: string, datos: Record<string, unknown>) {
  const actual = typeof datos.actual === "string" ? datos.actual : "", nueva = datos.nueva;
  const { rows: [r] } = await pool.query("SELECT password_hash FROM delivery_riders WHERE id=$1 AND status='activo'", [riderId]);
  if (!r || !(await claveCorrecta(actual, r.password_hash))) throw new PurchaseError(401, "ACCESO_DENEGADO", "La clave actual no es correcta.");
  if (!claveValida(nueva) || nueva === actual) throw new PurchaseError(400, "CLAVE_DEBIL", "La nueva clave tiene de 12 a 128 caracteres, con letras y números o símbolos, y es distinta de la actual.");
  await pool.query("UPDATE delivery_riders SET password_hash=$2, must_change_password=false WHERE id=$1", [riderId, await hashClave(nueva)]);
  return { ok: true };
}

/** Lo hecho hoy (Lima) por un repartidor: viajes y envíos entregados, su ganancia y el efectivo que lleva. */
export async function turnoRepartidor(pool: Pool, riderId: string) {
  const { rows: [r] } = await pool.query(`SELECT on_shift AS disponible, available_since AS desde, capacity AS capacidad, name AS nombre,
      vehicle AS vehiculo, ${CARGA_SQL("r.id")} AS carga FROM delivery_riders r WHERE r.id=$1`, [riderId]);
  const hoy = await cuadreDelDia(pool, null, riderId, null);
  const yo = hoy.repartidores[0];
  return { disponible: r.disponible as boolean, desde: r.desde, nombre: r.nombre, vehiculo: r.vehiculo, capacidad: r.capacidad, carga: r.carga,
    estado: r.carga > 0 ? "en viaje" : r.disponible ? "disponible" : "no disponible",
    hoy: { viajes: yo?.viajes ?? 0, envios: yo?.envios ?? 0, gananciaCentimos: yo?.gananciaCentimos ?? 0, efectivoCentimos: yo?.efectivoCentimos ?? 0 } };
}

/** Disponible / no disponible. Al ponerse disponible empieza a contar su tiempo de espera y recibe lo que esté pendiente. */
export async function cambiarTurnoRepartidor(pool: Pool, rider: { id: string; carrierId: string }, datos: Record<string, unknown>) {
  permitidos(datos, ["disponible", "lat", "lng"]);
  if (typeof datos.disponible !== "boolean") throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica si estás disponible.");
  await transaction(pool, async client => {
    const { rows: [r] } = await client.query("SELECT on_shift, status FROM delivery_riders WHERE id=$1 FOR UPDATE", [rider.id]);
    if (r.status !== "activo") throw new PurchaseError(403, "REPARTIDOR_SUSPENDIDO", "Tu cuenta no está activa.");
    if (r.on_shift !== datos.disponible) {
      await client.query("UPDATE delivery_riders SET on_shift=$2, available_since=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1", [rider.id, datos.disponible]);
      await client.query("INSERT INTO delivery_rider_events(rider_id,action,actor) VALUES($1,$2,$1)", [rider.id, datos.disponible ? "disponible" : "no disponible"]);
      // Al dejar de estar disponible se suelta la oferta pendiente, que pasa a otro.
      if (!datos.disponible) await client.query(`UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp(), reason='El repartidor dejó de estar disponible'
        WHERE rider_id=$1 AND state='pendiente'`, [rider.id]);
    }
  });
  if (datos.lat != null || datos.lng != null) await ubicarRepartidor(pool, rider.id, datos);
  await barrerOfertas(pool, rider.carrierId);
  return turnoRepartidor(pool, rider.id);
}

/** Última ubicación del repartidor (para ofrecerle lo más cercano). No se guarda historial: solo el último punto. */
export async function ubicarRepartidor(pool: Pool, riderId: string, datos: Record<string, unknown>) {
  const lat = Number(datos.lat), lng = Number(datos.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la latitud y la longitud.");
  await pool.query("UPDATE delivery_riders SET last_lat=$2, last_lng=$3, last_seen_at=now() WHERE id=$1 AND status='activo'", [riderId, lat.toFixed(6), lng.toFixed(6)]);
  return { guardada: true };
}

// ---- Liquidación por repartidor ----

const fechaValida = (f: unknown) => {
  if (f == null) return null;
  if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(Date.parse(f + "T12:00:00Z"))) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa la fecha.");
  return f;
};

/**
 * Cuadre del día por repartidor (hora de Lima). Efectivo esperado: pedidos en efectivo = productos + envío cobrado (con envío
 * gratis 027 el envío es 0; un pago Yape/Plin 014 no deja efectivo) y Envíos en efectivo = precio del envío. Ganancia: la parte
 * del operador de cada viaje y envío entregado. Lo entregado por el despachador sin repartidor figura aparte.
 */
export async function cuadreDelDia(pool: Pool, carrierId: string | null, riderId: string | null, fecha: unknown) {
  const dia = fechaValida(fecha);
  const { rows } = await pool.query(`
    WITH d AS (SELECT coalesce($3::date, (now() AT TIME ZONE 'America/Lima')::date) AS dia),
    mov AS (
      SELECT t.rider_id AS rid, 1 AS viaje, 0 AS envio, 0 AS ganancia,
          CASE WHEN o.payment_method='efectivo' THEN o.total_cents + t.fee_cents ELSE 0 END AS efectivo
        FROM delivery_trips t JOIN orders o ON o.id=t.order_id, d
        WHERE t.state='entregado' AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia AND ($1::text IS NULL OR t.carrier_id=$1)
      UNION ALL SELECT coalesce(t.paid_rider_id, t.rider_id), 0, 0, t.carrier_cents, 0 FROM delivery_trips t, d
        WHERE t.state='entregado' AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia AND ($1::text IS NULL OR t.carrier_id=$1)
      UNION ALL SELECT p.rider_id, 0, 1, 0, CASE WHEN p.payment_method='efectivo' THEN p.fee_cents ELSE 0 END FROM parcels p, d
        WHERE p.state='entregado' AND (p.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia AND ($1::text IS NULL OR p.carrier_id=$1)
      UNION ALL SELECT coalesce(p.paid_rider_id, p.rider_id), 0, 0, p.carrier_cents, 0 FROM parcels p, d
        WHERE p.state='entregado' AND (p.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia AND ($1::text IS NULL OR p.carrier_id=$1)),
    v AS (SELECT rid AS rider_id, sum(viaje)::int AS viajes, sum(ganancia)::int AS ganancia, sum(efectivo)::int AS efectivo
      FROM mov WHERE ($2::text IS NULL OR rid=$2) GROUP BY rid),
    e AS (SELECT rid AS rider_id, sum(envio)::int AS envios, 0 AS ganancia, 0 AS efectivo FROM mov WHERE ($2::text IS NULL OR rid=$2) GROUP BY rid),
    ids AS (SELECT rider_id FROM v UNION SELECT rider_id FROM e
      UNION SELECT id FROM delivery_riders WHERE ($1::text IS NULL OR carrier_id=$1) AND ($2::text IS NULL OR id=$2) AND status<>'baja')
    SELECT ids.rider_id AS id, r.name AS nombre, r.vehicle AS vehiculo, to_char(d.dia,'YYYY-MM-DD') AS fecha,
      coalesce(v.viajes,0) AS viajes, coalesce(e.envios,0) AS envios,
      coalesce(v.ganancia,0) + coalesce(e.ganancia,0) AS "gananciaCentimos",
      coalesce(v.efectivo,0) + coalesce(e.efectivo,0) AS "efectivoCentimos",
      CASE WHEN ids.rider_id IS NULL THEN NULL ELSE rider_saldo_efectivo(ids.rider_id) END AS "saldoEfectivoCentimos", c.cash_cents AS "efectivoAlCerrar",
      c.received_cents AS "recibidoCentimos", c.expected_cents AS "esperadoAlCerrar", c.closed_by AS "cerradoPor", c.closed_at AS "cerradoEn", c.note AS nota
    FROM ids CROSS JOIN d LEFT JOIN delivery_riders r ON r.id=ids.rider_id LEFT JOIN v ON v.rider_id IS NOT DISTINCT FROM ids.rider_id
      LEFT JOIN e ON e.rider_id IS NOT DISTINCT FROM ids.rider_id
      LEFT JOIN delivery_rider_closings c ON c.rider_id=ids.rider_id AND c.service_date=d.dia
    ORDER BY (ids.rider_id IS NULL), r.name`, [carrierId, riderId, dia]);
  // 030 · El repartidor retiene su ganancia del día y rinde el resto del efectivo (si su ganancia supera lo cobrado, el despacho le paga).
  return { fecha: rows[0]?.fecha ?? dia, repartidores: rows.map(r => ({ ...r, nombre: r.id === null ? "Despachador (sin repartidor)" : r.nombre,
    aRendirCentimos: r.id === null ? r.efectivoCentimos : r.efectivoCentimos - r.gananciaCentimos })) };
}

/** El despachador registra lo que el repartidor le rindió ese día. Una vez por día; repetir con los mismos datos no duplica. */
export async function cerrarCuadre(pool: Pool, carrierId: string, actor: string, datos: Record<string, unknown>) {
  permitidos(datos, ["repartidor", "fecha", "recibidoCentimos", "nota"]);
  const riderId = texto(datos.repartidor, "el repartidor", 40);
  const fecha = fechaValida(datos.fecha);
  if (!fecha) throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica la fecha.");
  const recibido = Number(datos.recibidoCentimos);
  if (!Number.isInteger(recibido) || recibido < 0 || recibido > 10_000_000) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa el monto recibido.");
  const nota = datos.nota == null || datos.nota === "" ? null : texto(datos.nota, "la nota", 300);
  const hoyLima = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  if (fecha > hoyLima) throw new PurchaseError(400, "DATOS_INVALIDOS", "No se cierra un día futuro.");
  return transaction(pool, async client => {
    const { rows: [r] } = await client.query("SELECT id FROM delivery_riders WHERE id=$1 AND carrier_id=$2 FOR UPDATE", [riderId, carrierId]);
    if (!r) throw new PurchaseError(404, "REPARTIDOR_DESCONOCIDO", "Ese repartidor no es de este operador.");
    const previo = (await client.query("SELECT received_cents, note FROM delivery_rider_closings WHERE rider_id=$1 AND service_date=$2", [riderId, fecha])).rows[0];
    if (previo) {
      if (previo.received_cents === recibido && (previo.note ?? null) === nota) return { repartidor: riderId, fecha, repetido: true };
      throw new PurchaseError(409, "CUADRE_CERRADO", "Ese día ya se cerró para este repartidor.");
    }
    const { repartidores: [c] } = await cuadreDelDia(pool, carrierId, riderId, fecha);
    if (!c || (c.viajes === 0 && c.envios === 0)) throw new PurchaseError(409, "SIN_ENTREGAS", "El repartidor no tiene entregas ese día.");
    const esperado = Math.max(0, c.aRendirCentimos);
    if (recibido !== esperado && !nota) throw new PurchaseError(400, "NOTA_REQUERIDA", "El monto no coincide con lo esperado: explica la diferencia en la nota.");
    await client.query(`INSERT INTO delivery_rider_closings(rider_id,service_date,trips,parcels,earnings_cents,expected_cents,received_cents,note,closed_by,cash_cents)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [riderId, fecha, c.viajes, c.envios, c.gananciaCentimos, esperado, recibido, nota, actor, c.efectivoCentimos]);
    return { repartidor: riderId, fecha, efectivoCentimos: c.efectivoCentimos, gananciaCentimos: c.gananciaCentimos, esperadoCentimos: esperado,
      recibidoCentimos: recibido, diferenciaCentimos: recibido - esperado, aPagarAlRepartidorCentimos: Math.max(0, -c.aRendirCentimos) };
  });
}

/**
 * 030 · Liquidación del operador del día (hora de Lima). Suma lo que rindió cada repartidor y lo cruza con lo que corresponde a
 * los comercios (pedidos en efectivo: productos + envío cobrado, como en 003), a la plataforma (su parte de los Envíos en efectivo)
 * y al propio operador. Las diferencias se muestran por repartidor. La firma (sha256) identifica la constancia impresa.
 */
export async function liquidacionOperador(pool: Pool, carrierId: string, fecha: unknown) {
  const cuadre = await cuadreDelDia(pool, carrierId, null, fecha);
  const dia = cuadre.fecha;
  const { rows: [x] } = await pool.query(`
    WITH d AS (SELECT $2::date AS dia)
    SELECT
      coalesce((SELECT sum(o.total_cents + t.fee_cents) FROM delivery_trips t JOIN orders o ON o.id=t.order_id, d WHERE t.carrier_id=$1 AND t.state='entregado'
        AND o.payment_method='efectivo' AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int AS "aComercios",
      coalesce((SELECT sum(r.rendido_centimos) FROM delivery_trips t JOIN orders o ON o.id=t.order_id JOIN liquidacion_rendiciones r ON r.referencia=o.reference, d
        WHERE t.carrier_id=$1 AND t.state='entregado' AND o.payment_method='efectivo' AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int AS "entregadoAComercios",
      coalesce((SELECT sum(p.fee_cents - p.carrier_cents) FROM parcels p, d WHERE p.carrier_id=$1 AND p.state='entregado' AND p.payment_method='efectivo'
        AND (p.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int AS "aPlataforma",
      coalesce((SELECT sum(p.carrier_cents) FROM parcels p, d WHERE p.carrier_id=$1 AND p.state='entregado' AND p.payment_method='efectivo'
        AND (p.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int AS "operadorEnviosEfectivo",
      coalesce((SELECT sum(t.carrier_cents) FROM delivery_trips t, d WHERE t.carrier_id=$1 AND t.state='entregado'
        AND (t.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int
      + coalesce((SELECT sum(p.carrier_cents) FROM parcels p, d WHERE p.carrier_id=$1 AND p.state='entregado'
        AND (p.delivered_at AT TIME ZONE 'America/Lima')::date=d.dia),0)::int AS "gananciaOperador"`, [carrierId, dia]);
  const equipo = cuadre.repartidores.filter(r => r.id !== null && (r.viajes > 0 || r.envios > 0 || r.recibidoCentimos !== null));
  const despachador = cuadre.repartidores.find(r => r.id === null);
  const filas = equipo.map(r => {
    const esperado = Math.max(0, r.aRendirCentimos);
    const recibido = r.recibidoCentimos as number | null;
    return { id: r.id as string, nombre: r.nombre as string, efectivoCentimos: r.efectivoCentimos as number, gananciaCentimos: r.gananciaCentimos as number,
      aRendirCentimos: esperado, aPagarAlRepartidorCentimos: Math.max(0, -r.aRendirCentimos), recibidoCentimos: recibido,
      diferenciaCentimos: recibido === null ? null : recibido - esperado, cerrado: recibido !== null, nota: r.nota as string | null };
  });
  const suma = (k: "efectivoCentimos" | "gananciaCentimos" | "aRendirCentimos" | "aPagarAlRepartidorCentimos") => filas.reduce((t, f) => t + f[k], 0);
  const rendido = filas.reduce((t, f) => t + (f.recibidoCentimos ?? 0), 0);
  const efectivoEquipo = suma("efectivoCentimos"), efectivoDespachador = (despachador?.efectivoCentimos as number | undefined) ?? 0;
  const cobrado = efectivoEquipo + efectivoDespachador;
  const { rows: [sop] } = await pool.query<{ descuento: number }>(
    `SELECT coalesce(sum(approved_amount_cents),0)::int AS descuento FROM support_cases
      WHERE carrier_id=$1 AND status='resuelto' AND cost_bearer='operador'
        AND (resolved_at AT TIME ZONE 'America/Lima')::date = coalesce($2::date, (now() AT TIME ZONE 'America/Lima')::date)`,
    [carrierId, dia]);
  const resumen = {
    cobradoCentimos: cobrado, efectivoEquipoCentimos: efectivoEquipo, efectivoDespachadorCentimos: efectivoDespachador,
    gananciaRetenidaCentimos: suma("gananciaCentimos"), aRendirCentimos: suma("aRendirCentimos"), aPagarARepartidoresCentimos: suma("aPagarAlRepartidorCentimos"),
    rendidoCentimos: rendido, diferenciaCentimos: filas.filter(f => f.cerrado).reduce((t, f) => t + (f.diferenciaCentimos ?? 0), 0),
    pendientesDeCerrar: filas.filter(f => !f.cerrado).length,
    aComerciosCentimos: x.aComercios, entregadoAComerciosCentimos: x.entregadoAComercios, porEntregarAComerciosCentimos: x.aComercios - x.entregadoAComercios,
    aPlataformaCentimos: x.aPlataforma, gananciaOperadorCentimos: x.gananciaOperador,
    descuentosSoporteCentimos: sop?.descuento ?? 0,
    // Cuadre: todo el efectivo cobrado corresponde a comercios, plataforma u operador (Envíos en efectivo).
    cuadra: cobrado === x.aComercios + x.aPlataforma + x.operadorEnviosEfectivo,
    // Efectivo que debería tener el despacho: lo rendido más lo que cobró él mismo, menos lo pagado a repartidores y lo ya entregado a comercios.
    enCajaDelDespachoCentimos: rendido + efectivoDespachador - x.entregadoAComercios,
  };
  const { createHash } = await import("node:crypto");
  const firma = createHash("sha256").update(JSON.stringify({ carrierId, dia, filas, resumen })).digest("hex");
  return { operador: carrierId, fecha: dia, repartidores: filas, resumen, firma, generadoEn: new Date().toISOString() };
}
