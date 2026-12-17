import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";

// 020 · Cupones del comercio en la compra: validación, descuento y canje (sin dependencias del panel).
export type Cupon = { id: string; kind: "porcentaje" | "monto"; value: number; min_cents: number; starts_on: string; ends_on: string;
  max_uses: number | null; uses: number; active: boolean; code: string };

export const normalizarCodigo = (v: unknown) => typeof v === "string" ? v.trim().toUpperCase().replace(/[\s-]/g, "") : "";
/** Un celular se reconoce por sus últimos 9 dígitos (con o sin +51 y espacios); otro contacto, por su texto normalizado. */
export function huellaContacto(contacto: string) {
  const digitos = contacto.replace(/\D/g, "");
  const clave = digitos.length >= 9 ? "cel:" + digitos.slice(-9) : "txt:" + contacto.trim().toLowerCase();
  return createHash("sha256").update("cupon:" + clave).digest("hex");
}

export function descuento(c: Pick<Cupon, "kind" | "value">, productosCentimos: number) {
  const bruto = c.kind === "porcentaje" ? Math.round(productosCentimos * c.value / 100) : c.value;
  return Math.max(0, Math.min(bruto, productosCentimos));
}

function hoyLima() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}

/** Valida un código para la sede y el importe de productos; con `bloquear` toma el cupón para confirmar. */
export async function evaluarCupon(client: Pool | PoolClient, branchId: string, codigoRaw: unknown, productosCentimos: number, bloquear = false) {
  const codigo = normalizarCodigo(codigoRaw);
  if (!/^[A-Z0-9]{4,20}$/.test(codigo)) throw new PurchaseError(400, "CUPON_INVALIDO", "Revisa el código del cupón.");
  const { rows: [c] } = await client.query<Cupon>(`SELECT c.id, c.code, c.kind, c.value, c.min_cents, c.starts_on::text, c.ends_on::text, c.max_uses, c.uses, c.active
    FROM coupons c JOIN branches b ON b.merchant_id=c.merchant_id WHERE b.id=$1 AND c.code=$2${bloquear ? " FOR UPDATE OF c" : ""}`, [branchId, codigo]);
  if (!c || !c.active) throw new PurchaseError(409, "CUPON_INVALIDO", "Este cupón no existe o no está activo en este comercio.");
  const hoy = hoyLima();
  if (hoy < c.starts_on || hoy > c.ends_on) throw new PurchaseError(409, "CUPON_VENCIDO", "Este cupón no está vigente hoy.");
  if (c.max_uses !== null && c.uses >= c.max_uses) throw new PurchaseError(409, "CUPON_AGOTADO", "Este cupón ya se usó todas las veces permitidas.");
  if (productosCentimos < c.min_cents) throw new PurchaseError(409, "MINIMO_NO_ALCANZADO",
    `Este cupón pide una compra mínima de S/ ${(c.min_cents / 100).toFixed(2)} en productos.`);
  return { cupon: c, codigo, descuentoCentimos: descuento(c, productosCentimos) };
}

/** Al confirmar: un uso por contacto y suma del uso, en la misma transacción del pedido. */
export async function canjearCupon(client: PoolClient, cuponId: string, orderId: string, contacto: string, descuentoCentimos: number) {
  const { rowCount } = await client.query(`INSERT INTO coupon_redemptions(order_id,coupon_id,contact_hash,discount_cents) VALUES($1,$2,$3,$4)
    ON CONFLICT (coupon_id, contact_hash) DO NOTHING`, [orderId, cuponId, huellaContacto(contacto), descuentoCentimos]);
  if (!rowCount) throw new PurchaseError(409, "CUPON_YA_USADO", "Este contacto ya usó este cupón.");
  await client.query("UPDATE coupons SET uses=uses+1 WHERE id=$1", [cuponId]);
}

