import { MARCA } from '../marca';
// 015 · Cuentas de comprador: ingreso con celular y código de un solo uso, direcciones, historial y volver a pedir.
// El código no se envía por SMS en la versión local: queda en `sms_simulado` (visible en /admin) y en la consola de desarrollo.
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { Pool, PoolClient } from "pg";
import { openCart, PurchaseError, reviewCart } from "../compra-servidor/compras";
import { ErrorGestion } from "../gestion/sesion";

export const COOKIE_CLIENTE = "ayp_cliente";
const DURACION_SESION_DIAS = 30;
const VIGENCIA_CODIGO_MIN = 10;
const CODIGOS_POR_VENTANA = 3;
const MAX_DIRECCIONES = 10;
const huella = (v: string) => createHash("sha256").update(v).digest("hex");
const huellaCodigo = (telefono: string, codigo: string) => huella("codigo:" + telefono + ":" + codigo);

export type Comprador = { id: string; telefono: string; nombre: string | null };

export function celular(valor: unknown) {
  const limpio = typeof valor === "string" ? valor.replace(/[\s-]/g, "").replace(/^\+?51/, "") : "";
  if (!/^9\d{8}$/.test(limpio)) throw new ErrorGestion(400, "Escribe un celular de 9 dígitos que empiece con 9.");
  return limpio;
}

async function transaccion<T>(pool: Pool, tarea: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const r = await tarea(db);
    await db.query("COMMIT");
    return r;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
}

/** Genera un código de 6 dígitos. La respuesta es la misma exista o no la cuenta. */
export async function pedirCodigo(pool: Pool, datos: Record<string, unknown>) {
  const telefono = celular(datos.telefono);
  return transaccion(pool, async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('codigo-comprador'), hashtext($1))", [telefono]);
    const { rows: [{ n }] } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM buyer_codes WHERE phone=$1 AND created_at > now() - interval '${VIGENCIA_CODIGO_MIN} minutes'`, [telefono]);
    if (n >= CODIGOS_POR_VENTANA) throw new ErrorGestion(429, "Ya pediste varios códigos. Espera unos minutos y usa el último que recibiste.", "DEMASIADOS_CODIGOS");
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await db.query("UPDATE buyer_codes SET used_at=now() WHERE phone=$1 AND used_at IS NULL", [telefono]);
    await db.query(`INSERT INTO buyer_codes(phone, code_hash, expires_at) VALUES($1,$2, now() + interval '${VIGENCIA_CODIGO_MIN} minutes')`,
      [telefono, huellaCodigo(telefono, codigo)]);
    const cuerpo = `Tu código de ${MARCA.nombre} es ${codigo}. Vence en ${VIGENCIA_CODIGO_MIN} minutos. No lo compartas.`;
    await db.query("INSERT INTO sms_simulado(destinatario, cuerpo) VALUES($1,$2)", [telefono, cuerpo]);
    if (process.env.NODE_ENV !== "production") console.info(`[SMS simulado] ${telefono.slice(0, 3)}***${telefono.slice(-3)}: ${cuerpo}`);
    return { enviado: true, venceEnMinutos: VIGENCIA_CODIGO_MIN };
  });
}

/** Comprueba el código y abre una sesión de 30 días. Crea la cuenta en el primer ingreso. */
export async function ingresar(pool: Pool, datos: Record<string, unknown>) {
  const telefono = celular(datos.telefono);
  const codigo = typeof datos.codigo === "string" ? datos.codigo.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(codigo)) throw new ErrorGestion(400, "El código tiene 6 dígitos.");
  const resultado = await transaccion(pool, async db => {
    const { rows: [pendiente] } = await db.query(`SELECT id, code_hash, attempts FROM buyer_codes
      WHERE phone=$1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [telefono]);
    if (!pendiente) return { error: new ErrorGestion(400, "El código venció o ya se usó. Pide uno nuevo.", "CODIGO_VENCIDO") };
    const esperado = Buffer.from(pendiente.code_hash, "hex");
    const recibido = Buffer.from(huellaCodigo(telefono, codigo), "hex");
    if (!timingSafeEqual(esperado, recibido)) {
      const intentos = pendiente.attempts + 1;
      await db.query("UPDATE buyer_codes SET attempts=$2, used_at=CASE WHEN $2>=5 THEN now() END WHERE id=$1", [pendiente.id, intentos]);
      return { error: intentos >= 5
        ? new ErrorGestion(429, "Demasiados intentos con este código. Pide uno nuevo.", "CODIGO_BLOQUEADO")
        : new ErrorGestion(400, `Código incorrecto. Te quedan ${5 - intentos} intentos.`, "CODIGO_INCORRECTO") };
    }
    await db.query("UPDATE buyer_codes SET used_at=now() WHERE id=$1", [pendiente.id]);
    const { rows: [comprador] } = await db.query(`INSERT INTO buyers(id, phone, last_login_at) VALUES($1,$2,now())
      ON CONFLICT (phone) DO UPDATE SET last_login_at=now() RETURNING id, phone AS telefono, name AS nombre`, [randomUUID(), telefono]);
    const token = randomBytes(32).toString("base64url");
    await db.query(`INSERT INTO buyer_sessions(token_hash, buyer_id, expires_at) VALUES($1,$2, now() + interval '${DURACION_SESION_DIAS} days')`,
      [huella(token), comprador.id]);
    await db.query("DELETE FROM buyer_sessions WHERE buyer_id=$1 AND expires_at < now()", [comprador.id]);
    return { token, comprador: comprador as Comprador };
  });
  // El intento fallido se guarda antes de informar el error.
  if ("error" in resultado) throw resultado.error;
  return resultado;
}

