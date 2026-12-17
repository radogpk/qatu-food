import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";

type Datos = Record<string, unknown>;
type Personal = { login: string; sede: string; rol: string };
type Viaje = {
  id: string; referencia: string; pedido_ficticio: string; estado: string; motivo: string | null;
  branch_id: string; product_id: string; producto: string; cantidad: number; origen: string; dia: string;
  zona: string; franja: string; subtotal: number; envio: number; operador: number; comision: number;
  vence: Date; solicitud_clave: string | null;
};
export class ErrorEnsayo extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
function texto(dato: unknown, campo: string, max = 160) {
  if (typeof dato !== "string" || !dato.trim() || dato.trim().length > max) throw new ErrorEnsayo(400, "Revisa " + campo + ".");
  return dato.trim();
}
function uuid(dato: unknown) {
  if (typeof dato !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(dato)) throw new ErrorEnsayo(400, "El identificador del intento es inválido.");
  return dato.toLowerCase();
}
function entero(dato: unknown, minimo: number) {
  if (typeof dato !== "number" || !Number.isSafeInteger(dato) || dato < minimo || dato > 2147483647) throw new ErrorEnsayo(400, "Revisa las cantidades e importes del ensayo.");
  return dato;
}
const huella = (datos: unknown[]) => createHash("sha256").update(JSON.stringify(datos)).digest("hex");
async function transaccion<T>(pool: Pool, tarea: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const valor = await tarea(client);
    await client.query("COMMIT");
    return valor;
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
}
function acceso(personal: Personal, financiero = false) {
  if (!["dueno","encargado"].includes(personal.rol) || (financiero && personal.rol !== "dueno")) {
    throw new ErrorEnsayo(403, "Tu rol no tiene acceso a esta operación de ensayo.");
  }
}

export async function catalogoEnsayo(pool: Pool) {
  const productos = await pool.query(`SELECT p.id,p.name AS nombre,p.price_cents AS precio,b.id AS sede,m.name AS comercio
    FROM products p JOIN branches b ON b.id=p.branch_id JOIN merchants m ON b.merchant_id=m.id
    WHERE m.published AND p.available AND NOT p.archived ORDER BY m.name,p.id`);
  const franjas = await pool.query("SELECT zona,franja FROM ensayo_tarifas ORDER BY zona,franja");
  const fecha = await pool.query("SELECT (now() AT TIME ZONE 'America/Lima')::date::text AS dia");
  return { productos: productos.rows, franjas: franjas.rows, dia: fecha.rows[0].dia };
}
function mostrarCotizacion(v: { token: string; subtotal: number; envio: number; vence: Date }) {
  return { token: v.token, subtotal: v.subtotal, envio: v.envio, total: v.subtotal + v.envio, vence: v.vence };
}
export async function cotizar(pool: Pool, datos: Datos) {
  const clave = uuid(datos.clave);
  const sede = texto(datos.sede, "la sede");
  const producto = texto(datos.producto, "el producto");
  const cantidad = entero(datos.cantidad, 1);
  const origen = texto(datos.origen, "el canal");
  const zona = texto(datos.zona, "la zona");
  const franja = texto(datos.franja, "la franja");
  const dia = texto(datos.dia, "la fecha", 10);
  const instante = new Date(dia + "T12:00:00Z");
  if (!["directo","marketplace"].includes(origen) || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(instante.getTime()) || instante.toISOString().slice(0,10) !== dia)
    throw new ErrorEnsayo(400, "Revisa la fecha y el canal elegidos.");
  const firma = huella([sede,producto,cantidad,origen,zona,franja,dia]);
  return transaccion(pool, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,2))", [clave]);
    const previa = (await client.query("SELECT * FROM ensayo_repartos WHERE cotizacion_clave=$1", [clave])).rows[0];
    if (previa) {
      if (previa.cotizacion_huella !== firma) throw new ErrorEnsayo(409,"La clave ya corresponde a otra cotización.");
      return mostrarCotizacion(previa);
    }
    const tarifa = (await client.query("SELECT * FROM ensayo_tarifas WHERE zona=$1 AND franja=$2", [zona,franja])).rows[0];
    if (!tarifa) throw new ErrorEnsayo(409, "Fuera de cobertura para esta zona y franja de ensayo.");
    const p = (await client.query(`SELECT p.name,p.price_cents,m.rate_bps FROM products p JOIN branches b ON b.id=p.branch_id
       JOIN merchants m ON m.id=b.merchant_id WHERE p.id=$1 AND b.id=$2 AND m.published AND p.available AND NOT p.archived FOR SHARE OF p,m`, [producto,sede])).rows[0];
    if (!p) throw new ErrorEnsayo(409,"Este producto no está disponible en la sede elegida.");
    await client.query("INSERT INTO ensayo_cupos(zona,franja,dia,limite) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", [zona,franja,dia,tarifa.cupo]);
    const cupo = (await client.query("SELECT limite,ocupados FROM ensayo_cupos WHERE zona=$1 AND franja=$2 AND dia=$3", [zona,franja,dia])).rows[0];
    if (cupo.ocupados >= cupo.limite) throw new ErrorEnsayo(409,"Sin cupo para la franja. Puedes elegir otra o usar recojo.");
    const subtotal = p.price_cents * cantidad;
    entero(subtotal + tarifa.envio, 0);
    const comision = origen === "directo" ? 0 : Math.floor((subtotal * p.rate_bps + 5000) / 10000);
    const ref = randomBytes(8).toString("hex").toUpperCase();
    const registro = await client.query(`INSERT INTO ensayo_repartos(cotizacion_clave,cotizacion_huella,referencia,pedido_ficticio,
       branch_id,product_id,producto,cantidad,origen,zona,franja,dia,subtotal,envio,operador,comision)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING token,subtotal,envio,vence`,
       [clave,firma,"ENV-"+ref,"SIM-"+ref,sede,producto,p.name,cantidad,origen,zona,franja,dia,subtotal,tarifa.envio,tarifa.operador,comision]);
    return mostrarCotizacion(registro.rows[0]);
  });
}

