import { TASAS_PLAN } from "../lib/planes";
import { getPool } from "../lib/db";
import type { Pool, PoolClient } from "pg";
import { transaction } from "../compra-servidor/validacion";
import { estadoAtencionSede, validarHorarios, validarMotivoPausa, type DiaHorario } from "../lib/horarios";
import { normalizarMediosPago } from "../lib/pagos";
import { validarGruposOpciones } from "../lib/variantes";
import type { Personal, ProductoGestion } from "./modelo";
import { ErrorGestion, requiereDueno, requiereGestion } from "./sesion";

const columnas =
  'id, name AS nombre, price_cents AS "precioCentimos", available AS disponible, image AS imagen, archived AS archivado, version, option_groups AS "gruposOpciones"';
const biblioteca = `SELECT path AS ruta, NULL::text AS nombre FROM branch_menu_images WHERE branch_id=$1
  UNION ALL SELECT '/media/carta/' || id::text AS ruta, nombre FROM imagenes_carta WHERE comercio=$2`;

export async function imagenesDeCarta(personal: Personal) {
  requiereGestion(personal);
  const { rows } = await getPool().query<{ ruta: string; nombre: string | null }>(
    `SELECT * FROM (${biblioteca}) fotos ORDER BY ruta`, [personal.sede, personal.comercio]);
  return rows.map(({ ruta, nombre }) => ({
    ruta,
    nombre: nombre ?? ruta.slice(ruta.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
  }));
}

export async function productos(personal: Personal) {
  requiereGestion(personal);
  return (await getPool().query<ProductoGestion>(`SELECT ${columnas} FROM products WHERE branch_id=$1 ORDER BY archived,id`, [personal.sede])).rows;
}

function validarCampos(datos: Record<string, unknown>) {
  const { nombre, precioCentimos, disponible, archivado, versionEsperada, imagen } = datos;
  if (nombre !== undefined && (typeof nombre !== "string" || !nombre.trim() || nombre.trim().length > 160))
    throw new ErrorGestion(400, "Escribe un nombre de entre 1 y 160 caracteres.");
  if (precioCentimos !== undefined && (typeof precioCentimos !== "number" || !Number.isSafeInteger(precioCentimos) || precioCentimos < 0 || precioCentimos > 2147483647))
    throw new ErrorGestion(400, "Escribe un precio válido en céntimos.");
  if (disponible !== undefined && typeof disponible !== "boolean") throw new ErrorGestion(400, "Indica la disponibilidad.");
  if (archivado !== undefined && typeof archivado !== "boolean") throw new ErrorGestion(400, "Indica si el plato está retirado.");
  if (versionEsperada !== undefined && (typeof versionEsperada !== "number" || !Number.isSafeInteger(versionEsperada) || versionEsperada < 1))
    throw new ErrorGestion(400, "Revisa la versión que intentas editar.");
  if (imagen !== undefined && imagen !== null && (typeof imagen !== "string" || !imagen || imagen.length > 2048))
    throw new ErrorGestion(400, "Elige una foto de la biblioteca.");
}

async function validarImagen(db: Pool | PoolClient, personal: Personal, imagen: unknown) {
  if (imagen == null) return;
  const resultado = await db.query(`SELECT 1 FROM (${biblioteca}) fotos WHERE ruta=$3`, [personal.sede, personal.comercio, imagen]);
  if (!resultado.rowCount) throw new ErrorGestion(400, "Elige una foto de la biblioteca de tu sede.");
}

export async function crearProducto(personal: Personal, datos: Record<string, unknown>) {
  requiereGestion(personal);
  validarCampos(datos);
  if (typeof datos.intento !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(datos.intento))
    throw new ErrorGestion(400, "Identifica el intento de alta del plato.");
  if (typeof datos.nombre !== "string" || typeof datos.precioCentimos !== "number" || typeof datos.disponible !== "boolean")
    throw new ErrorGestion(400, "Completa nombre, precio y disponibilidad.");
  const gruposOpciones = datos.gruposOpciones === undefined
    ? []
    : validarGruposOpciones(datos.gruposOpciones, datos.disponible, msg => new ErrorGestion(400, msg));
  const alta = {
    nombre: datos.nombre.trim(),
    precio: datos.precioCentimos,
    disponible: datos.disponible,
    imagen: datos.imagen ?? null,
    gruposOpciones,
  };
  const firma = JSON.stringify(alta);
  return transaction(getPool(), async cliente => {
    await validarImagen(cliente, personal, alta.imagen);
    const { rows } = await cliente.query<ProductoGestion>(`INSERT INTO products
      (id,branch_id,name,price_cents,available,image,option_groups,creation_attempt,creation_data)
      VALUES ('plato-' || gen_random_uuid()::text,$1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb)
      ON CONFLICT (branch_id,creation_attempt) DO NOTHING RETURNING ${columnas}`,
    [personal.sede, alta.nombre, alta.precio, alta.disponible, alta.imagen, JSON.stringify(gruposOpciones), datos.intento, firma]);
    if (rows[0]) return rows[0];
    const previa = await cliente.query<ProductoGestion>(`SELECT ${columnas} FROM products
      WHERE branch_id=$1 AND creation_attempt=$2 AND creation_data=$3::jsonb`, [personal.sede, datos.intento, firma]);
    if (!previa.rows[0]) throw new ErrorGestion(409, "Ese intento ya corresponde a otro plato. Revisa la carta antes de continuar.");
    return previa.rows[0];
  });
}

export async function publicarProducto(personal: Personal, id: string, cambio: Record<string, unknown>) {
  requiereGestion(personal);
  validarCampos(cambio);
  const { nombre, precioCentimos, disponible, archivado, versionEsperada, imagen, gruposOpciones } = cambio;
  if ([nombre, precioCentimos, disponible, archivado, imagen, gruposOpciones].every(campo => campo === undefined))
    throw new ErrorGestion(400, "Indica el cambio que deseas publicar.");
  return transaction(getPool(), async cliente => {
    const actual = await cliente.query<ProductoGestion>(`SELECT ${columnas} FROM products WHERE branch_id=$1 AND id=$2 FOR UPDATE`, [personal.sede, id]);
    const plato = actual.rows[0];
    if (!plato) throw new ErrorGestion(404, "Producto no encontrado en tu sede.");
    if (versionEsperada !== undefined && versionEsperada !== plato.version)
      throw new ErrorGestion(409, "El plato cambió en otra sesión. Actualiza la carta para revisar los cambios.");
    const disponibleFinal = typeof disponible === "boolean" ? disponible : plato.disponible;
    const gruposFinales = gruposOpciones !== undefined
      ? validarGruposOpciones(gruposOpciones, disponibleFinal, msg => new ErrorGestion(400, msg))
      : disponibleFinal && !plato.disponible && plato.gruposOpciones.length > 0
        ? validarGruposOpciones(plato.gruposOpciones, true, msg => new ErrorGestion(400, msg))
        : plato.gruposOpciones;
    await validarImagen(cliente, personal, imagen);
    return (await cliente.query<ProductoGestion>(`UPDATE products SET name=$3,price_cents=$4,available=$5,image=$6,archived=$7,option_groups=$8::jsonb,version=version+1
      WHERE branch_id=$1 AND id=$2 RETURNING ${columnas}`, [personal.sede, id,
      typeof nombre === "string" ? nombre.trim() : plato.nombre, precioCentimos ?? plato.precioCentimos,
      disponibleFinal, imagen === undefined ? plato.imagen : imagen, archivado ?? plato.archivado, JSON.stringify(gruposFinales)])).rows[0];
  });
}

const tasas = TASAS_PLAN;
export async function configuracion(personal: Personal) {
  requiereDueno(personal);
  const { rows } = await getPool().query(
    `SELECT m.design AS diseno, m.plan, m.rate_bps AS "tasaPuntos", b.payment_methods AS "mediosPago",
       b.wallet_phone AS "celularBilletera", b.wallet_holder AS "titularBilletera"
     FROM merchants m JOIN branches b ON b.merchant_id=m.id WHERE m.id=$1 AND b.id=$2`,
    [personal.comercio, personal.sede],
  );
  const familia = rows[0].diseno.split("-v")[0];
  return { ...rows[0], disenos: [familia + "-v1", familia + "-v2"] };
}

export async function atencion(personal: Personal) {
  requiereGestion(personal);
  const { rows } = await getPool().query<{
    horarios: DiaHorario[] | null;
    pedidosPausados: boolean;
    deliveryPausado: boolean;
    motivoPausa: string;
  }>(
    `SELECT schedule AS horarios, orders_paused AS "pedidosPausados",
            delivery_paused AS "deliveryPausado", pause_reason AS "motivoPausa"
     FROM branches WHERE merchant_id=$1 AND id=$2`,
    [personal.comercio, personal.sede],
  );
  if (!rows[0]) throw new ErrorGestion(404, "Sede no encontrada.");
  return estadoAtencionSede(rows[0]);
}

export async function actualizarAtencion(personal: Personal, cambio: Record<string, unknown>) {
  requiereGestion(personal);
  const { horarios, pedidosPausados, deliveryPausado, motivoPausa } = cambio;
  if ([horarios, pedidosPausados, deliveryPausado, motivoPausa].every(v => v === undefined)) {
    throw new ErrorGestion(400, "Indica qué cambio de atención deseas guardar.");
  }
  if (horarios !== undefined) requiereDueno(personal);
  const horariosValidos = horarios === undefined
    ? null
    : validarHorarios(horarios, msg => new ErrorGestion(400, msg));
  if (pedidosPausados !== undefined && typeof pedidosPausados !== "boolean") {
    throw new ErrorGestion(400, "Indica si los pedidos están pausados.");
  }
  if (deliveryPausado !== undefined && typeof deliveryPausado !== "boolean") {
    throw new ErrorGestion(400, "Indica si el delivery está pausado.");
  }
  const motivoValido = motivoPausa === undefined
    ? null
    : validarMotivoPausa(motivoPausa, msg => new ErrorGestion(400, msg));

  const { rows } = await getPool().query<{
    horarios: DiaHorario[] | null;
    pedidosPausados: boolean;
    deliveryPausado: boolean;
    motivoPausa: string;
  }>(
    `UPDATE branches
     SET schedule = COALESCE($3::jsonb, schedule),
         orders_paused = COALESCE($4, orders_paused),
         delivery_paused = COALESCE($5, delivery_paused),
         pause_reason = COALESCE($6, pause_reason)
     WHERE merchant_id=$1 AND id=$2
     RETURNING schedule AS horarios, orders_paused AS "pedidosPausados",
               delivery_paused AS "deliveryPausado", pause_reason AS "motivoPausa"`,
    [
      personal.comercio,
      personal.sede,
      horariosValidos ? JSON.stringify(horariosValidos) : null,
      pedidosPausados ?? null,
      deliveryPausado ?? null,
      motivoValido,
    ],
  );
  if (!rows[0]) throw new ErrorGestion(404, "Sede no encontrada.");
  return estadoAtencionSede(rows[0]);
}

export async function configurar(personal: Personal, cambio: Record<string, unknown>) {
  const actual = await configuracion(personal);
  const { diseno, plan, mediosPago, celularBilletera, titularBilletera } = cambio;
  // 014: celular y titular de Yape/Plin que verá el comprador; vacío los retira.
  const celular = celularBilletera === undefined ? undefined : celularBilletera === null || celularBilletera === "" ? null
    : typeof celularBilletera === "string" && /^9\d{8}$/.test(celularBilletera.replace(/\s/g, "")) ? celularBilletera.replace(/\s/g, "") : false;
  if (celular === false) throw new ErrorGestion(400, "El celular de Yape o Plin tiene 9 dígitos y empieza con 9.");
  const titular = titularBilletera === undefined ? undefined : titularBilletera === null || titularBilletera === "" ? null
    : typeof titularBilletera === "string" && titularBilletera.trim().length >= 3 && titularBilletera.trim().length <= 80 ? titularBilletera.trim() : false;
  if (titular === false) throw new ErrorGestion(400, "Escribe el nombre del titular (3 a 80 caracteres).");
  if (diseno !== undefined && !actual.disenos.includes(diseno)) throw new ErrorGestion(400, "Elige un diseño disponible para tu comercio.");
  if (plan !== undefined && (typeof plan !== "string" || !Object.hasOwn(tasas, plan))) throw new ErrorGestion(400, "Elige un plan disponible.");
  const medios = mediosPago === undefined ? null : normalizarMediosPago(mediosPago);
  if (mediosPago !== undefined && !medios) {
    throw new ErrorGestion(400, "Elige al menos un medio de pago permitido (efectivo, yape o plin).");
  }
  await transaction(getPool(), async cliente => {
    if (diseno !== undefined || plan !== undefined) {
      // 022: el cambio de plan del dueño queda en el historial que usa la mensualidad.
      if (plan !== undefined && plan !== actual.plan) await cliente.query(
        "INSERT INTO plan_changes(merchant_id,plan_before,plan_after,changed_by) VALUES($1,$2,$3,$4)",
        [personal.comercio, actual.plan, plan, "dueno:" + personal.login]);
      await cliente.query(`UPDATE merchants SET design=COALESCE($2,design),plan=COALESCE($3,plan),
        rate_bps=COALESCE($4,rate_bps) WHERE id=$1`, [personal.comercio, diseno ?? null, plan ?? null, plan ? tasas[plan as keyof typeof tasas] : null]);
    }
    if (celular !== undefined || titular !== undefined) {
      await cliente.query(`UPDATE branches SET wallet_phone=CASE WHEN $3 THEN $4 ELSE wallet_phone END,
        wallet_holder=CASE WHEN $5 THEN $6 ELSE wallet_holder END WHERE id=$1 AND merchant_id=$2`,
      [personal.sede, personal.comercio, celular !== undefined, celular ?? null, titular !== undefined, titular ?? null]);
    }
    if (medios) {
      await cliente.query("UPDATE branches SET payment_methods=$2 WHERE id=$1 AND merchant_id=$3", [personal.sede, medios, personal.comercio]);
    }
  });
  return configuracion(personal);
}
