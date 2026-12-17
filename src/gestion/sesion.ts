import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { claveCorrecta, claveValida, hashClave, huella } from "../lib/claves";
import { getPool } from "../lib/db";
import type { Personal } from "./modelo";

const cookie = "ayp_gestion";
const vigencia = 8 * 60 * 60;

export class ErrorGestion extends Error {
  readonly status: number;
  readonly codigo?: string;
  constructor(status: number, mensaje: string, codigo?: string) {
    super(mensaje);
    this.status = status;
    if (codigo) this.codigo = codigo;
  }
}

export async function autenticar(login: unknown, password: unknown) {
  if (typeof login !== "string" || login.length > 128 || typeof password !== "string" || password.length > 256) {
    throw new ErrorGestion(400, "Revisa los datos de acceso.");
  }
  const { rows } = await getPool().query("SELECT id, password_hash, active FROM staff WHERE login = $1", [login.trim()]);
  // Se compara siempre la clave para no revelar por el tiempo de respuesta si la cuenta existe o está desactivada.
  const correcta = await claveCorrecta(password, rows[0]?.password_hash);
  if (!correcta || !rows[0]?.active) throw new ErrorGestion(401, "Usuario o contraseña incorrectos.");
  const token = randomBytes(32).toString("hex");
  await getPool().query(
    "INSERT INTO staff_sessions (token_hash, staff_id, expires_at) VALUES ($1, $2, now() + interval '8 hours')",
    [huella(token), rows[0].id],
  );
  return token;
}

export function ponerCookie(respuesta: NextResponse, request: NextRequest, token: string) {
  respuesta.cookies.set(cookie, token, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: token ? vigencia : 0,
  });
}

/**
 * Personal de la sesión. Tras un restablecimiento de acceso solo se permite consultar la sesión
 * y cambiar la clave (`permitirCambioPendiente`); cualquier otra operación responde 403.
 */
export async function personalActual(request: NextRequest, opciones: { permitirCambioPendiente?: boolean } = {}): Promise<Personal> {
  const token = request.cookies.get(cookie)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) throw new ErrorGestion(401, "Inicia sesión para entrar al panel.");
  const { rows } = await getPool().query<Personal>(`
    SELECT u.login, u.role AS rol, b.id AS sede, b.name AS "nombreSede",
           m.id AS comercio, m.slug, m.name AS "nombreComercio", u.must_change_password AS "debeCambiarClave"
    FROM staff_sessions s JOIN staff u ON u.id = s.staff_id AND u.active
    JOIN branches b ON b.id = u.branch_id JOIN merchants m ON m.id = b.merchant_id
    WHERE s.token_hash = $1 AND s.expires_at > now()`, [huella(token)]);
  if (!rows[0]) throw new ErrorGestion(401, "La sesión terminó. Vuelve a ingresar.");
  if (rows[0].debeCambiarClave && !opciones.permitirCambioPendiente) {
    throw new ErrorGestion(403, "Cambia la clave temporal antes de continuar.", "CAMBIO_CLAVE_REQUERIDO");
  }
  return rows[0];
}

export async function cambiarClave(request: NextRequest, datos: Record<string, unknown>) {
  const personal = await personalActual(request, { permitirCambioPendiente: true });
  const { claveActual, claveNueva } = datos;
  if (typeof claveActual !== "string" || claveActual.length > 256) throw new ErrorGestion(400, "Escribe tu clave actual.");
  if (!claveValida(claveNueva)) {
    throw new ErrorGestion(400, "La nueva clave debe tener de 12 a 128 caracteres, con letras y al menos un número o símbolo.");
  }
  if (claveNueva === claveActual) throw new ErrorGestion(400, "La nueva clave debe ser distinta de la actual.");
  const { rows } = await getPool().query("SELECT id, password_hash FROM staff WHERE login = $1 AND active", [personal.login]);
  if (!rows[0] || !await claveCorrecta(claveActual, rows[0].password_hash)) throw new ErrorGestion(400, "La clave actual no coincide.");
  const token = request.cookies.get(cookie)?.value ?? "";
  await getPool().query("UPDATE staff SET password_hash = $2, must_change_password = false WHERE id = $1", [rows[0].id, await hashClave(claveNueva)]);
  // Cierra las demás sesiones abiertas con la clave anterior; conserva la actual.
  await getPool().query("DELETE FROM staff_sessions WHERE staff_id = $1 AND token_hash <> $2", [rows[0].id, huella(token)]);
  return { ok: true };
}

export async function cerrarSesion(request: NextRequest) {
  const token = request.cookies.get(cookie)?.value;
  if (token) await getPool().query("DELETE FROM staff_sessions WHERE token_hash = $1", [huella(token)]);
}

export function requiereGestion(personal: Personal) {
  if (personal.rol === "cocina") throw new ErrorGestion(403, "Tu rol no tiene acceso a esta función.");
}

export function requiereDueno(personal: Personal) {
  if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño puede configurar el comercio.");
}