export async function solicitar(pool: Pool, datos: Datos) {
  const clave = uuid(datos.clave);
  const token = uuid(datos.token);
  return transaccion(pool, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,3))", [clave]);
    const repetida = (await client.query("SELECT token FROM ensayo_repartos WHERE solicitud_clave=$1", [clave])).rows[0];
    if (repetida && repetida.token !== token) throw new ErrorEnsayo(409,"Esta clave ya corresponde a otra cotización.");
    const viaje = (await client.query<Viaje>("SELECT * FROM ensayo_repartos WHERE token=$1 FOR UPDATE", [token])).rows[0];
    if (!viaje) throw new ErrorEnsayo(404, "La cotización no existe.");
    if (viaje.solicitud_clave && viaje.solicitud_clave !== clave) throw new ErrorEnsayo(409, "Esta cotización ya tiene una solicitud.");
    if (!viaje.solicitud_clave) {
      if (viaje.vence.getTime() <= Date.now()) throw new ErrorEnsayo(409, "La cotización venció. Solicita otra.");
      const disponible = await client.query(`SELECT 1 FROM products p JOIN branches b ON b.id=p.branch_id JOIN merchants m ON m.id=b.merchant_id
        WHERE p.id=$1 AND p.branch_id=$2 AND p.available AND NOT p.archived AND m.published AND p.price_cents=$3 FOR SHARE OF p,m`, [viaje.product_id,viaje.branch_id,viaje.subtotal/viaje.cantidad]);
      if (!disponible.rowCount) throw new ErrorEnsayo(409, "La carta ha cambiado. Solicita otra cotización.");
      await client.query("UPDATE ensayo_repartos SET solicitud_clave=$2,estado='solicitado' WHERE id=$1", [viaje.id,clave]);
    }
    return { referencia: viaje.referencia, pedido: viaje.pedido_ficticio };
  });
}

export async function turno(pool: Pool, personal: Personal) {
  acceso(personal);
  const { rows } = await pool.query(
    `SELECT v.referencia,v.pedido_ficticio AS pedido,v.producto,v.cantidad,v.origen,v.zona,v.franja,v.dia::text,
       v.estado,v.motivo, v.subtotal,v.envio,v.operador,v.comision,c.rendido,a.importe AS ajuste,a.motivo AS motivo_ajuste
     FROM ensayo_repartos v LEFT JOIN ensayo_cierres c ON c.reparto_id=v.id LEFT JOIN ensayo_ajustes a ON a.reparto_id=v.id
     WHERE v.branch_id=$1 AND v.solicitud_clave IS NOT NULL ORDER BY v.creado DESC,v.referencia`, [personal.sede]);
  const viajes = rows.map(v => {
    const { subtotal,envio,operador,comision,rendido,ajuste,motivo_ajuste,...publicoTurno } = v;
    if (personal.rol !== "dueno") return publicoTurno;
    const esperado = subtotal + envio;
    const finanzas = { esperado,comercio: subtotal - comision,operador,comision,despacho: envio-operador,rendido,ajuste,
      motivoAjuste: motivo_ajuste,diferencia: rendido === null ? null : rendido + (ajuste ?? 0) - esperado };
    return { ...publicoTurno, finanzas };
  });
  return { personal: { login: personal.login, sede: personal.sede, rol: personal.rol }, viajes };
}

