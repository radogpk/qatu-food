import type { NextRequest } from "next/server";
import { getPool } from "./db.ts";
import { obtenerDispositivoSoloLectura } from "./dispositivo.ts";
import { env } from "./entorno.ts";

const registroMemoria = new Map<string, { conteo: number; expira: number }>();

/**
 * 035 A4 / 036 A1 · Obtiene la IP real respetando `QATU_PROXIES_CONFIABLES` (0 por defecto).
 * Si no hay IP confiable devuelve `null` para evitar que todos los usuarios compartan un balde `"directo"`.
 */
export function clienteIp(request: NextRequest): string | null {
  const proxies = Math.max(0, Math.floor(Number(env("PROXIES_CONFIABLES") || 0) || 0));
  if (proxies > 0) {
    const xff = request.headers.get("x-forwarded-for");
    if (xff) {
      const lista = xff.split(",").map(s => s.trim()).filter(Boolean);
      if (lista.length > 0) {
        const idx = Math.max(0, lista.length - proxies);
        return lista[idx] ?? lista[0];
      }
    }
    const real = request.headers.get("x-real-ip")?.trim();
    if (real) return real;
  }
  const reqIp = (request as unknown as { ip?: string }).ip;
  return reqIp || null;
}

function excedeLimiteMemoria(id: string, maxPeticiones: number, ventanaMs: number): boolean {
  const ahora = Date.now();
  if (registroMemoria.size > 5000) {
    for (const [k, v] of registroMemoria) {
      if (v.expira <= ahora) registroMemoria.delete(k);
    }
  }
  const actual = registroMemoria.get(id);
  if (!actual || actual.expira <= ahora) {
    registroMemoria.set(id, { conteo: 1, expira: ahora + ventanaMs });
    return false;
  }
  actual.conteo += 1;
  return actual.conteo > maxPeticiones;
}

async function verificarBalde(id: string, maxPeticiones: number, ventanaMs: number, claveLog: string): Promise<boolean> {
  const expira = new Date(Date.now() + ventanaMs).toISOString();
  try {
    const pool = getPool();
    const { rows: [r] } = await pool.query<{ count: number }>(
      `INSERT INTO rate_limits(key, count, expires_at)
       VALUES($1, 1, $2::timestamptz)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.expires_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
         expires_at = CASE WHEN rate_limits.expires_at <= now() THEN EXCLUDED.expires_at ELSE rate_limits.expires_at END
       RETURNING count`,
      [id, expira],
    );
    return (r?.count ?? 1) > maxPeticiones;
  } catch {
    console.warn(JSON.stringify({ nivel: "warn", evento: "limite_respaldo_memoria", clave: claveLog }));
    return excedeLimiteMemoria(id, maxPeticiones, ventanaMs);
  }
}

/**
 * 035 B1 / 036 A1 · Límite compartido en PostgreSQL (tabla UNLOGGED `rate_limits`).
 * Si no hay IP confiable: usa la cookie/cabecera de dispositivo `qf_dev`; si tampoco hay, un balde global 50×.
 */
export async function excedeLimite(
  request: NextRequest,
  clave: string,
  maxPeticiones: number,
  ventanaMs: number,
): Promise<boolean> {
  if (env("SIN_LIMITE") === "1") return false;
  const ip = clienteIp(request);
  if (ip) {
    return verificarBalde(`${clave}:ip:${ip}`, maxPeticiones, ventanaMs, clave);
  }
  const dispositivo = obtenerDispositivoSoloLectura(request);
  if (dispositivo) {
    return verificarBalde(`${clave}:dev:${dispositivo}`, maxPeticiones, ventanaMs, clave);
  }
  console.warn(JSON.stringify({ nivel: "warn", evento: "limite_sin_ip_ni_dispositivo", clave }));
  return verificarBalde(`${clave}:global`, maxPeticiones * 50, ventanaMs, clave);
}

/**
 * 036 A1 · Límite por objetivo (celular, usuario o pedido) independiente de la IP.
 */
export async function excedeLimiteObjetivo(
  clave: string,
  objetivo: string,
  maxPeticiones: number,
  ventanaMs: number,
): Promise<boolean> {
  if (env("SIN_LIMITE") === "1") return false;
  const norm = objetivo.trim().toLowerCase();
  if (!norm) return false;
  return verificarBalde(`${clave}:obj:${norm}`, maxPeticiones, ventanaMs, clave);
}

export async function limpiarLimitesVencidos(): Promise<number> {
  const pool = getPool();
  const r = await pool.query("DELETE FROM rate_limits WHERE expires_at <= now()");
  return r.rowCount ?? 0;
}

/** 037 A5 · Consulta si un usuario ya superó el límite de fallos sin incrementar el contador. */
export async function verificarBloqueoFallosUsuario(clave: string, usuario: string, maxFallos: number): Promise<boolean> {
  if (env("SIN_LIMITE") === "1") return false;
  const norm = usuario.trim().toLowerCase();
  if (!norm) return false;
  const id = `${clave}:fail:${norm}`;
  try {
    const pool = getPool();
    const { rows: [r] } = await pool.query<{ count: number }>(
      "SELECT count FROM rate_limits WHERE key=$1 AND expires_at > now()",
      [id],
    );
    return (r?.count ?? 0) >= maxFallos;
  } catch {
    const m = registroMemoria.get(id);
    return Boolean(m && m.expira > Date.now() && m.conteo >= maxFallos);
  }
}

/** 037 A5 · Registra un intento fallido para un usuario y devuelve true si alcanzó o superó `maxFallos`. */
export async function registrarFalloUsuario(
  clave: string,
  usuario: string,
  maxFallos: number,
  ventanaMs: number,
): Promise<boolean> {
  if (env("SIN_LIMITE") === "1") return false;
  const norm = usuario.trim().toLowerCase();
  if (!norm) return false;
  return verificarBalde(`${clave}:fail:${norm}`, maxFallos - 1, ventanaMs, clave);
}

/** 037 A5 · Reinicia el contador de fallos de un usuario tras un ingreso exitoso. */
export async function reiniciarFallosUsuario(clave: string, usuario: string): Promise<void> {
  const norm = usuario.trim().toLowerCase();
  if (!norm) return;
  const id = `${clave}:fail:${norm}`;
  registroMemoria.delete(id);
  try {
    await getPool().query("DELETE FROM rate_limits WHERE key=$1", [id]);
  } catch {
    // Ignorar en respaldo de memoria
  }
}