export function ponerCookieCliente(respuesta: NextResponse, request: NextRequest, token: string) {
  respuesta.cookies.set(COOKIE_CLIENTE, token, {
    httpOnly: true, sameSite: "lax", path: "/", secure: request.nextUrl.protocol === "https:",
    maxAge: token ? DURACION_SESION_DIAS * 24 * 3600 : 0,
  });
}

export async function compradorActual(pool: Pool, request: NextRequest): Promise<Comprador | null> {
  const token = request.cookies.get(COOKIE_CLIENTE)?.value;
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const { rows } = await pool.query(`SELECT b.id, b.phone AS telefono, b.name AS nombre FROM buyer_sessions s JOIN buyers b ON b.id=s.buyer_id
    WHERE s.token_hash=$1 AND s.expires_at > now()`, [huella(token)]);
  return rows[0] ?? null;
}

export async function requiereComprador(pool: Pool, request: NextRequest) {
  const c = await compradorActual(pool, request);
  if (!c) throw new ErrorGestion(401, "Ingresa con tu celular para ver tu cuenta.");
  return c;
}

export async function salir(pool: Pool, request: NextRequest) {
  const token = request.cookies.get(COOKIE_CLIENTE)?.value;
  if (token) await pool.query("DELETE FROM buyer_sessions WHERE token_hash=$1", [huella(token)]);
}

export async function perfil(pool: Pool, c: Comprador) {
  const [{ rows: direcciones }, { rows: pedidos }] = await Promise.all([
    pool.query(`SELECT id, label AS etiqueta, address AS direccion, reference AS referencia FROM buyer_addresses
      WHERE buyer_id=$1 ORDER BY created_at`, [c.id]),
    pool.query(`SELECT o.reference AS referencia, o.status AS estado, o.created_at AS fecha, m.name AS comercio, m.slug,
        (o.total_cents::bigint + COALESCE(t.fee_cents,0))::int AS "totalCentimos", o.payment_method AS "medioPago",
        CASE WHEN t.order_id IS NULL THEN 'recojo' ELSE 'delivery' END AS modo,
        (SELECT COALESCE(json_agg(json_build_object('nombre', i.name, 'cantidad', i.quantity) ORDER BY i.line_key), '[]'::json)
          FROM order_items i WHERE i.order_id=o.id) AS productos
      FROM orders o JOIN branches b ON b.id=o.branch_id JOIN merchants m ON m.id=b.merchant_id
      LEFT JOIN delivery_trips t ON t.order_id=o.id
      WHERE o.buyer_id=$1 ORDER BY o.created_at DESC LIMIT 30`, [c.id]),
  ]);
  return { telefono: c.telefono, nombre: c.nombre, direcciones, pedidos };
}

export async function cambiarNombre(pool: Pool, c: Comprador, datos: Record<string, unknown>) {
  const nombre = typeof datos.nombre === "string" ? datos.nombre.trim().replace(/\s+/g, " ") : "";
  if (nombre.length < 2 || nombre.length > 80) throw new ErrorGestion(400, "Escribe tu nombre (2 a 80 caracteres).");
  await pool.query("UPDATE buyers SET name=$2 WHERE id=$1", [c.id, nombre]);
  return { nombre };
}

