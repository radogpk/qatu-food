import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Pool } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { env } from "../lib/entorno.ts";

// 030 · Avisos push con proveedor intercambiable, como en las grandes apps (oferta de viaje urgente, pedido nuevo al local y
// estado del pedido al comprador). La base escribe la bandeja de salida (`push_outbox`) en la misma transacción que el hecho
// y este despachador la envía:
//  · simulado (por defecto): no sale nada del equipo; la bandeja queda como constancia.
//  · webpush: Web Push estándar (RFC 8030/8291/8292) con claves VAPID generadas en el equipo. Solo envía a los hosts
//    permitidos (por defecto 127.0.0.1 y localhost). Un servicio de avisos del navegador (Google, Microsoft, Mozilla o Apple)
//    es un tercero: hasta que el fundador lo autorice, esos avisos quedan «retenidos» y no salen.
//  · fcm: la app Flutter registra un token de Firebase Cloud Messaging. El mensaje se arma aquí (`mensajeFcm`) pero el envío
//    exige un proyecto Firebase y su cuenta de servicio (QATU_FCM_PROYECTO y QATU_FCM_CREDENCIALES), que aún no existen.
// Los textos nunca llevan nombre, teléfono ni dirección: solo referencia, importe del viaje, distancia o estado.

export type Proveedor = "simulado" | "webpush";
export type DestinoPush = { tipo: "repartidor" | "sede" | "pedido"; id: string };
export const EVENTOS_POR_DESTINO: Record<DestinoPush["tipo"], string[]> = {
  repartidor: ["oferta"], sede: ["pedido_nuevo", "viaje_soltado"], pedido: ["estado_pedido"],
};
const MAX_SUSCRIPCIONES = 5;

export function proveedorPush(): Proveedor {
  const valor = (env("PROVEEDOR_PUSH") ?? "simulado").trim() || "simulado";
  if (valor === "simulado" || valor === "webpush") return valor;
  throw new PurchaseError(503, "PROVEEDOR_NO_CONFIGURADO", `El proveedor de avisos «${valor}» no está configurado en esta versión.`);
}

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const deB64u = (s: string) => Buffer.from(s, "base64url");

// ── Claves VAPID: se generan una vez en el equipo (.ayp-local/push/vapid.json) o se leen de QATU_VAPID_PUBLICA/PRIVADA ──
type Vapid = { publica: string; privada: KeyObject };
let vapid: Vapid | null = null;
export function clavesVapid(): Vapid {
  if (vapid) return vapid;
  const pub = env("VAPID_PUBLICA"), priv = env("VAPID_PRIVADA");
  let jwk: { x: string; y: string; d: string };
  if (pub && priv) {
    const raw = deB64u(pub);
    jwk = { x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33, 65)), d: priv };
  } else {
    const archivo = join(process.cwd(), ".ayp-local", "push", "vapid.json");
    try { jwk = JSON.parse(readFileSync(archivo, "utf8")); }
    catch {
      const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const e = privateKey.export({ format: "jwk" }) as { x: string; y: string; d: string };
      jwk = { x: e.x, y: e.y, d: e.d };
      mkdirSync(dirname(archivo), { recursive: true });
      writeFileSync(archivo, JSON.stringify(jwk), { mode: 0o600 });
    }
  }
  const publica = b64u(Buffer.concat([Buffer.from([4]), deB64u(jwk.x), deB64u(jwk.y)]));
  vapid = { publica, privada: createPrivateKey({ key: { kty: "EC", crv: "P-256", ...jwk }, format: "jwk" }) };
  return vapid;
}

/** Cabecera Authorization VAPID (RFC 8292): JWT ES256 para el origen del servicio de avisos. */
export function cabeceraVapid(endpoint: string, ahora = Date.now()) {
  const { publica, privada } = clavesVapid();
  const contacto = env("PUSH_CONTACTO") ?? "https://qatu.food.local/contacto";
  const datos = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." +
    b64u(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: contacto })));
  const firma = sign("sha256", Buffer.from(datos), { key: privada, dsaEncoding: "ieee-p1363" });
  return `vapid t=${datos}.${b64u(firma)}, k=${publica}`;
}

