import { PREFIJO_REFERENCIA } from '../marca.ts';
import { exigirEfectivoPermitido } from "../despacho/efectivo.ts";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

import { PurchaseError, object, texto as string, transaction } from "./validacion.ts";
import { cotizarEntrega, importesEnvio, reservarEntrega, type Cotizacion } from "../despacho/cotizacion.ts";
import { estadoAtencionSede, type DiaHorario } from "../lib/horarios.ts";
import { calcularVuelto, esMedioPago, type MedioPago } from "../lib/pagos.ts";
import { canjearCupon, evaluarCupon } from "../cupones/canje.ts";
import { ofrecer } from "../despacho/asignacion.ts";
import { calcularRuta, estimarEntregaMin } from "../mapa/rutas.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { consultarSaldo, descontarSaldo } from "../soporte/saldo.ts";
import { evaluarCanjeSello, reiniciarTarjetaPorCanje } from "../marketing/fidelizacion.ts";
import { registrarEventoMarketing } from "../marketing/medicion.ts";
import { evaluarPromocionesCarrito, registrarGastoPresupuesto } from "../marketing/promociones.ts";
import { validarYAplicarReferido } from "../marketing/referidos.ts";
import { calcularPreparacionMin, calcularRangoEta, reservarFranjaProgramada } from "../tiempos/calculos.ts";
import { evaluarSaturacionSeguro, evaluarSaturacionSede } from "../tiempos/saturacion.ts";
import { verificarCoberturaPiloto } from "../piloto/zona.ts";
import { ensayoPublicoActivo } from "../piloto/ensayo-publico.ts";
import { registrarAceptacionLegal, verificarAceptacionLegal, versionLegalActual } from "../piloto/legales.ts";
import { env } from "../lib/entorno.ts";
import {
  claveDeLinea,
  resolverOpciones,
  type GrupoOpciones,
  type OpcionElegida,
  type SeleccionGrupo,
} from "../lib/variantes.ts";
export { PurchaseError, object } from "./validacion.ts";

type JsonObject = Record<string, unknown>;
type Selection = { productId: string; quantity: number; lineKey?: string; options?: unknown };
type Line = {
  productId: string;
  quantity: number;
  lineKey: string;
  name: string;
  unitCents: number;
  options: SeleccionGrupo[];
  selectedOptions: OpcionElegida[];
};
type Cart = {
  token_hash: string;
  branch_id: string;
  origin: string;
  revision: string | null;
  items: Line[];
  address: string;
  delivery_quote: Cotizacion | null;
  payment_method: MedioPago;
  cash_tendered_cents: number | null;
  coupon_code: string | null;
  payment_methods: MedioPago[];
  horarios: DiaHorario[] | null;
  pedidos_pausados: boolean;
  delivery_pausado: boolean;
  motivo_pausa: string;
  use_wallet?: boolean;
  scheduled_for?: string | null;
  referral_code?: string | null;
};

function verificarAtencion(
  sede: {
    horarios?: DiaHorario[] | null;
    pedidos_pausados?: boolean;
    delivery_pausado?: boolean;
    motivo_pausa?: string | null;
  },
  deliverySolicitado: boolean,
) {
  const estado = estadoAtencionSede({
    horarios: sede.horarios,
    pedidosPausados: sede.pedidos_pausados,
    deliveryPausado: sede.delivery_pausado,
    motivoPausa: sede.motivo_pausa,
  });
  if (estado.pedidosPausados) {
    throw new PurchaseError(409, "SEDE_PAUSADA", estado.mensaje);
  }
  if (!estado.abiertaPorHorario) {
    throw new PurchaseError(409, "SEDE_CERRADA", estado.mensaje);
  }
  if (deliverySolicitado && estado.deliveryPausado) {
    throw new PurchaseError(409, "DELIVERY_PAUSADO", estado.mensaje);
  }
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function total(lines: Line[]): number {
  const cents = lines.reduce((sum, p) => sum + p.unitCents * p.quantity, 0);
  if (!Number.isSafeInteger(cents) || cents > 2147483647) {
    throw new PurchaseError(400, "TOTAL_INVALIDO", "Revisa las cantidades del pedido.");
  }
  return cents;
}

function claveProvisional(productId: string, options: unknown): string {
  if (options === undefined || options === null) return productId;
  if (!Array.isArray(options)) return `${productId}::invalido`;
  const canon: SeleccionGrupo[] = [];
  for (const item of options) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return `${productId}::raw:${JSON.stringify(options)}`;
    const grupo = item as Record<string, unknown>;
    if (typeof grupo.grupoId !== "string" || !Array.isArray(grupo.opcionIds) || !grupo.opcionIds.every(o => typeof o === "string")) {
      return `${productId}::raw:${JSON.stringify(options)}`;
    }
    canon.push({ grupoId: grupo.grupoId, opcionIds: grupo.opcionIds as string[] });
  }
  return claveDeLinea(productId, canon);
}

function selection(input: unknown): Selection[] {
  if (!Array.isArray(input)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Faltan los productos.");
  const claves = new Set<string>();
  return input.map(value => {
    const item = object(value);
    const productId = string(item.productId, "el producto");
    const quantity = item.quantity;
    const clave = claveProvisional(productId, item.options);
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0 || quantity > 2147483647 || claves.has(clave)) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica una cantidad entera positiva por producto.");
    }
    claves.add(clave);
    return { productId, quantity, lineKey: clave, options: item.options };
  });
}