export async function agregarDireccion(pool: Pool, c: Comprador, datos: Record<string, unknown>) {
  const texto = (v: unknown) => typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  const etiqueta = texto(datos.etiqueta), direccion = texto(datos.direccion), referencia = texto(datos.referencia) || null;
  if (etiqueta.length < 2 || etiqueta.length > 30) throw new ErrorGestion(400, "Ponle un nombre corto a la dirección (Casa, Trabajo…).");
  if (direccion.length < 5 || direccion.length > 160) throw new ErrorGestion(400, "Escribe la dirección (5 a 160 caracteres).");
  if (referencia && referencia.length > 160) throw new ErrorGestion(400, "La referencia admite hasta 160 caracteres.");
  return transaccion(pool, async db => {
    await db.query("SELECT 1 FROM buyers WHERE id=$1 FOR UPDATE", [c.id]);
    const { rows: [{ n }] } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM buyer_addresses WHERE buyer_id=$1", [c.id]);
    if (n >= MAX_DIRECCIONES) throw new ErrorGestion(409, `Puedes guardar hasta ${MAX_DIRECCIONES} direcciones.`, "LIMITE_DIRECCIONES");
    const { rows: [d] } = await db.query(`INSERT INTO buyer_addresses(id, buyer_id, label, address, reference) VALUES($1,$2,$3,$4,$5)
      RETURNING id, label AS etiqueta, address AS direccion, reference AS referencia`, [randomUUID(), c.id, etiqueta, direccion, referencia]);
    return d;
  });
}

export async function borrarDireccion(pool: Pool, c: Comprador, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErrorGestion(404, "Dirección no encontrada.");
  const { rowCount } = await pool.query("DELETE FROM buyer_addresses WHERE id=$1 AND buyer_id=$2", [id, c.id]);
  if (!rowCount) throw new ErrorGestion(404, "Dirección no encontrada.");
  return { borrada: true };
}

/** Asocia a la cuenta un pedido recién confirmado en esta sesión (idempotente). */
export async function asociarPedido(pool: Pool, c: Comprador, referencia: string) {
  await pool.query("UPDATE orders SET buyer_id=$1 WHERE reference=$2 AND buyer_id IS NULL AND created_at > now() - interval '1 hour'", [c.id, referencia]);
}

/** Abre un carrito nuevo con lo que siga disponible de un pedido anterior. */
export async function repetirPedido(pool: Pool, c: Comprador, referencia: string) {
  const { rows: [o] } = await pool.query(`SELECT o.id, o.branch_id, o.origin, m.slug, m.published, o.external_summary,
      b.direct_entry_token::text AS directo, b.market_entry_token::text AS vitrina
    FROM orders o JOIN branches b ON b.id=o.branch_id JOIN merchants m ON m.id=b.merchant_id
    WHERE o.reference=$1 AND o.buyer_id=$2`, [referencia, c.id]);
  if (!o) throw new ErrorGestion(404, "Pedido no encontrado en tu cuenta.");
  if (!o.published) throw new ErrorGestion(409, `Este comercio ya no recibe pedidos en ${MARCA.nombre}.`, "COMERCIO_NO_DISPONIBLE");
  const { rows: lineas } = await pool.query<{ product_id: string; name: string; quantity: number; selected_options: { grupoId: string; opcionId: string }[] | null }>(
    "SELECT product_id, name, quantity, selected_options FROM order_items WHERE order_id=$1 ORDER BY line_key", [o.id]);
  if (!lineas.length) throw new ErrorGestion(409, "Este pedido no tiene productos de la carta para repetir.", "SIN_PRODUCTOS");
  const canal = o.origin === "marketplace" ? "marketplace" : "directo";
  const item = (l: typeof lineas[number]) => {
    const grupos = new Map<string, string[]>();
    for (const op of l.selected_options ?? []) grupos.set(op.grupoId, [...(grupos.get(op.grupoId) ?? []), op.opcionId]);
    return { productId: l.product_id, quantity: l.quantity, ...(grupos.size ? { options: [...grupos].map(([grupoId, opcionIds]) => ({ grupoId, opcionIds })) } : {}) };
  };
  try {
    const carrito = await openCart(pool, { branchId: o.branch_id, entryToken: canal === "marketplace" ? o.vitrina : o.directo });
    // Se prueba cada línea; las que ya no se pueden pedir se informan y se omiten.
    const validas: ReturnType<typeof item>[] = [], omitidos: string[] = [];
    for (const l of lineas) {
      try { await reviewCart(pool, { cartToken: carrito.cartToken, items: [...validas, item(l)] }); validas.push(item(l)); }
      catch (error) {
        if (error instanceof PurchaseError && ["AGOTADO", "PRODUCTO_INVALIDO", "OPCIONES_INVALIDAS"].includes(error.code)) omitidos.push(l.name);
        else throw error;
      }
    }
    if (!validas.length) throw new ErrorGestion(409, "Ninguno de los productos de este pedido está disponible ahora.", "SIN_DISPONIBLES");
    return { slug: o.slug as string, canal, cartToken: carrito.cartToken as string, omitidos };
  } catch (error) {
    if (error instanceof PurchaseError) throw new ErrorGestion(error.status || 409, error.message, error.code);
    throw error;
  }
}

export async function smsSimulados(pool: Pool, limite = 30) {
  const { rows } = await pool.query(`SELECT id::text, destinatario, cuerpo, creado_en AS "creadoEn" FROM sms_simulado ORDER BY id DESC LIMIT $1`, [limite]);
  return { mensajes: rows };
}
