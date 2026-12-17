import { MARCA } from '../marca';
import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { ErrorGestion } from "../gestion/sesion";
import { claveCorrecta, claveTemporal, hashClave, huella } from "../lib/claves";
import { getPool } from "../lib/db";
import { CUOTAS_PLAN, esPlan, PLANES, TASAS_PLAN } from "../lib/planes";
import { versionLegalActual } from "../piloto/legales";

const cookie = "ayp_admin";
const vigencia = 4 * 60 * 60;
export const FAMILIAS_DISENO = ["polleria", "pizzeria", "general"] as const;
export const DISENOS = FAMILIAS_DISENO.flatMap(f => [f + "-v1", f + "-v2"]);
export const ROLES = ["dueno", "encargado", "cocina"] as const;
type Rol = typeof ROLES[number];

export type Administrador = { id: string; login: string };

// ---------- Sesión del administrador (separada de la del personal de los comercios) ----------

export async function autenticarAdmin(login: unknown, password: unknown) {
  if (typeof login !== "string" || login.length > 128 || typeof password !== "string" || password.length > 256) {
    throw new ErrorGestion(400, "Revisa los datos de acceso.");
  }
  const { rows } = await getPool().query("SELECT id, password_hash, active FROM platform_admins WHERE login=$1", [login.trim()]);
  const correcta = await claveCorrecta(password, rows[0]?.password_hash);
  if (!correcta || !rows[0]?.active) throw new ErrorGestion(401, "Usuario o contraseña incorrectos.");
  const token = randomBytes(32).toString("hex");
  await getPool().query("INSERT INTO platform_admin_sessions(token_hash, admin_id, expires_at) VALUES($1,$2, now() + interval '4 hours')",
    [huella(token), rows[0].id]);
  return token;
}

export function ponerCookieAdmin(respuesta: NextResponse, request: NextRequest, token: string) {
  respuesta.cookies.set(cookie, token, {
    httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: token ? vigencia : 0,
  });
}

export async function adminActual(request: NextRequest): Promise<Administrador> {
  const token = request.cookies.get(cookie)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) throw new ErrorGestion(401, `Inicia sesión como administrador de ${MARCA.nombre}.`);
  const { rows } = await getPool().query<Administrador>(`SELECT a.id, a.login FROM platform_admin_sessions s
    JOIN platform_admins a ON a.id = s.admin_id AND a.active WHERE s.token_hash=$1 AND s.expires_at > now()`, [huella(token)]);
  if (!rows[0]) throw new ErrorGestion(401, "La sesión de administración terminó. Vuelve a ingresar.");
  return rows[0];
}

export async function cerrarSesionAdmin(request: NextRequest) {
  const token = request.cookies.get(cookie)?.value;
  if (token) await getPool().query("DELETE FROM platform_admin_sessions WHERE token_hash=$1", [huella(token)]);
}

// ---------- Validación ----------

function texto(valor: unknown, campo: string, max: number, min = 1) {
  if (typeof valor !== "string" || valor.trim().length < min || valor.trim().length > max) {
    throw new ErrorGestion(400, `Revisa ${campo} (${min} a ${max} caracteres).`);
  }
  return valor.trim().replace(/\s+/g, " ");
}
function slug(valor: unknown) {
  if (typeof valor !== "string" || !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(valor)) {
    throw new ErrorGestion(400, "El identificador web usa de 3 a 40 letras minúsculas, números o guiones (sin tildes ni espacios).");
  }
  return valor;
}
function dominio(valor: unknown, porDefecto: string) {
  if (valor === undefined || valor === null || valor === "") return porDefecto;
  if (typeof valor !== "string" || valor.length > 120 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(valor)) {
    throw new ErrorGestion(400, "Escribe un dominio válido, por ejemplo mipolleria.test o mipolleria.pe.");
  }
  return valor;
}
function loginPersonal(valor: unknown) {
  if (typeof valor !== "string" || !/^[a-z0-9][a-z0-9._-]{2,39}$/.test(valor)) {
    throw new ErrorGestion(400, "El usuario usa de 3 a 40 letras minúsculas, números, puntos, guiones o guiones bajos.");
  }
  return valor;
}
function rol(valor: unknown): Rol {
  if (!ROLES.includes(valor as Rol)) throw new ErrorGestion(400, "Elige un rol: dueño, encargado o cocina.");
  return valor as Rol;
}
function razonSocial(valor: unknown) {
  return valor === undefined || valor === null || valor === "" ? null : texto(valor, "la razón social", 160, 3);
}
function ruc(valor: unknown) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || !/^(10|15|17|20)\d{9}$/.test(valor)) throw new ErrorGestion(400, "El RUC tiene 11 dígitos y empieza con 10, 15, 17 o 20.");
  return valor;
}
function motivo(valor: unknown) {
  return valor === undefined || valor === null || valor === "" ? null : texto(valor, "el motivo", 300);
}

