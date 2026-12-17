import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derivar = promisify(scrypt);
/** Hash de comparación para usuarios inexistentes: iguala el tiempo de respuesta. */
export const HASH_TEMPORAL = "scrypt:5add6685a8814e48bb66d7a35b3984fe:" + "0".repeat(128);
export const huella = (valor: string) => createHash("sha256").update(valor).digest("hex");

export async function hashClave(clave: string) {
  const sal = randomBytes(16).toString("hex");
  return "scrypt:" + sal + ":" + (await derivar(clave, sal, 64) as Buffer).toString("hex");
}

export async function claveCorrecta(clave: string, hash: string | undefined) {
  const [algoritmo, sal, digest] = (hash ?? HASH_TEMPORAL).split(":");
  if (algoritmo !== "scrypt" || !/^[\da-f]{128}$/i.test(digest ?? "")) return false;
  const candidato = await derivar(clave, sal, 64) as Buffer;
  return timingSafeEqual(candidato, Buffer.from(digest, "hex")) && hash !== undefined;
}

/** Clave temporal legible (sin caracteres ambiguos) para entregar en persona una sola vez. */
export function claveTemporal() {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bloque = () => Array.from({ length: 4 }, () => alfabeto[randomInt(alfabeto.length)]).join("");
  return [bloque(), bloque(), bloque(), bloque()].join("-");
}

/** Política mínima local: 12 a 128 caracteres, con letras y números o símbolos. */
export function claveValida(clave: unknown): clave is string {
  return typeof clave === "string" && clave.length >= 12 && clave.length <= 128 && /[A-Za-z]/.test(clave) && /[^A-Za-z]/.test(clave);
}
