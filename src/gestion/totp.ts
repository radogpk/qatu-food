import { createHmac, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { cifrarBuffer, claveCifrado, descifrarBuffer } from "../piloto/repartidores-docs.ts";

type Base = Pool | PoolClient;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Genera un código TOTP RFC 6238 (SHA-1, 6 dígitos, paso 30 s). */
export function generarCodigoTotp(secretoBase32: string, timestampMs = Date.now(), offsetPasos = 0): string {
  const key = base32Decode(secretoBase32);
  const counter = Math.floor(timestampMs / 30_000) + offsetPasos;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

export function verificarCodigoTotpConPaso(
  secretoBase32: string,
  codigo: string,
  ultimoPaso: number | null = null,
  timestampMs = Date.now(),
): { valido: boolean; paso: number } {
  const limpio = String(codigo ?? "").trim();
  if (!/^\d{6}$/.test(limpio)) return { valido: false, paso: -1 };
  const pasoBase = Math.floor(timestampMs / 30_000);
  for (const offset of [-1, 0, 1]) {
    const paso = pasoBase + offset;
    if (generarCodigoTotp(secretoBase32, timestampMs, offset) === limpio) {
      if (ultimoPaso !== null && paso <= ultimoPaso) {
        return { valido: false, paso };
      }
      return { valido: true, paso };
    }
  }
  return { valido: false, paso: -1 };
}

export function verificarCodigoTotp(secretoBase32: string, codigo: string, timestampMs = Date.now()): boolean {
  return verificarCodigoTotpConPaso(secretoBase32, codigo, null, timestampMs).valido;
}

export function generarSecretoTotp(): string {
  return base32Encode(randomBytes(20));
}

export function urlOtpAuth(login: string, secreto: string, emisor = "QatuFood"): string {
  return `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(login)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&digits=6&period=30`;
}

function hmacRecuperacion(codigo: string): string {
  const norm = codigo.trim().toUpperCase();
  return createHmac("sha256", claveCifrado()).update(norm).digest("hex");
}

function generarCodigoRecuperacion10(): string {
  // 10 caracteres base32 (~50 bits) en dos grupos: XXXXX-XXXXX
  const bytes = randomBytes(7);
  const b32 = base32Encode(bytes).slice(0, 10);
  return `${b32.slice(0, 5)}-${b32.slice(5, 10)}`;
}

/** Paso 1 del alta 2FA: guarda secreto pendiente (`enabled=false`) sin entregar códigos de recuperación aún. */
export async function iniciarConfiguracionTotp(db: Base, login: string) {
  const secreto = generarSecretoTotp();
  const { cifrado, iv, tag } = cifrarBuffer(Buffer.from(secreto, "utf8"));
  await db.query(
    `INSERT INTO admin_totp(login, secret_enc, iv, auth_tag, enabled, last_step, key_version)
     VALUES($1, $2, $3, $4, false, NULL, 1)
     ON CONFLICT (login) DO UPDATE SET
       secret_enc=EXCLUDED.secret_enc, iv=EXCLUDED.iv, auth_tag=EXCLUDED.auth_tag,
       enabled=false, last_step=NULL, key_version=1`,
    [login, cifrado.toString("base64"), iv.toString("base64"), tag.toString("base64")],
  );
  return {
    login,
    secreto,
    otpauthUri: urlOtpAuth(login, secreto),
  };
}

/** Paso 2 del alta 2FA: confirma un código TOTP válido, activa `enabled=true` y genera 10 códigos de recuperación. */
export async function confirmarConfiguracionTotp(db: Base, login: string, codigo: string) {
  const { rows: [t] } = await db.query<{ secret_enc: string; iv: string; auth_tag: string; enabled: boolean; last_step: string | number | null }>(
    "SELECT secret_enc, iv, auth_tag, enabled, last_step FROM admin_totp WHERE login=$1",
    [login],
  );
  if (!t) throw new PurchaseError(404, "SIN_2FA_PENDIENTE", "Inicia primero la configuración de 2FA.");
  if (t.enabled) throw new PurchaseError(409, "2FA_YA_ACTIVO", "La verificación en dos pasos ya está activa.");
  const secreto = descifrarBuffer(
    Buffer.from(t.secret_enc, "base64"),
    Buffer.from(t.iv, "base64"),
    Buffer.from(t.auth_tag, "base64"),
  ).toString("utf8");
  const ver = verificarCodigoTotpConPaso(secreto, codigo, t.last_step === null ? null : Number(t.last_step));
  if (!ver.valido) throw new PurchaseError(400, "2FA_INVALIDO", "El código TOTP ingresado no es válido.");

  await db.query("UPDATE admin_totp SET enabled=true, last_step=$2 WHERE login=$1", [login, ver.paso]);
  await db.query("DELETE FROM admin_recovery_codes WHERE login=$1", [login]);
  const codigos: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const raw = generarCodigoRecuperacion10();
    codigos.push(raw);
    await db.query("INSERT INTO admin_recovery_codes(login, code_hash) VALUES($1, $2)", [login, hmacRecuperacion(raw)]);
  }
  await db.query(
    `INSERT INTO admin_audit(actor, accion, entidad, entidad_id, despues)
     VALUES($1, 'confirmar_2fa', 'administrador', $1, '{"enabled":true}'::jsonb)`,
    [login],
  );
  return { ok: true, codigosRecuperacion: codigos };
}

/** Compatibilidad directa para scripts CLI que confirman inmediatamente. */
export async function configurarTotpAdmin(db: Base, login: string) {
  const init = await iniciarConfiguracionTotp(db, login);
  const conf = await confirmarConfiguracionTotp(db, login, generarCodigoTotp(init.secreto));
  await db.query("UPDATE admin_totp SET last_step=NULL WHERE login=$1", [login]);
  return { ...init, codigosRecuperacion: conf.codigosRecuperacion };
}

export async function estadoTotpAdmin(db: Base, login: string) {
  const [{ rows: [t] }, { rows: [rec] }] = await Promise.all([
    db.query<{ enabled: boolean; created_at: string }>("SELECT enabled, created_at::text FROM admin_totp WHERE login=$1", [login]),
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM admin_recovery_codes WHERE login=$1 AND used_at IS NULL", [login]),
  ]);
  return {
    habilitado: Boolean(t?.enabled),
    pendiente: Boolean(t && !t.enabled),
    creadoEn: t?.created_at ?? null,
    codigosDisponibles: rec?.n ?? 0,
  };
}

export async function verificarTotpORecuperacion(db: Base, login: string, codigo: string): Promise<boolean> {
  const { rows: [t] } = await db.query<{ secret_enc: string; iv: string; auth_tag: string; enabled: boolean; last_step: string | number | null }>(
    "SELECT secret_enc, iv, auth_tag, enabled, last_step FROM admin_totp WHERE login=$1",
    [login],
  );
  if (!t || !t.enabled) return false;
  const secreto = descifrarBuffer(
    Buffer.from(t.secret_enc, "base64"),
    Buffer.from(t.iv, "base64"),
    Buffer.from(t.auth_tag, "base64"),
  ).toString("utf8");

  const ultimoPaso = t.last_step !== null && t.last_step !== undefined ? Number(t.last_step) : null;
  const ver = verificarCodigoTotpConPaso(secreto, codigo, ultimoPaso);
  if (ver.valido) {
    const r = await db.query(
      "UPDATE admin_totp SET last_step=$2 WHERE login=$1 AND (last_step IS NULL OR last_step < $2) RETURNING login",
      [login, ver.paso],
    );
    return (r.rowCount ?? 0) > 0;
  }

  const limpio = String(codigo ?? "").trim().toUpperCase();
  if (!/^[A-Z2-7]{5}-[A-Z2-7]{5}$/.test(limpio)) return false;
  const { rows: [usado] } = await db.query<{ id: string }>(
    `UPDATE admin_recovery_codes SET used_at=now()
      WHERE login=$1 AND code_hash=$2 AND used_at IS NULL
      RETURNING id`,
    [login, hmacRecuperacion(limpio)],
  );
  return Boolean(usado);
}