export async function auditar(db: PoolClient, admin: Administrador, accion: string, entidad: string, entidadId: string,
  comercioId: string | null, antes: unknown, despues: unknown, razon: string | null = null) {
  await db.query(`INSERT INTO admin_audit(actor,accion,entidad,entidad_id,comercio_id,antes,despues,motivo)
    VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`,
  [admin.login, accion, entidad, entidadId, comercioId, antes === null ? null : JSON.stringify(antes),
    despues === null ? null : JSON.stringify(despues), razon]);
}

export async function enTransaccion<T>(operacion: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await getPool().connect();
  try {
    await db.query("BEGIN");
    const resultado = await operacion(db);
    await db.query("COMMIT");
    return resultado;
  } catch (error) {
    await db.query("ROLLBACK");
    const codigo = (error as { code?: string }).code;
    if (codigo === "23505") throw new ErrorGestion(409, "Ya existe un comercio, dominio, sede o usuario con ese identificador.", "DUPLICADO");
    throw error;
  } finally {
    db.release();
  }
}

const nuevoId = (prefijo: string) => prefijo + randomBytes(3).toString("hex").toUpperCase();

// ---------- Consultas ----------

export async function listarComercios() {
  const { rows } = await getPool().query(`
    SELECT m.id, m.name AS nombre, m.slug, m.domain AS dominio, m.category AS categoria, m.design AS diseno, m.plan,
      m.rate_bps AS "tasaPuntos", m.published AS publicado, m.created_at AS "creadoEn", m.legal_name AS "razonSocial", m.ruc, m.accompaniment AS acompanamiento,
      EXISTS(SELECT 1 FROM merchant_charges c WHERE c.merchant_id=m.id AND c.kind='activacion') AS "activacionRegistrada",
      COALESCE((SELECT json_agg(json_build_object('id',b.id,'nombre',b.name,'direccion',b.address,
        'ciudad',b.city,'productosDisponibles',(SELECT count(*)::int FROM products p WHERE p.branch_id=b.id AND p.available AND NOT p.archived),
        'personal',COALESCE((SELECT json_agg(json_build_object('login',u.login,'rol',u.role,'activo',u.active,
          'debeCambiarClave',u.must_change_password) ORDER BY u.role,u.login) FROM staff u WHERE u.branch_id=b.id),'[]'::json))
        ORDER BY b.id) FROM branches b WHERE b.merchant_id=m.id),'[]'::json) AS sedes
    FROM merchants m ORDER BY m.published DESC, m.name`);
  const { rows: ciudades } = await getPool().query("SELECT slug, name AS nombre, region, active AS activa FROM cities ORDER BY active DESC, name");
  return { comercios: rows, planes: PLANES.map(p => ({ plan: p, tasaPuntos: TASAS_PLAN[p], cuotaCentimos: CUOTAS_PLAN[p] })), disenos: DISENOS, ciudades };
}