async function readCart(client: Pool | PoolClient, cartToken: unknown, lock = false): Promise<Cart> {
  const key = digest(string(cartToken, "el carrito"));
  const result = await client.query<Cart>(
    `SELECT c.*,b.address,b.payment_methods,
            b.schedule AS horarios,b.orders_paused AS pedidos_pausados,
            b.delivery_paused AS delivery_pausado,b.pause_reason AS motivo_pausa
     FROM carts c JOIN branches b ON b.id=c.branch_id
     WHERE c.token_hash=$1` + (lock ? " FOR UPDATE OF c" : ""), [key]);
  if (!result.rows[0]) throw new PurchaseError(404, "CARRITO_DESCONOCIDO", "No se encontró este carrito.");
  return result.rows[0];
}

function validarPago(habilitados: MedioPago[], medioRaw: unknown, pagaConRaw: unknown, totalFinalCentimos: number) {
  if (medioRaw !== undefined && medioRaw !== null) {
    if (!esMedioPago(medioRaw)) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige un medio de pago válido (efectivo, yape o plin).");
    }
    if (!habilitados.includes(medioRaw)) {
      throw new PurchaseError(409, "MEDIO_PAGO_NO_DISPONIBLE", "Este medio de pago no está habilitado para esta sede. Elige otro.");
    }
  }
  const medioPago: MedioPago = medioRaw != null ? (medioRaw as MedioPago) : (habilitados.includes("efectivo") ? "efectivo" : habilitados[0]);
  let pagaConCentimos: number | null = null;
  if (pagaConRaw !== undefined && pagaConRaw !== null) {
    if (medioPago !== "efectivo") {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "El monto para vuelto aplica únicamente a pagos en efectivo.");
    }
    if (typeof pagaConRaw !== "number" || !Number.isSafeInteger(pagaConRaw) || pagaConRaw < 0 || pagaConRaw > 2147483647) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica un monto válido en céntimos para el pago en efectivo.");
    }
    if (pagaConRaw < totalFinalCentimos) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "El monto en efectivo debe cubrir el total del pedido.");
    }
    pagaConCentimos = pagaConRaw;
  }
  return { medioPago, pagaConCentimos, vueltoCentimos: calcularVuelto(totalFinalCentimos, pagaConCentimos) };
}

async function currentLines(
  client: PoolClient,
  branchId: string,
  wanted: Selection[],
  statusOpciones: 400 | 409 = 400,
): Promise<Line[]> {
  const productIds = Array.from(new Set(wanted.map(line => line.productId)));
  const products = await client.query<{
    id: string;
    name: string;
    available: boolean;
    archived: boolean;
    price_cents: number;
    option_groups: GrupoOpciones[] | null;
  }>(
    `SELECT id,name,available,archived,price_cents,option_groups FROM products
     WHERE branch_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR SHARE`,
    [branchId, productIds]);
  const byId = new Map(products.rows.map(p => [p.id, p]));
  const vistas = new Set<string>();
  return wanted.map(line => {
    const product = byId.get(line.productId);
    if (!product) throw new PurchaseError(400, "PRODUCTO_INVALIDO", "El producto no corresponde a esta sede.");
    if (product.archived) {
      throw new PurchaseError(409, "AGOTADO", product.name + " se retiró de la carta. Retíralo para continuar.", { productId: product.id });
    }
    if (!product.available) {
      throw new PurchaseError(409, "AGOTADO", product.name + " está agotado. Retíralo para continuar.", { productId: product.id });
    }
    const resuelto = resolverOpciones(
      product.id,
      product.name,
      product.price_cents,
      product.option_groups ?? [],
      line.options,
      (codigo, mensaje, detalle) => new PurchaseError(codigo === "AGOTADO" ? 409 : statusOpciones, codigo, mensaje, detalle),
    );
    if (vistas.has(resuelto.lineKey)) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "No repitas exactamente la misma variante del producto en el carrito.");
    }
    vistas.add(resuelto.lineKey);
    return {
      productId: product.id,
      quantity: line.quantity,
      lineKey: resuelto.lineKey,
      name: resuelto.name,
      unitCents: resuelto.unitCents,
      options: resuelto.options,
      selectedOptions: resuelto.selectedOptions,
    };
  });
}

export async function openCart(pool: Pool, body: JsonObject) {
  const branchId = string(body.branchId, "la sede");
  const entry = string(body.entryToken, "el enlace de entrada");
  const cartToken = randomBytes(32).toString("base64url");
  const encontrada = await pool.query<{
    origin: string;
    horarios: DiaHorario[] | null;
    pedidos_pausados: boolean;
    delivery_pausado: boolean;
    motivo_pausa: string;
  }>(
    `SELECT CASE WHEN b.direct_entry_token::text=$2 THEN 'directo' ELSE 'marketplace' END AS origin,
            b.schedule AS horarios, b.orders_paused AS pedidos_pausados,
            b.delivery_paused AS delivery_pausado, b.pause_reason AS motivo_pausa
     FROM branches b JOIN merchants m ON m.id=b.merchant_id
     WHERE b.id=$1 AND m.published AND $2 IN (b.direct_entry_token::text,b.market_entry_token::text)`,
    [branchId, entry],
  );
  if (!encontrada.rowCount) throw new PurchaseError(400, "ENTRADA_INVALIDA", "Abre nuevamente la ficha de esta sede.");
  verificarAtencion(encontrada.rows[0], false);
  await pool.query(
    `INSERT INTO carts(token_hash,branch_id,origin) VALUES($1,$2,$3)`,
    [digest(cartToken), branchId, encontrada.rows[0].origin],
  );
  return { cartToken, branchId, origin: encontrada.rows[0].origin };
}