/** Cifrado aes128gcm de Web Push (RFC 8291) para la clave pública y el secreto de la suscripción. */
export function cifrarWebPush(contenido: Buffer, p256dh: string, auth: string) {
  const clientePub = deB64u(p256dh), secreto = deB64u(auth);
  if (clientePub.length !== 65 || secreto.length !== 16) throw new PurchaseError(400, "DATOS_INVALIDOS", "La suscripción de avisos no es válida.");
  const servidor = createECDH("prime256v1");
  const servidorPub = servidor.generateKeys();
  const compartido = servidor.computeSecret(clientePub);
  const sal = randomBytes(16);
  const ikm = Buffer.from(hkdfSync("sha256", compartido, secreto, Buffer.concat([Buffer.from("WebPush: info\0"), clientePub, servidorPub]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, sal, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, sal, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cifra = createCipheriv("aes-128-gcm", cek, nonce);
  const cuerpo = Buffer.concat([cifra.update(Buffer.concat([contenido, Buffer.from([2])])), cifra.final(), cifra.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([sal, rs, Buffer.from([servidorPub.length]), servidorPub, cuerpo]);
}

/** Mensaje FCM HTTP v1 listo para enviar cuando exista el proyecto Firebase (prioridad alta y canal propio para ofertas). */
export function mensajeFcm(token: string, a: { titulo: string; cuerpo: string; url: string; urgente: boolean; ttl: number; etiqueta: string }) {
  return { message: { token,
    notification: { title: a.titulo, body: a.cuerpo },
    data: { url: a.url, etiqueta: a.etiqueta, urgente: a.urgente ? "1" : "0" },
    android: { priority: a.urgente ? "HIGH" : "NORMAL", ttl: `${a.ttl}s`,
      notification: { channel_id: a.urgente ? "ofertas" : "avisos", tag: a.etiqueta, sound: a.urgente ? "oferta" : "default",
        default_vibrate_timings: !a.urgente, vibrate_timings: a.urgente ? ["0.5s", "0.2s", "0.5s", "0.2s", "0.5s"] : undefined } },
    apns: { headers: { "apns-priority": a.urgente ? "10" : "5", "apns-collapse-id": a.etiqueta },
      payload: { aps: { sound: a.urgente ? "oferta.caf" : "default", "interruption-level": a.urgente ? "time-sensitive" : "active" } } } } };
}

/**
 * ¿Debe el navegador suscribirse? Suscribirse contacta al servicio de avisos del navegador (Google, Microsoft, Mozilla o
 * Apple), que es un tercero: solo se habilita con Web Push y algún servicio externo autorizado en QATU_PUSH_HOSTS_PERMITIDOS.
 */
export function suscripcionHabilitada() {
  if (proveedorPush() !== "webpush") return false;
  return (env("PUSH_HOSTS_PERMITIDOS") ?? "").split(",").map(h => h.trim()).some(h => h && !["127.0.0.1", "localhost"].includes(h));
}

function hostPermitido(endpoint: string) {
  const permitidos = (env("PUSH_HOSTS_PERMITIDOS") ?? "127.0.0.1,localhost").split(",").map(h => h.trim()).filter(Boolean);
  return permitidos.includes(new URL(endpoint).hostname);
}

// ── Suscripciones ─────────────────────────────────────────────────────────────────────────────────────────────────
function leerSuscripcion(datos: Record<string, unknown>, destino: DestinoPush) {
  const canal = datos.canal ?? "webpush";
  const plataforma = datos.plataforma ?? "web";
  if (!["android", "ios", "web"].includes(plataforma as string)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Plataforma inválida.");
  const validos = EVENTOS_POR_DESTINO[destino.tipo];
  const eventos = datos.eventos == null ? validos : datos.eventos;
  if (!Array.isArray(eventos) || !eventos.length || eventos.some(e => !validos.includes(e as string)))
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige qué avisos quieres recibir.");
  if (canal === "fcm") {
    const token = datos.token;
    if (typeof token !== "string" || !/^[A-Za-z0-9:_-]{20,1000}$/.test(token)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Token de avisos inválido.");
    return { canal: "fcm", endpoint: token, p256dh: null, auth: null, plataforma: plataforma as string, eventos: [...new Set(eventos as string[])] };
  }
  if (canal !== "webpush") throw new PurchaseError(400, "DATOS_INVALIDOS", "Canal de avisos inválido.");
  const endpoint = datos.endpoint, claves = (datos.claves ?? datos.keys) as Record<string, unknown> | undefined;
  let url: URL;
  try { url = new URL(String(endpoint)); } catch { throw new PurchaseError(400, "DATOS_INVALIDOS", "Suscripción de avisos inválida."); }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  // Seguridad (SSRF): un endpoint del propio equipo solo se acepta en ensayo local, nunca en una compilación de producción
  // salvo con QATU_PUSH_LOCAL=1 (el receptor de prueba del equipo). En producción solo servicios de avisos por HTTPS.
  if (local && process.env.NODE_ENV === "production" && env("PUSH_LOCAL") !== "1") throw new PurchaseError(400, "DATOS_INVALIDOS", "Suscripción de avisos inválida.");
  if (String(endpoint).length > 1000 || !(url.protocol === "https:" || (local && url.protocol === "http:")) || url.username || url.password || (url.port && !local))
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Suscripción de avisos inválida.");
  const p256dh = claves?.p256dh, auth = claves?.auth;
  if (typeof p256dh !== "string" || deB64u(p256dh).length !== 65 || typeof auth !== "string" || deB64u(auth).length !== 16)
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Las claves de la suscripción no son válidas.");
  return { canal: "webpush", endpoint: url.href, p256dh, auth, plataforma: plataforma as string, eventos: [...new Set(eventos as string[])] };
}

/** Registra (o reactiva) la suscripción de este navegador o teléfono. Idempotente por destino y endpoint. */
export async function suscribirPush(pool: Pool, destino: DestinoPush, datos: Record<string, unknown>) {
  const s = leerSuscripcion(datos, destino);
  const { rows: [fila] } = await pool.query(`INSERT INTO push_subscriptions(target_kind,target_id,channel,endpoint,p256dh,auth,platform,events)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (target_kind,target_id,endpoint) DO UPDATE SET channel=EXCLUDED.channel, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth,
      platform=EXCLUDED.platform, events=EXCLUDED.events, revoked_at=NULL, failures=0
    RETURNING id::text`, [destino.tipo, destino.id, s.canal, s.endpoint, s.p256dh, s.auth, s.plataforma, s.eventos]);
  // Solo las 5 más recientes por destino siguen activas.
  await pool.query(`UPDATE push_subscriptions SET revoked_at=now() WHERE target_kind=$1 AND target_id=$2 AND revoked_at IS NULL
    AND id NOT IN (SELECT id FROM push_subscriptions WHERE target_kind=$1 AND target_id=$2 AND revoked_at IS NULL ORDER BY created_at DESC, id DESC LIMIT $3)`,
    [destino.tipo, destino.id, MAX_SUSCRIPCIONES]);
  return { suscripcion: fila.id, eventos: s.eventos, proveedor: proveedorPush() };
}

export async function desuscribirPush(pool: Pool, destino: DestinoPush, datos: Record<string, unknown>) {
  const endpoint = typeof datos.endpoint === "string" ? datos.endpoint : typeof datos.token === "string" ? datos.token : "";
  const r = await pool.query(`UPDATE push_subscriptions SET revoked_at=now() WHERE target_kind=$1 AND target_id=$2 AND (endpoint=$3 OR $3='*')
    AND revoked_at IS NULL`, [destino.tipo, destino.id, endpoint === "*" ? "*" : endpoint]);
  return { revocadas: r.rowCount ?? 0 };
}

export async function estadoPush(pool: Pool, destino: DestinoPush) {
  const { rows } = await pool.query(`SELECT channel AS canal, platform AS plataforma, events AS eventos, created_at AS "creadaEn", last_ok_at AS "ultimoEnvio"
    FROM push_subscriptions WHERE target_kind=$1 AND target_id=$2 AND revoked_at IS NULL ORDER BY created_at DESC`, [destino.tipo, destino.id]);
  return { proveedor: proveedorPush(), suscribible: suscripcionHabilitada(), clavePublica: clavesVapid().publica, suscripciones: rows };
}

// ── Despachador de la bandeja ─────────────────────────────────────────────────────────────────────────────────────
let enCurso: Promise<unknown> | null = null;
/** Envía lo pendiente. Si ya hay un envío en curso en este proceso, espera ese. Varios procesos se reparten con SKIP LOCKED. */
export function despacharAvisos(pool: Pool, limite = 50) {
  enCurso ??= despachar(pool, limite).finally(() => { enCurso = null; });
  return enCurso;
}

async function despachar(pool: Pool, limite: number) {
  const proveedor = proveedorPush();
  const db = await pool.connect();
  const resumen: Record<string, number> = {};
  try {
    await db.query("BEGIN");
    await db.query(`UPDATE push_outbox SET state='vencido', detail='Venció antes de enviarse' WHERE state='pendiente'
      AND created_at + make_interval(secs => ttl_seconds) < clock_timestamp()`);
    const { rows } = await db.query(`SELECT o.id, o.event, o.title, o.body, o.url, o.urgent, o.dedupe, o.attempts,
        greatest(0, o.ttl_seconds - extract(epoch FROM clock_timestamp() - o.created_at))::int AS ttl,
        s.id AS sid, s.channel, s.endpoint, s.p256dh, s.auth
      FROM push_outbox o JOIN push_subscriptions s ON s.id=o.subscription_id
      WHERE o.state='pendiente' AND s.revoked_at IS NULL ORDER BY o.urgent DESC, o.id LIMIT $1 FOR UPDATE OF o SKIP LOCKED`, [limite]);
    for (const r of rows) {
      let estado = "simulado", detalle = "Proveedor simulado: el aviso no salió del equipo.";
      if (proveedor === "webpush") {
        if (r.channel === "fcm") { estado = "retenido"; detalle = "FCM requiere un proyecto Firebase autorizado por el fundador."; }
        else if (!hostPermitido(r.endpoint)) { estado = "retenido"; detalle = `Servicio de avisos externo (${new URL(r.endpoint).hostname}): no se envía sin autorización.`; }
        else {
          const contenido = Buffer.from(JSON.stringify({ titulo: r.title, cuerpo: r.body, url: r.url, urgente: r.urgent, etiqueta: r.dedupe, evento: r.event }));
          try {
            const respuesta = await fetch(r.endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(5000), headers: {
              "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(r.ttl),
              Urgency: r.urgent ? "high" : "normal", Topic: r.dedupe.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
              Authorization: cabeceraVapid(r.endpoint) }, body: cifrarWebPush(contenido, r.p256dh, r.auth) });
            if (respuesta.status === 201 || respuesta.status === 202 || respuesta.status === 200) {
              estado = "enviado"; detalle = `HTTP ${respuesta.status}`;
              await db.query("UPDATE push_subscriptions SET last_ok_at=now(), failures=0 WHERE id=$1", [r.sid]);
            } else if (respuesta.status === 404 || respuesta.status === 410) {
              estado = "fallido"; detalle = `HTTP ${respuesta.status}: la suscripción ya no existe`;
              await db.query("UPDATE push_subscriptions SET revoked_at=now() WHERE id=$1", [r.sid]);
            } else { estado = r.attempts >= 2 ? "fallido" : "pendiente"; detalle = `HTTP ${respuesta.status}`; }
          } catch (e) { estado = r.attempts >= 2 ? "fallido" : "pendiente"; detalle = "Sin conexión con el servicio de avisos: " + (e as Error).name; }
        }
      }
      await db.query(`UPDATE push_outbox SET state=$2, detail=$3, provider=$4, attempts=attempts+1,
        sent_at=CASE WHEN $2 IN ('enviado','simulado') THEN clock_timestamp() END WHERE id=$1`, [r.id, estado, detalle, proveedor]);
      resumen[estado] = (resumen[estado] ?? 0) + 1;
    }
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { db.release(); }
  return resumen;
}

/** Bandeja de avisos para la administración (sin el endpoint completo). */
export async function bandejaAvisos(pool: Pool, limite = 60) {
  const { rows } = await pool.query(`SELECT o.id::text, o.event AS evento, s.target_kind AS destino, s.channel AS canal, s.platform AS plataforma,
      o.title AS titulo, o.body AS cuerpo, o.urgent AS urgente, o.state AS estado, o.provider AS proveedor, o.detail AS detalle,
      o.created_at AS "creadoEn", o.sent_at AS "enviadoEn"
    FROM push_outbox o JOIN push_subscriptions s ON s.id=o.subscription_id ORDER BY o.id DESC LIMIT $1`, [limite]);
  return { proveedor: proveedorPush(), avisos: rows };
}