export async function auditoria(parametros: URLSearchParams) {
  const comercio = parametros.get("comercio");
  const limite = Math.min(200, Math.max(1, Number(parametros.get("limite")) || 100));
  const { rows } = await getPool().query(`SELECT id::text, actor, accion, entidad, entidad_id AS "entidadId", comercio_id AS comercio,
      antes, despues, motivo, creado_en AS "creadoEn" FROM admin_audit
    WHERE ($1::text IS NULL OR comercio_id=$1) ORDER BY admin_audit.id DESC LIMIT $2`, [comercio, limite]);
  return { eventos: rows };
}

// ---------- Altas ----------

async function crearPersonalEn(db: PoolClient, admin: Administrador, sede: string, comercio: string, datos: { login: unknown; rol: unknown }) {
  const login = loginPersonal(datos.login);
  const rolElegido = rol(datos.rol);
  const clave = claveTemporal();
  const id = nuevoId("U");
  await db.query(`INSERT INTO staff(id,login,password_hash,role,branch_id,must_change_password) VALUES($1,$2,$3,$4,$5,true)`,
    [id, login, await hashClave(clave), rolElegido, sede]);
  await auditar(db, admin, "crear_personal", "personal", login, comercio, null, { login, rol: rolElegido, sede });
  return { login, rol: rolElegido, sede, claveTemporal: clave };
}

async function crearSedeEn(db: PoolClient, admin: Administrador, comercio: string, datos: Record<string, unknown>) {
  const nombre = texto(datos.nombre, "el nombre de la sede", 80);
  const direccion = texto(datos.direccion, "la dirección de la sede", 160);
  const { rows: [{ n }] } = await db.query("SELECT count(*)::int + 1 AS n FROM branches WHERE merchant_id=$1", [comercio]);
  const id = comercio + "-" + n;
  // 023 · La sede nace en una ciudad existente (activa o en preparación); por defecto, Huamanga.
  const ciudad = datos.ciudad === undefined || datos.ciudad === "" ? "huamanga" : datos.ciudad;
  const { rowCount } = typeof ciudad === "string" ? await db.query("SELECT 1 FROM cities WHERE slug=$1", [ciudad]) : { rowCount: 0 };
  if (!rowCount) throw new ErrorGestion(400, "Elige una ciudad registrada.", "CIUDAD_INVALIDA");
  await db.query("INSERT INTO branches(id,merchant_id,name,address,city) VALUES($1,$2,$3,$4,$5)", [id, comercio, nombre, direccion, ciudad]);
  await auditar(db, admin, "crear_sede", "sede", id, comercio, null, { id, nombre, direccion, ciudad });
  return { id, nombre, direccion, ciudad: ciudad as string };
}

export async function crearComercio(admin: Administrador, datos: Record<string, unknown>) {
  const nombre = texto(datos.nombre, "el nombre comercial", 80, 2);
  const slugElegido = slug(datos.slug);
  const categoria = texto(datos.categoria ?? "Restaurante", "la categoría", 40);
  if (!esPlan(datos.plan)) throw new ErrorGestion(400, "Elige un plan disponible.");
  const plan = datos.plan;
  const diseno = datos.diseno ?? "general-v1";
  if (typeof diseno !== "string" || !DISENOS.includes(diseno)) throw new ErrorGestion(400, "Elige un diseño disponible.");
  const dominioElegido = dominio(datos.dominio, slugElegido + ".test");
  const legal = razonSocial(datos.razonSocial);
  const rucElegido = ruc(datos.ruc);
  const sede = typeof datos.sede === "object" && datos.sede ? datos.sede as Record<string, unknown> : {};
  const dueno = typeof datos.dueno === "object" && datos.dueno ? datos.dueno as Record<string, unknown> : {};
  return enTransaccion(async db => {
    const id = nuevoId("C");
    await db.query(`INSERT INTO merchants(id,name,slug,domain,design,plan,rate_bps,category,published,legal_name,ruc,legal_version)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,false,$9,$10,$11)`, [id, nombre, slugElegido, dominioElegido, diseno, plan, TASAS_PLAN[plan], categoria, legal, rucElegido, versionLegalActual()]);
    const comercio = { id, nombre, slug: slugElegido, dominio: dominioElegido, categoria, plan, diseno, publicado: false, razonSocial: legal, ruc: rucElegido };
    await auditar(db, admin, "crear_comercio", "comercio", id, id, null, comercio);
    const sedeCreada = await crearSedeEn(db, admin, id, sede);
    const acceso = await crearPersonalEn(db, admin, sedeCreada.id, id, { login: dueno.login, rol: "dueno" });
    return { comercio, sede: sedeCreada, acceso };
  });
}