export async function resumeCart(pool: Pool, token: string) {
  const cart = await readCart(pool, token);
  const importes = importesEnvio(total(cart.items), cart.delivery_quote);
  return { cartToken: token, branchId: cart.branch_id, origin: cart.origin, revision: cart.revision,
    address: cart.address, items: cart.items, ...importes,
    medioPago: cart.payment_method, pagaConCentimos: cart.cash_tendered_cents,
    vueltoCentimos: calcularVuelto(importes.totalCents, cart.cash_tendered_cents) };
}

export async function reviewCart(pool: Pool, body: JsonObject, sesionTelefono?: string) {
  const wanted = selection(body.items);
  return transaction(pool, async client => {
    const cart = await readCart(client, body.cartToken, true);
    if ((await client.query("SELECT 1 FROM orders WHERE cart_hash=$1", [cart.token_hash])).rowCount) {
      throw new PurchaseError(409, "CARRITO_CONFIRMADO", "El pedido ya fue enviado. Abre otro carrito para volver a pedir.");
    }
    verificarAtencion(cart, Boolean(body.entrega));
    const items = await currentLines(client, cart.branch_id, wanted);
    // 020 / 034: todo cálculo de precio y descuento se hace en el servidor.
    const bruto = total(items);
    const promoPre = await evaluarPromocionesCarrito(client, { branchId: cart.branch_id, items, envioCentimos: 0 });
    const descPromoProd = promoPre?.descuentoProductosCentimos ?? 0;
    const sello = await evaluarCanjeSello(client, {
      branchId: cart.branch_id,
      contacto: sesionTelefono,
      brutoCentimos: Math.max(0, bruto - descPromoProd),
    });
    const baseCupon = Math.max(0, bruto - descPromoProd - sello.descuentoCentimos);
    const cupon = body.cupon != null && body.cupon !== "" ? await evaluarCupon(client, cart.branch_id, body.cupon, baseCupon) : null;
    const baseReferido = Math.max(0, baseCupon - (cupon?.descuentoCentimos ?? 0));
    const codigoReferido = typeof body.codigoReferido === "string" && body.codigoReferido.trim() ? body.codigoReferido.trim().toUpperCase() : null;
    const referido = codigoReferido
      ? await validarYAplicarReferido(client, {
        codigo: codigoReferido,
        inviteePhone: sesionTelefono,
        deviceRaw: typeof body.dispositivo === "string" ? body.dispositivo : null,
        direccion: (body.entrega as { direccion?: string } | null)?.direccion ?? null,
        brutoDespuesPromoCentimos: baseReferido,
        soloEvaluar: true,
      })
      : { aplica: false, descuentoCentimos: 0 };
    const productosNeto = Math.max(0, baseReferido - referido.descuentoCentimos);

    const entregaObj = body.entrega && typeof body.entrega === "object" ? (body.entrega as { lat?: unknown; lng?: unknown }) : null;
    if (typeof entregaObj?.lat === "number" && typeof entregaObj?.lng === "number") {
      const cob = await verificarCoberturaPiloto(client, entregaObj.lat, entregaObj.lng);
      if (!cob.dentro) {
        throw new PurchaseError(409, "FUERA_DE_ZONA_PILOTO", "Aún no llegamos a tu zona. Puedes anotarte en la lista de espera.");
      }
    }
    const cotizacion = await cotizarEntrega(client, cart.branch_id, body.entrega, productosNeto);
    const promo = await evaluarPromocionesCarrito(client, {
      branchId: cart.branch_id,
      items,
      envioCentimos: cotizacion?.envioCentimos ?? 0,
    });
    const descPromoEnvio = promo?.descuentoEnvioCentimos ?? 0;
    const importesBase = importesEnvio(productosNeto, cotizacion);
    const envioFinal = Math.max(0, importesBase.envioCentimos - descPromoEnvio);
    const importes = {
      ...importesBase,
      envioCentimos: envioFinal,
      totalCents: importesBase.productosCentimos + envioFinal,
    };
    const pago = validarPago(cart.payment_methods, body.medioPago, body.pagaConCentimos, importes.totalCents);
    const programadoPara = typeof body.programadoPara === "string" && body.programadoPara.trim() ? body.programadoPara.trim() : null;
    const fechaEfectivo = programadoPara ? new Date(programadoPara) : undefined;
    if (fechaEfectivo) {
      if (Number.isNaN(fechaEfectivo.getTime())) {
        throw new PurchaseError(400, "FRANJA_INVALIDA", "La hora programada no es válida.");
      }
      const mmProg = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", minute: "2-digit" }).format(fechaEfectivo));
      if (mmProg % 15 !== 0 || fechaEfectivo.getUTCSeconds() !== 0 || fechaEfectivo.getUTCMilliseconds() !== 0) {
        throw new PurchaseError(400, "FRANJA_INVALIDA", "Las franjas programadas deben alinearse a intervalos de 15 minutos.");
      }
    }
    if (cotizacion) await exigirEfectivoPermitido(client, cotizacion.carrierId, pago.medioPago, fechaEfectivo); // 030 / 033
    const revision = randomUUID();
    const usarSaldo = body.usarSaldo === true;
    let saldoUsadoCentimos = 0;
    if (usarSaldo) {
      const tel = (sesionTelefono ?? "").replace(/\D/g, "").slice(-9);
      if (!tel) {
        throw new PurchaseError(403, "SALDO_REQUIERE_SESION", "Inicia sesión con tu celular para consultar o usar tu saldo Qatu.");
      }
      const w = await consultarSaldo(client, tel);
      saldoUsadoCentimos = Math.min(importes.totalCents, w.saldoCentimos);
    }
    await client.query(
      "UPDATE carts SET items=$1::jsonb,revision=$2,delivery_quote=$4::jsonb,payment_method=$5,cash_tendered_cents=$6,coupon_code=$7,use_wallet=$8,scheduled_for=$9,referral_code=$10 WHERE token_hash=$3",
      [JSON.stringify(items), revision, cart.token_hash, cotizacion ? JSON.stringify(cotizacion) : null, pago.medioPago, pago.pagaConCentimos, cupon?.codigo ?? null, usarSaldo, programadoPara, referido.aplica ? codigoReferido : null]);
    const { rows: [tiemposSede] } = await client.query<{
      lat: number | null; lng: number | null; prep: number; busyExtra: number; autoBusyExtra: number;
    }>(
      `SELECT b.lat::float8 AS lat, b.lng::float8 AS lng, m.prep_minutes AS prep,
              b.busy_extra_minutes AS "busyExtra", b.auto_busy_extra_minutes AS "autoBusyExtra"
         FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1`, [cart.branch_id]);
    const { rows: prepsProd } = await client.query<{ prep_minutes: number | null }>(
      "SELECT prep_minutes FROM products WHERE branch_id=$1 AND id = ANY($2::text[])",
      [cart.branch_id, items.map(i => i.productId)],
    );
    const prepMin = calcularPreparacionMin({
      basePrepMin: tiemposSede?.prep ?? 20,
      productPreps: prepsProd.map(p => p.prep_minutes),
      busyExtraMin: tiemposSede?.busyExtra ?? 0,
      autoBusyExtraMin: tiemposSede?.autoBusyExtra ?? 0,
    });
    let etaMin: number | null = null;
    let polilinea: [number, number][] | null = null;
    let rutaMin = 0;
    if (cotizacion?.punto && tiemposSede?.lat != null && tiemposSede?.lng != null) {
      const rutaReal = calcularRuta({ lat: tiemposSede.lat, lng: tiemposSede.lng }, cotizacion.punto);
      const est = estimarEntregaMin({
        sede: { lat: tiemposSede.lat, lng: tiemposSede.lng },
        destino: cotizacion.punto,
        preparacionMin: prepMin,
      });
      etaMin = est.min;
      polilinea = rutaReal.polilinea;
      rutaMin = rutaReal.duracionMin;
    } else if (cotizacion?.distanciaM) {
      rutaMin = Math.max(1, Math.round((cotizacion.distanciaM * 1.3) / 350));
    }
    const rango = calcularRangoEta({ prepMin, rutaLocalClienteMin: rutaMin });
    const altaDemanda = ((tiemposSede?.busyExtra ?? 0) + (tiemposSede?.autoBusyExtra ?? 0)) > 0;
    /*
      const { rows: [sedeInfo] } = await client.query<{ lat: number | null; lng: number | null; prep: number }>(
        `SELECT b.lat::float8 AS lat, b.lng::float8 AS lng, m.prep_minutes AS prep
           FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1`, [cart.branch_id]);
      if (sedeInfo?.lat != null && sedeInfo.lng != null) {
        const est = estimarEntregaMin({
          sede: { lat: sedeInfo.lat, lng: sedeInfo.lng },
          destino: cotizacion.punto,
          preparacionMin: sedeInfo.prep,
        });
        etaMin = est.min;
    */
    return { branchId: cart.branch_id, address: cart.address, revision, items, ...importes, ...pago,
      ...(saldoUsadoCentimos > 0 ? { saldoUsadoCentimos } : {}),
      etaMin: etaMin ?? rango.minMin, etaMax: rango.maxMin, etaRango: rango.rangoTexto, altaDemanda,
      ...(programadoPara ? { programadoPara } : {}),
      ...(polilinea ? { polilinea } : {}),
      ...(promo ? { promo: { id: promo.promoId, nombre: promo.nombre, pagador: promo.pagador, descuentoProductosCentimos: promo.descuentoProductosCentimos, descuentoEnvioCentimos: promo.descuentoEnvioCentimos } } : {}),
      ...(sello.aplica ? { sello: { descuentoCentimos: sello.descuentoCentimos, descuentoPct: sello.descuentoPct } } : {}),
      ...(referido.aplica ? { referido: { codigo: referido.codigo, descuentoCentimos: referido.descuentoCentimos } } : {}),
      ...(cupon ? { cupon: { codigo: cupon.codigo, descuentoCentimos: cupon.descuentoCentimos } } : {}) };
  });
}

