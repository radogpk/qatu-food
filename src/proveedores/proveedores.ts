import { env } from "../lib/entorno";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ErrorGestion } from "../gestion/sesion";

// 024 / 040 · Elección de proveedores y modos del piloto mínimo.
export type TipoProveedor = "comprobantes" | "pagos" | "push";
const VARIABLE: Record<TipoProveedor, string> = {
  comprobantes: "PROVEEDOR_COMPROBANTES", pagos: "PROVEEDOR_PAGOS", push: "PROVEEDOR_PUSH",
};
const PERMITIDOS: Record<TipoProveedor, readonly string[]> = {
  comprobantes: ["simulado", "manual"],
  pagos: ["simulado", "ninguno"],
  push: ["simulado", "webpush", "ninguno"],
};

export function nombreProveedor(tipo: TipoProveedor) {
  const valor = (env(VARIABLE[tipo]) ?? "simulado").trim() || "simulado";
  if (!PERMITIDOS[tipo].includes(valor))
    throw new ErrorGestion(503, `El proveedor de ${tipo} «${valor}» no está configurado en esta versión.`, "PROVEEDOR_NO_CONFIGURADO");
  return valor;
}

export const simuladoActivo = (tipo: TipoProveedor) => {
  try { return nombreProveedor(tipo) === "simulado"; } catch { return false; }
};

export function ingresoCompradorActivo() {
  return (env("INGRESO_COMPRADOR") ?? "activo").trim().toLowerCase() !== "apagado";
}

/** La pasarela simulada registra pagos sin cobrar nada. En una compilación de producción solo funciona con
 * `QATU_PASARELA_SIMULADA=1` (equipo local y pruebas): un servidor publicado sin esa variable no la ofrece. */
export function pasarelaSimuladaPermitida() {
  return simuladoActivo("pagos") && (process.env.NODE_ENV !== "production" || env("PASARELA_SIMULADA") === "1");
}
export function exigirPasarelaSimulada() {
  if (!pasarelaSimuladaPermitida())
    throw new ErrorGestion(503, "El pago en línea no está disponible en esta instalación.", "PASARELA_NO_DISPONIBLE");
}

// ── Comprobantes ───────────────────────────────────────────────────────────────────────────────────────────────
export type DocumentoComprobante = {
  serie: string; numero: number; tipo: "factura" | "boleta" | "nota_credito"; importeCentimos: number;
  documentoCliente: string | null; nombreCliente: string; referencia: string | null;
};
export type RespuestaComprobante = { codigo: string; huella: string };
export interface ProveedorComprobantes { nombre: string; enviar(documento: DocumentoComprobante): Promise<RespuestaComprobante> }

/** Acepta todo documento bien formado y devuelve un código y una huella deterministas, marcados como simulados. */
export const comprobantesSimulados: ProveedorComprobantes = {
  nombre: "simulado",
  async enviar(d) {
    if (!/^[FB](00|C0)[1-9]$/.test(d.serie) || d.numero < 1 || d.importeCentimos < 1) throw new Error("Documento mal formado.");
    const huella = createHash("sha256").update(JSON.stringify(d)).digest("base64url").slice(0, 28);
    return { codigo: "SIM-0", huella };
  },
};

export function proveedorComprobantes(): ProveedorComprobantes {
  nombreProveedor("comprobantes");
  return comprobantesSimulados;
}

// ── Pasarela de pagos ─────────────────────────────────────────────────────────────────────────────────────────
let secretoEnsayo: string | null = null;
/** Secreto de firma de la pasarela simulada. Sin `QATU_PASARELA_SECRETO`, uno aleatorio por proceso. */
export function secretoPasarela() {
  const propio = env("PASARELA_SECRETO");
  if (propio && propio.length >= 32) return propio;
  if (!secretoEnsayo) {
    secretoEnsayo = randomBytes(32).toString("hex");
    console.warn("[pasarela simulada] Sin QATU_PASARELA_SECRETO de al menos 32 caracteres: se usa un secreto de ensayo por proceso.");
  }
  return secretoEnsayo;
}

export const firmar = (cuerpo: string, secreto = secretoPasarela()) => createHmac("sha256", secreto).update(cuerpo).digest("hex");

export function firmaValida(cuerpo: string, firma: string | null, secreto = secretoPasarela()) {
  if (!firma || !/^[0-9a-f]{64}$/.test(firma)) return false;
  return timingSafeEqual(Buffer.from(firmar(cuerpo, secreto), "hex"), Buffer.from(firma, "hex"));
}
