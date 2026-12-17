import type { MedioPago } from "../lib/pagos";
import type { OpcionElegida, SeleccionGrupo } from "../lib/variantes";

export type Canal = "directo" | "marketplace";
export type Linea = {
  productId: string;
  lineKey?: string;
  name: string;
  quantity: number;
  unitCents: number;
  options?: SeleccionGrupo[];
  selectedOptions?: OpcionElegida[];
};
export type Destino = { zona: string; franja: string; fecha: string; direccion: string; punto?: { lat: number; lng: number } };
export type DesgloseEnvio = { baseCentimos: number; distanciaM: number; incluidosM: number; kmAdicionales: number; porKmCentimos: number;
  recargos: { nombre: string; centimos: number }[] };
export type Revision = { revision: string; items: Linea[]; totalCents: number; branchId: string; address: string;
  modo?: "recojo" | "delivery"; productosCentimos?: number; envioCentimos?: number; entrega?: Destino | null; envioDetalle?: DesgloseEnvio;
  etaMin?: number | null; etaMax?: number | null; etaRango?: string; altaDemanda?: boolean; programadoPara?: string; polilinea?: [number, number][] | null;
  /** 027 · Envío gratis: lo asume Qatu Food. */ envioPromocion?: { nombre: string; centimos: number; listaCentimos: number };
  medioPago?: MedioPago; pagaConCentimos?: number | null; vueltoCentimos?: number | null;
  promo?: { id: string; nombre: string; pagador: string; descuentoProductosCentimos: number; descuentoEnvioCentimos: number };
  sello?: { descuentoCentimos: number; descuentoPct: number };
  referido?: { codigo: string; descuentoCentimos: number };
  cupon?: { codigo: string; descuentoCentimos: number }; saldoUsadoCentimos?: number };
export type Carrito = { cartToken: string; branchId: string; slug: string; origin: Canal; canal: Canal; items: Linea[];
  entrega?: Destino | null; medioPago?: MedioPago; pagaConCentimos?: number | null; cupon?: string; codigoReferido?: string; usarSaldo?: boolean; programadoPara?: string;
  pendiente?: { intento: string; revision: Revision; nombre: string; contacto: string } };
export const CLAVE_CARRITO = "ayp.huamanga.carrito.v1";

export class ErrorCompra extends Error {
  constructor(mensaje: string, readonly code: string, readonly status = 0, readonly items?: Linea[]) { super(mensaje); }
}

export async function pedir<T>(ruta: string, datos?: unknown): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta, datos === undefined ? { cache: "no-store" } : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos), cache: "no-store",
    });
  } catch {
    throw new ErrorCompra("Se perdió la conexión. Revisa tu red y vuelve a intentar.", "RED");
  }
  const json = await respuesta.json().catch(() => null);
  if (!respuesta.ok || !json) throw new ErrorCompra(json?.error || "No se pudo completar la operación. Vuelve a intentar.", json?.code || "RESPUESTA", respuesta.status, json?.items);
  return json;
}

export function leerCarrito(): Carrito | null {
  try {
    const valor = JSON.parse(sessionStorage.getItem(CLAVE_CARRITO) || "null");
    return valor?.cartToken && typeof valor.slug === "string" && Array.isArray(valor.items) ? valor : null;
  } catch { return null; }
}

export function guardarCarrito(carrito: Carrito | null) {
  try {
    if (carrito) sessionStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
    else sessionStorage.removeItem(CLAVE_CARRITO);
  } catch { /* La compra puede continuar en memoria sin almacenamiento de sesión. */ }
}

export function urlComun(ruta: string) {
  const url = new URL(ruta, window.location.origin);
  if (url.hostname.endsWith(".test")) url.hostname = "vitrina.test";
  return url;
}

export function nuevoIntento() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function revisarCarrito(carrito: Carrito, entrega?: Destino | null) {
  return pedir<Revision>("/api/v1/carritos/revisar", {
    cartToken: carrito.cartToken,
    items: carrito.items.map(({ productId, quantity, options }) =>
      options?.length ? { productId, quantity, options } : { productId, quantity }),
    ...(entrega ? { entrega } : {}),
    ...(carrito.medioPago ? { medioPago: carrito.medioPago } : {}),
    ...(carrito.medioPago === "efectivo" && carrito.pagaConCentimos != null ? { pagaConCentimos: carrito.pagaConCentimos } : {}),
    ...(carrito.cupon?.trim() ? { cupon: carrito.cupon.trim() } : {}),
    ...(carrito.codigoReferido?.trim() ? { codigoReferido: carrito.codigoReferido.trim() } : {}),
    ...(carrito.usarSaldo ? { usarSaldo: true } : {}),
    ...(carrito.programadoPara ? { programadoPara: carrito.programadoPara } : {}),
  });
}