function trackingToken(cartToken: string, orderId: string): string {
  return createHmac("sha256", cartToken).update("seguimiento:" + orderId).digest("base64url");
}

export async function confirmOrder(
  pool: Pool,
  body: JsonObject,
  sesionTelefono?: string,
  opciones?: { evaluarSaturacion?: typeof evaluarSaturacionSede },
) {
  const token = string(body.cartToken, "el carrito");
  const revision = string(body.revision, "la revisión");
  const attempt = string(body.intento, "el intento");
  const name = string(body.nombre, "el nombre");
  const contact = string(body.contacto, "el contacto");
  const requestHash = digest(JSON.stringify([revision, name, contact]));
  let sedeParaEvaluar: string | null = null;
  const resultado = await transaction(pool, async client => {
    const cart = await readCart(client, token, true);
    const previous = await client.query("SELECT * FROM orders WHERE cart_hash=$1", [cart.token_hash]);
    const existing = previous.rows[0];
    if (existing) {
      if (existing.attempt !== attempt || existing.request_hash !== requestHash) {
        throw new PurchaseError(409, "INTENTO_DISTINTO", "El carrito ya tiene un pedido con otros datos.");
      }
      const importesPrevios = importesEnvio(existing.total_cents, cart.delivery_quote);
      const pagaCon = existing.cash_tendered_cents as number | null;
      return { reference: existing.reference as string, trackingToken: trackingToken(token, existing.id),
        ...importesPrevios, medioPago: existing.payment_method as MedioPago, pagaConCentimos: pagaCon,
        vueltoCentimos: calcularVuelto(importesPrevios.totalCents, pagaCon), status: existing.status as string };
    }
    if (cart.revision !== revision || !cart.items.length) {
      throw new PurchaseError(409, "REVISION_INVALIDA", "Revisa el carrito antes de confirmar.");
    }
    if (body.aceptaTerminos === false) {
      throw new PurchaseError(409, "ACEPTAR_TERMINOS", "Acepta los Términos y Condiciones y la Política de privacidad para confirmar.");
    }
    const versionLegal = versionLegalActual();
    if (sesionTelefono && body.aceptaTerminos !== true) {
      const estadoLegal = await verificarAceptacionLegal(client, "comprador", sesionTelefono, "terminos-compradores");
      if (estadoLegal.versionAceptada !== null && !estadoLegal.vigente) {
        throw new PurchaseError(409, "ACEPTAR_TERMINOS", "Los Términos y Condiciones cambiaron. Acéptalos nuevamente para confirmar.");
      }
    }
    if (env("VERSION_LEGAL_PRUEBA") && body.aceptaTerminos !== true) {
      throw new PurchaseError(409, "ACEPTAR_TERMINOS", "Los Términos y Condiciones cambiaron. Acéptalos nuevamente para confirmar.");
    }
    if (body.aceptaTerminos === true) {
      await registrarAceptacionLegal(client, {
        actorType: "comprador",
        actorRef: sesionTelefono || contact,
        docSlug: "terminos-compradores",
      });
    }
    const lines = await currentLines(client, cart.branch_id, cart.items, 409);
    const bruto = total(lines);
    const promo = await evaluarPromocionesCarrito(client, {
      branchId: cart.branch_id,
      items: lines,
      envioCentimos: cart.delivery_quote?.envioCentimos ?? 0,
    });
    const descPromoProd = promo?.descuentoProductosCentimos ?? 0;
    const descPromoEnvio = promo?.descuentoEnvioCentimos ?? 0;
    const sello = await evaluarCanjeSello(client, {
      branchId: cart.branch_id,
      contacto: sesionTelefono,
      brutoCentimos: Math.max(0, bruto - descPromoProd),
    });
    const baseCupon = Math.max(0, bruto - descPromoProd - sello.descuentoCentimos);
    // 020: el cupón se revalida con bloqueo; su valor no cambia después de creado.
    const cupon = cart.coupon_code ? await evaluarCupon(client, cart.branch_id, cart.coupon_code, baseCupon, true) : null;
    const descuentoCentimos = cupon?.descuentoCentimos ?? 0;
    const baseReferido = Math.max(0, baseCupon - descuentoCentimos);
    const codigoReferido = cart.referral_code || (typeof body.codigoReferido === "string" && body.codigoReferido.trim() ? body.codigoReferido.trim().toUpperCase() : null);
    const id = randomUUID();
    const referido = codigoReferido
      ? await validarYAplicarReferido(client, {
        codigo: codigoReferido,
        inviteePhone: sesionTelefono,
        deviceRaw: typeof body.dispositivo === "string" ? body.dispositivo : null,
        direccion: cart.delivery_quote?.direccion ?? null,
        brutoDespuesPromoCentimos: baseReferido,
        soloEvaluar: true,
        orderId: id,
      })
      : { aplica: false, descuentoCentimos: 0 };
    const totalCents = Math.max(0, baseReferido - referido.descuentoCentimos);
    if (lines.some((p, i) => p.unitCents !== cart.items[i].unitCents || p.name !== cart.items[i].name)) {
      throw new PurchaseError(409, "PRECIO_CAMBIO", "Cambió el precio o una opción del plato. Revisa el nuevo total antes de confirmar.",
        { items: lines, ...importesEnvio(totalCents, cart.delivery_quote) });
    }
    const cotizacion = cart.delivery_quote;
    const merchant = await client.query<{
      plan: string;
      rate_bps: number;
      address: string;
      payment_methods: MedioPago[];
      horarios: DiaHorario[] | null;
      pedidos_pausados: boolean;
      delivery_pausado: boolean;
      motivo_pausa: string;
    }>(
      `SELECT m.plan,m.rate_bps,b.address,b.payment_methods,
              b.lat::float8 AS lat, b.lng::float8 AS lng,
              b.schedule AS horarios,b.orders_paused AS pedidos_pausados,
              b.delivery_paused AS delivery_pausado,b.pause_reason AS motivo_pausa,
              m.prep_minutes AS "prepBase", b.busy_extra_minutes AS "busyExtra", b.auto_busy_extra_minutes AS "autoBusyExtra"
       FROM branches b JOIN merchants m ON m.id=b.merchant_id
       WHERE b.id=$1 AND m.published FOR SHARE OF b,m`, [cart.branch_id]);
    if (!merchant.rows[0]) throw new PurchaseError(409, "SEDE_INVALIDA", "Esta sede ya no recibe pedidos.");
    const programadoParaIso = cart.scheduled_for || (typeof body.programadoPara === "string" && body.programadoPara.trim() ? body.programadoPara.trim() : null);
    if (!programadoParaIso) {
      verificarAtencion(merchant.rows[0], Boolean(cotizacion));
    }
    if (cotizacion) await reservarEntrega(client,cart.branch_id,cotizacion,totalCents);
    if (cotizacion) await exigirEfectivoPermitido(client, cotizacion.carrierId, cart.payment_method, programadoParaIso ? new Date(programadoParaIso) : undefined); // 030 / 033
    const { plan, rate_bps, address, payment_methods } = merchant.rows[0];
    if (!payment_methods.includes(cart.payment_method)) {
      throw new PurchaseError(409, "MEDIO_PAGO_NO_DISPONIBLE", "El medio de pago elegido ya no está habilitado en esta sede. Revisa el carrito antes de confirmar.");
    }
    const { rows: prepsProd } = await client.query<{ prep_minutes: number | null }>(
      "SELECT prep_minutes FROM products WHERE branch_id=$1 AND id = ANY($2::text[])",
      [cart.branch_id, cart.items.map(i => i.productId)],
    );
    const prepMin = calcularPreparacionMin({
      basePrepMin: Number((merchant.rows[0] as Record<string, unknown>).prepBase ?? 20),
      productPreps: prepsProd.map(p => p.prep_minutes),
      busyExtraMin: Number((merchant.rows[0] as Record<string, unknown>).busyExtra ?? 0),
      autoBusyExtraMin: Number((merchant.rows[0] as Record<string, unknown>).autoBusyExtra ?? 0),
    });
    const sedeLat = (merchant.rows[0] as Record<string, unknown>).lat as number | null;
    const sedeLng = (merchant.rows[0] as Record<string, unknown>).lng as number | null;
    const rutaMin = cotizacion?.punto && sedeLat != null && sedeLng != null
      ? calcularRuta({ lat: sedeLat, lng: sedeLng }, cotizacion.punto).duracionMin
      : cotizacion?.distanciaM
        ? Math.max(1, Math.round((cotizacion.distanciaM * 1.3) / 350))
        : 0;
    const reservaProg = programadoParaIso
      ? await reservarFranjaProgramada(client, { branchId: cart.branch_id, programadoParaIso, prepMin, rutaMin })
      : null;
    const rangoEta = calcularRangoEta({
      prepMin,
      rutaLocalClienteMin: rutaMin,
      ahora: reservaProg ? reservaProg.releaseAt : ahoraLima(),
    });
    const estadoInicial = reservaProg ? "programado" : "recibido";
    const envioCobrado = Math.max(0, (cotizacion?.envioCentimos ?? 0) - descPromoEnvio);
    const totalConEnvio = totalCents + envioCobrado;
    const usarSaldo = Boolean(cart.use_wallet || body.usarSaldo === true);
    const telSesion = (sesionTelefono ?? "").replace(/\D/g, "").slice(-9);
    const telContacto = contact.replace(/\D/g, "").slice(-9);
    if (usarSaldo && (!telSesion || telSesion !== telContacto)) {
      throw new PurchaseError(403, "SALDO_REQUIERE_SESION", "Inicia sesión con el mismo celular del pedido para usar saldo Qatu.");
    }
    const reference = PREFIJO_REFERENCIA + "-" + randomBytes(8).toString("hex").toUpperCase();
    const tracking = trackingToken(token, id);
    await client.query(
      `INSERT INTO orders(id,reference,branch_id,origin,status,buyer_name,buyer_contact,total_cents,plan,rate_bps,
       cart_hash,attempt,request_hash,tracking_hash,pickup_address,payment_method,cash_tendered_cents,discount_cents,wallet_cents,
       promo_id,promo_discount_cents,promo_local_cents,promo_platform_cents,referral_discount_cents,stamp_discount_cents,
       accept_deadline_at,scheduled_for,release_at,eta_min_at,eta_max_at,legal_version,es_prueba)
       VALUES($1,$2,$3,$4,$18,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,0,
         $23,$24,$25,$26,$27,$28,
         CASE WHEN $18='programado' THEN NULL ELSE clock_timestamp() + make_interval(mins => coalesce((SELECT merchant_accept_minutes FROM support_rules WHERE id=1), 5)) END,
         $19,$20,$21,$22,$29,$30)`,
      [id,reference,cart.branch_id,cart.origin,name,contact,totalCents,plan,cart.origin === "directo" ? 0 : rate_bps,
       cart.token_hash,attempt,requestHash,digest(tracking),address,cart.payment_method,cart.cash_tendered_cents,descuentoCentimos,
       estadoInicial, reservaProg?.scheduledFor.toISOString() ?? null, reservaProg?.releaseAt.toISOString() ?? null,
       rangoEta.etaMinAt.toISOString(), rangoEta.etaMaxAt.toISOString(),
       promo?.promoId ?? null, descPromoProd + descPromoEnvio, promo?.localCentimos ?? 0, promo?.plataformaCentimos ?? 0,
       referido.descuentoCentimos, sello.descuentoCentimos, versionLegal, ensayoPublicoActivo()]);
    if (promo && promo.plataformaCentimos > 0) {
      const gasto = await registrarGastoPresupuesto(client, {
        fuente: promo.pagador === "cofinanciada" ? "cofinanciada" : "promo_plataforma",
        centimos: promo.plataformaCentimos,
        orderId: id,
        intento: `promo:${id}`,
        exigirCupo: true,
      });
      if (!gasto.aplicado) {
        throw new PurchaseError(409, "PRESUPUESTO_AGOTADO", "La promoción de la plataforma alcanzó su presupuesto mensual. Revisa tu carrito.");
      }
    }
    if (cotizacion?.promocion && cotizacion.promocion.centimos > 0) {
      const gastoEnvio = await registrarGastoPresupuesto(client, {
        fuente: "envio_gratis",
        centimos: cotizacion.promocion.centimos,
        orderId: id,
        intento: `envio_promo:${id}`,
        exigirCupo: true,
      });
      if (!gastoEnvio.aplicado) {
        throw new PurchaseError(409, "PRESUPUESTO_AGOTADO", "El envío gratis promocional alcanzó su presupuesto mensual. Revisa tu carrito.");
      }
    }
    if (promo) {
      await registrarEventoMarketing(client, {
        tipo: "promo",
        id: promo.promoId,
        branchId: cart.branch_id,
        evento: "canje",
        descuentoCentimos: descPromoProd + descPromoEnvio,
      });
    }
    if (sello.aplica && telSesion) {
      await reiniciarTarjetaPorCanje(client, { branchId: cart.branch_id, contacto: telSesion });
    }
    if (referido.aplica && codigoReferido) {
      const regRef = await validarYAplicarReferido(client, {
        codigo: codigoReferido,
        inviteePhone: sesionTelefono,
        deviceRaw: typeof body.dispositivo === "string" ? body.dispositivo : null,
        direccion: cart.delivery_quote?.direccion ?? null,
        brutoDespuesPromoCentimos: baseReferido,
        soloEvaluar: false,
        orderId: id,
      });
      if (!regRef.aplica) {
        throw new PurchaseError(409, "REFERIDO_YA_USADO", regRef.motivoRechazo ?? "El código de referido ya fue usado.");
      }
    }
    const saldoUsadoCentimos = usarSaldo
      ? await descontarSaldo(client, { contacto: telSesion, maximoCentimos: totalConEnvio, orderId: id, intento: "pedido:" + id })
      : 0;
    if (saldoUsadoCentimos > 0) {
      await client.query("UPDATE orders SET wallet_cents=$2 WHERE id=$1", [id, saldoUsadoCentimos]);
    }
    const porPagarCentimos = totalConEnvio - saldoUsadoCentimos;
    if (cart.cash_tendered_cents !== null && cart.cash_tendered_cents < porPagarCentimos) {
      throw new PurchaseError(409, "PRECIO_CAMBIO", "El monto en efectivo no cubre el total vigente. Revisa tu carrito antes de confirmar.",
        { items: lines, ...importesEnvio(totalCents,cart.delivery_quote) });
    }
    if (cupon && descuentoCentimos > 0) await canjearCupon(client, cupon.cupon.id, id, contact, descuentoCentimos);
    // La disponibilidad y los importes se acaban de validar; el nombre es el que vio el comprador.
    for (const line of cart.items) {
      const lineKey = line.lineKey || claveDeLinea(line.productId, line.options ?? []);
      await client.query(
        "INSERT INTO order_items(order_id,product_id,branch_id,line_key,name,quantity,unit_cents,selected_options) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
        [id, line.productId, cart.branch_id, lineKey, line.name, line.quantity, line.unitCents, JSON.stringify(line.selectedOptions ?? [])]);
    }
    await client.query("INSERT INTO order_events(order_id,status,actor) VALUES($1,$2,'comprador')", [id, estadoInicial]);
    if (cotizacion) {
      await client.query(`INSERT INTO delivery_trips(order_id,carrier_id,zone,slot,service_date,destination,state,fee_cents,carrier_cents,slot_start,dest_lat,dest_lng,distance_m,fee_detail,promo_cents,promo_id)
        VALUES($1,$2,$3,$4,$5,$6,'solicitado',$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15)`, [id,cotizacion.carrierId,cotizacion.zona,cotizacion.franja,
          cotizacion.fecha,cotizacion.direccion,envioCobrado,cotizacion.operadorCentimos,cotizacion.inicio,cotizacion.punto?.lat ?? null,cotizacion.punto?.lng ?? null,cotizacion.distanciaM ?? null,cotizacion.desglose ? JSON.stringify(cotizacion.desglose) : null,
          cotizacion.promocion?.centimos ?? 0,cotizacion.promocion?.id ?? null]);
      await client.query("INSERT INTO delivery_events(order_id,state,actor) VALUES($1,'solicitado','comprador')",[id]);
      if (!reservaProg) await ofrecer(client,{tipo:"viaje",id}); // 029 / 033
    }
    if (!reservaProg) {
      sedeParaEvaluar = cart.branch_id;
    }
    const importesBaseConfirm = importesEnvio(totalCents, cotizacion);
    const importesFinal = {
      ...importesBaseConfirm,
      envioCentimos: envioCobrado,
      totalCents: importesBaseConfirm.productosCentimos + envioCobrado,
    };
    return { reference, trackingToken: tracking, ...importesFinal,
      ...(saldoUsadoCentimos > 0 ? { saldoUsadoCentimos, porPagarCentimos } : {}),
      ...(reservaProg ? { programadoPara: reservaProg.scheduledFor.toISOString() } : {}),
      medioPago: cart.payment_method, pagaConCentimos: cart.cash_tendered_cents,
      vueltoCentimos: calcularVuelto(porPagarCentimos, cart.cash_tendered_cents), status: estadoInicial };
  });
  if (sedeParaEvaluar) {
    await evaluarSaturacionSeguro(pool, sedeParaEvaluar, opciones?.evaluarSaturacion);
  }
  return resultado;
}