export async function crearSede(admin: Administrador, comercio: string, datos: Record<string, unknown>) {
  return enTransaccion(async db => {
    const existe = await db.query("SELECT 1 FROM merchants WHERE id=$1 FOR UPDATE", [comercio]);
    if (!existe.rowCount) throw new ErrorGestion(404, "Comercio no encontrado.");
    return crearSedeEn(db, admin, comercio, datos);
  });
}

export async function crearPersonal(admin: Administrador, sede: string, datos: Record<string, unknown>) {
  return enTransaccion(async db => {
    const { rows: [fila] } = await db.query("SELECT merchant_id FROM branches WHERE id=$1", [sede]);
    if (!fila) throw new ErrorGestion(404, "Sede no encontrada.");
    return crearPersonalEn(db, admin, sede, fila.merchant_id, { login: datos.login, rol: datos.rol });
  });
}

// ---------- Cambios ----------

export async function restablecerAcceso(admin: Administrador, login: string, datos: Record<string, unknown>) {
  const razon = motivo(datos.motivo);
  return enTransaccion(async db => {
    const { rows: [u] } = await db.query(`SELECT u.id, u.login, u.role, b.merchant_id FROM staff u JOIN branches b ON b.id=u.branch_id
      WHERE u.login=$1 FOR UPDATE OF u`, [login]);
    if (!u) throw new ErrorGestion(404, "Usuario no encontrado.");
    const clave = claveTemporal();
    await db.query("UPDATE staff SET password_hash=$2, must_change_password=true, active=true WHERE id=$1", [u.id, await hashClave(clave)]);
    const cerradas = await db.query("DELETE FROM staff_sessions WHERE staff_id=$1", [u.id]);
    await auditar(db, admin, "restablecer_acceso", "personal", u.login, u.merchant_id, null,
      { login: u.login, sesionesCerradas: cerradas.rowCount, debeCambiarClave: true }, razon);
    return { login: u.login, claveTemporal: clave, sesionesCerradas: cerradas.rowCount };
  });
}

export async function cambiarPersonal(admin: Administrador, login: string, datos: Record<string, unknown>) {
  if (typeof datos.activo !== "boolean") throw new ErrorGestion(400, "Indica si la cuenta queda activa.");
  const activo = datos.activo;
  const razon = motivo(datos.motivo);
  return enTransaccion(async db => {
    const { rows: [u] } = await db.query(`SELECT u.id, u.login, u.role, u.active, b.merchant_id, m.published FROM staff u
      JOIN branches b ON b.id=u.branch_id JOIN merchants m ON m.id=b.merchant_id WHERE u.login=$1 FOR UPDATE OF u`, [login]);
    if (!u) throw new ErrorGestion(404, "Usuario no encontrado.");
    if (!activo && u.role === "dueno" && u.published) {
      const otros = await db.query(`SELECT 1 FROM staff s JOIN branches b ON b.id=s.branch_id
        WHERE b.merchant_id=$1 AND s.role='dueno' AND s.active AND s.id<>$2`, [u.merchant_id, u.id]);
      if (!otros.rowCount) throw new ErrorGestion(409, "Un comercio publicado necesita al menos un dueño activo.", "SIN_DUENO");
    }
    if (u.active === activo) return { login: u.login, activo };
    await db.query("UPDATE staff SET active=$2 WHERE id=$1", [u.id, activo]);
    if (!activo) await db.query("DELETE FROM staff_sessions WHERE staff_id=$1", [u.id]);
    await auditar(db, admin, activo ? "activar_personal" : "desactivar_personal", "personal", u.login, u.merchant_id,
      { activo: u.active }, { activo }, razon);
    return { login: u.login, activo };
  });
}