const secuencia: Record<string, { desde: string[], hacia: string }> = {
  aceptar: { desde: ["solicitado"], hacia: "aceptado" },
  rechazar: { desde: ["solicitado"], hacia: "rechazado" },
  retirar: { desde: ["aceptado"], hacia: "retirado" },
  entregar: { desde: ["retirado"], hacia: "entregado" },
  incidencia: { desde: ["aceptado","retirado"], hacia: "incidencia" },
};
export async function operar(pool: Pool, personal: Personal, referencia: string, datos: Datos) {
  const clave = uuid(datos.clave);
  const accion = texto(datos.accion, "la acción");
  const financiera = ["cerrar","ajustar"].includes(accion);
  acceso(personal, financiera);
  const paso = Object.hasOwn(secuencia, accion) ? secuencia[accion] : undefined;
  if (!financiera && !paso) throw new ErrorEnsayo(400,"Acción desconocida.");
  const motivo = ["rechazar","incidencia","ajustar"].includes(accion) ? texto(datos.motivo, "el motivo", 300) : null;
  const importe = financiera ? entero(datos.importe,accion === "cerrar" ? 0 : -2147483647) : null;
  const firma = huella([accion,motivo,importe]);
  return transaccion(pool, async client => {
    const v = (await client.query<Viaje>(`SELECT *,dia::text AS dia FROM ensayo_repartos
      WHERE referencia=$1 AND branch_id=$2 AND solicitud_clave IS NOT NULL FOR UPDATE`, [referencia,personal.sede])).rows[0];
    if (!v) throw new ErrorEnsayo(404, "No se encontró la referencia para esta sede.");
    const previo = (await client.query("SELECT huella FROM ensayo_eventos WHERE reparto_id=$1 AND clave=$2",[v.id,clave])).rows[0];
    if (previo) {
      if (previo.huella !== firma) throw new ErrorEnsayo(409,"La clave del aviso ya se usó con otros datos.");
      return { referencia: v.referencia };
    }
    if (financiera) {
      if (v.estado !== "entregado") throw new ErrorEnsayo(409,"Solo se rinden contraentregas completadas.");
      const cierre = (await client.query("SELECT rendido FROM ensayo_cierres WHERE reparto_id=$1",[v.id])).rows[0];
      if (accion === "cerrar") {
        if (cierre) throw new ErrorEnsayo(409,"Ya existe una rendición para esta referencia.");
        await client.query("INSERT INTO ensayo_cierres(reparto_id,rendido,actor) VALUES($1,$2,$3)",[v.id,importe,personal.login]);
      } else {
        if (!cierre) throw new ErrorEnsayo(409,"Registra primero la rendición observada.");
        if ((await client.query("SELECT 1 FROM ensayo_ajustes WHERE reparto_id=$1",[v.id])).rowCount)
          throw new ErrorEnsayo(409,"Ya existe un ajuste para esta referencia.");
        if (!importe || v.subtotal + v.envio - cierre.rendido !== importe)
          throw new ErrorEnsayo(409,"El ajuste debe explicar exactamente la diferencia de la rendición.");
        await client.query("INSERT INTO ensayo_ajustes(reparto_id,importe,motivo,actor) VALUES($1,$2,$3,$4)",[v.id,importe,motivo,personal.login]);
      }
    } else if (paso) {
      if (!paso.desde.includes(v.estado)) throw new ErrorEnsayo(409,"Esta acción no corresponde al estado actual.");
      let estado = paso.hacia;
      let causa = motivo;
      if (accion === "aceptar") {
        const cupo = await client.query("UPDATE ensayo_cupos SET ocupados=ocupados+1 WHERE zona=$1 AND franja=$2 AND dia=$3 AND ocupados<limite", [v.zona,v.franja,v.dia]);
        if (!cupo.rowCount) { estado = "rechazado"; causa = "Sin cupo en la franja de ensayo."; }
      }
      if (accion === "incidencia" && v.estado === "aceptado") {
        await client.query("UPDATE ensayo_cupos SET ocupados=ocupados-1 WHERE zona=$1 AND franja=$2 AND dia=$3", [v.zona,v.franja,v.dia]);
      }
      await client.query("UPDATE ensayo_repartos SET estado=$2,motivo=$3 WHERE id=$1", [v.id,estado,causa]);
    }
    await client.query("INSERT INTO ensayo_eventos(reparto_id,clave,accion,huella,actor,detalle) VALUES($1,$2,$3,$4,$5,$6)",
      [v.id,clave,accion,firma,personal.login,motivo]);
    return { referencia: v.referencia };
  });
}