export async function trackOrder(pool: Pool, token: string) {
  const found = await pool.query(
    `SELECT o.id AS "_orderId", o.reference,o.status,(o.total_cents::bigint+coalesce(t.fee_cents,0))::float8 AS "totalCents",
        o.total_cents AS "productosCentimos", coalesce(t.fee_cents,0) AS "envioCentimos", o.discount_cents AS "descuentoCentimos",
        o.wallet_cents AS "saldoUsadoCentimos",
        coalesce(t.promo_cents,0) AS "promocionEnvioCentimos",
        o.payment_method AS "medioPago", o.cash_tendered_cents AS "pagaConCentimos",
        CASE WHEN o.cash_tendered_cents IS NULL THEN NULL ELSE (o.cash_tendered_cents - ((o.total_cents + coalesce(t.fee_cents,0)) - o.wallet_cents))::int END AS "vueltoCentimos",
        CASE WHEN t.order_id IS NULL THEN 'recojo' ELSE 'delivery' END AS modo,
        CASE WHEN t.order_id IS NOT NULL THEN jsonb_build_object('estado',t.state,'franja',t.slot,'zona',t.zone,'fecha',t.service_date,'direccion',t.destination) END AS entrega,o.branch_id AS "branchId",o.pickup_address AS address,
        b.lat::float8 AS "_sedeLat", b.lng::float8 AS "_sedeLng", m.prep_minutes AS "_prep",
        t.dest_lat::float8 AS "_destLat", t.dest_lng::float8 AS "_destLng", t.state AS "_tripState",
        coalesce(pos.lat::float8, r.last_lat::float8) AS "_repLat",
        coalesce(pos.lng::float8, r.last_lng::float8) AS "_repLng",
        coalesce(t.delivered_at, o.created_at) AS "_cerradoEn",
        o.scheduled_for AS "programadoPara", o.eta_min_at AS "_etaMinAt", o.eta_max_at AS "_etaMaxAt",
        b.busy_extra_minutes AS "_busyExtra", b.auto_busy_extra_minutes AS "_autoBusyExtra",
        o.extra_prep_minutes AS "_extraPrep",
        CASE WHEN o.external_summary <> ''
          THEN jsonb_build_array(jsonb_build_object('productId','externo','lineKey','externo','name',o.external_summary,'quantity',1,'unitCents',o.total_cents,'selectedOptions','[]'::jsonb))
          ELSE COALESCE(jsonb_agg(jsonb_build_object('productId',i.product_id,'lineKey',i.line_key,'name',i.name,'quantity',i.quantity,
            'unitCents',i.unit_cents,'selectedOptions',i.selected_options) ORDER BY i.line_key) FILTER (WHERE i.product_id IS NOT NULL), '[]'::jsonb)
        END AS items
     FROM orders o
     JOIN branches b ON b.id=o.branch_id
     JOIN merchants m ON m.id=b.merchant_id
     LEFT JOIN order_items i ON o.id=i.order_id
     LEFT JOIN delivery_trips t ON t.order_id=o.id
     LEFT JOIN delivery_riders r ON r.id=t.rider_id
     LEFT JOIN LATERAL (SELECT lat, lng FROM delivery_positions WHERE order_id=t.order_id
       AND recorded_at > now() - interval '10 minutes' ORDER BY recorded_at DESC LIMIT 1) pos ON true
     WHERE o.tracking_hash=$1 GROUP BY o.id,t.order_id,b.id,m.id,pos.lat,pos.lng,r.id`, [digest(token)]);
  if (!found.rows[0]) throw new PurchaseError(404, "PEDIDO_DESCONOCIDO", "No se encontró este acceso al pedido.");
  const { _orderId, _sedeLat, _sedeLng, _prep, _destLat, _destLng, _tripState, _repLat, _repLng, _cerradoEn,
    _etaMinAt, _etaMaxAt, _busyExtra, _autoBusyExtra, _extraPrep, ...row } = found.rows[0];
  let etaMin: number | null = null;
  let polilinea: [number, number][] | null = null;
  const prepEfectivo = calcularPreparacionMin({
    basePrepMin: _prep,
    busyExtraMin: _busyExtra ?? 0,
    autoBusyExtraMin: _autoBusyExtra ?? 0,
    orderExtraMin: _extraPrep ?? 0,
  });
  if (row.modo === "delivery" && _sedeLat != null && _sedeLng != null && _destLat != null && _destLng != null
      && _tripState && !["entregado", "cancelado", "rechazado", "incidencia"].includes(_tripState)) {
    const est = estimarEntregaMin({
      sede: { lat: _sedeLat, lng: _sedeLng },
      destino: { lat: _destLat, lng: _destLng },
      repartidor: _repLat != null && _repLng != null ? { lat: _repLat, lng: _repLng } : null,
      preparacionMin: row.status === "listo" ? 0 : prepEfectivo,
      enCamino: _tripState === "retirado",
    });
    etaMin = est.min;
    polilinea = est.polilinea;
  }
  const ahora = ahoraLima();
  const rango = calcularRangoEta({
    prepMin: row.status === "listo" ? 5 : prepEfectivo,
    rutaLocalClienteMin: etaMin != null ? Math.max(0, etaMin - (row.status === "listo" ? 0 : prepEfectivo)) : 0,
    ahora,
  });
  const retrasoGrave = _etaMaxAt != null && (ahora.getTime() - new Date(_etaMaxAt).getTime()) >= 20 * 60_000;
  const { rows: casos } = await pool.query(
    `SELECT reference AS referencia, reason AS motivo, status AS estado, approved_amount_cents AS "aprobadoCentimos",
        compensation_type AS "formaDevolucion", refund_operation_number AS "numeroOperacion", created_at AS "creadoEn"
     FROM support_cases WHERE order_id=$1 ORDER BY created_at DESC`, [_orderId]);
  const cerrado = ["entregado", "recogido", "cancelado", "rechazado"].includes(row.status);
  const puedeReportar = (!cerrado && (_tripState === "incidencia" || retrasoGrave))
    || (cerrado && _cerradoEn != null && (ahora.getTime() - new Date(_cerradoEn).getTime()) <= 48 * 3_600_000);
  return {
    ...row,
    etaMin: etaMin ?? rango.minMin,
    etaRango: rango.rangoTexto,
    retrasoGrave,
    polilinea,
    puedeCancelar: ["recibido", "programado"].includes(row.status),
    puedeReportar,
    casos,
  };
}