export async function cambiarComercio(admin: Administrador, id: string, datos: Record<string, unknown>) {
  const razon = motivo(datos.motivo);
  return enTransaccion(async db => {
    const { rows: [m] } = await db.query(`SELECT id, name AS nombre, category AS categoria, plan, rate_bps AS "tasaPuntos",
      published AS publicado, legal_name AS "razonSocial", ruc FROM merchants WHERE id=$1 FOR UPDATE`, [id]);
    if (!m) throw new ErrorGestion(404, "Comercio no encontrado.");
    const despues = { ...m };
    if (datos.nombre !== undefined) despues.nombre = texto(datos.nombre, "el nombre comercial", 80, 2);
    if (datos.categoria !== undefined) despues.categoria = texto(datos.categoria, "la categoría", 40);
    if (datos.razonSocial !== undefined) despues.razonSocial = razonSocial(datos.razonSocial);
    if (datos.ruc !== undefined) despues.ruc = ruc(datos.ruc);
    if (datos.plan !== undefined) {
      if (!esPlan(datos.plan)) throw new ErrorGestion(400, "Elige un plan disponible.");
      despues.plan = datos.plan;
      despues.tasaPuntos = TASAS_PLAN[datos.plan];
    }
    if (datos.publicado !== undefined) {
      if (typeof datos.publicado !== "boolean") throw new ErrorGestion(400, "Indica si el comercio queda publicado.");
      despues.publicado = datos.publicado;
      if (!datos.publicado && !razon) throw new ErrorGestion(400, "Escribe el motivo para despublicar el comercio.");
      if (datos.publicado && !m.publicado) {
        const { rows: [listo] } = await db.query(`SELECT
            EXISTS (SELECT 1 FROM staff s JOIN branches b ON b.id=s.branch_id WHERE b.merchant_id=$1 AND s.role='dueno' AND s.active) AS dueno,
            EXISTS (SELECT 1 FROM products p JOIN branches b ON b.id=p.branch_id WHERE b.merchant_id=$1 AND p.available AND NOT p.archived) AS carta`, [id]);
        const faltan = [!listo.dueno && "un dueño activo", !listo.carta && "al menos un plato disponible en la carta",
          (!despues.razonSocial || !despues.ruc) && "la razón social y el RUC (se muestran en el Libro de Reclamaciones)"].filter(Boolean);
        if (faltan.length) throw new ErrorGestion(409, "Para publicar falta " + faltan.join(" y ") + ".", "NO_LISTO_PARA_PUBLICAR");
      }
    }
    const cambios = (Object.keys(despues) as (keyof typeof despues)[]).filter(k => despues[k] !== m[k]);
    if (!cambios.length) return despues;
    await db.query("UPDATE merchants SET name=$2, category=$3, plan=$4, rate_bps=$5, published=$6, legal_name=$7, ruc=$8 WHERE id=$1",
      [id, despues.nombre, despues.categoria, despues.plan, despues.tasaPuntos, despues.publicado, despues.razonSocial, despues.ruc]);
    if (cambios.includes("plan")) await db.query("INSERT INTO plan_changes(merchant_id,plan_before,plan_after,changed_by) VALUES($1,$2,$3,$4)",
      [id, m.plan, despues.plan, "admin:" + admin.login]);
    const accion = cambios.includes("publicado") ? (despues.publicado ? "publicar_comercio" : "despublicar_comercio")
      : cambios.includes("plan") ? "cambiar_plan" : "editar_comercio";
    await auditar(db, admin, accion, "comercio", id, id,
      Object.fromEntries(cambios.map(k => [k, m[k]])), Object.fromEntries(cambios.map(k => [k, despues[k]])), razon);
    return despues;
  });
}
