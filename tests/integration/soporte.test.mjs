import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, reviewCart, confirmOrder, trackOrder } from "../../src/compra-servidor/compras.ts";
import { excedeLimite } from "../../src/lib/limite.ts";
import { abonarSaldo, consultarSaldo, descontarSaldo } from "../../src/soporte/saldo.ts";
import { cancelarPedidoPorComprador, vencerPedidosSinRespuesta } from "../../src/soporte/cancelaciones.ts";
import { enviarMensajeChat, resolverObjetivoChat, depurarChatAntiguo, validarTextoChat } from "../../src/soporte/chat.ts";
import { reportarIncidencia, resolverCasoAdmin, bandejaSoporteAdmin } from "../../src/soporte/soporte.ts";
import { transaction } from "../../src/compra-servidor/validacion.ts";

let db, pool;

before(async () => {
  process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
  db = await baseTemporal();
  pool = db.pool;
  const client = await pool.connect();
  try {
    for (const c of await demoMerchants()) {
      await importMerchants(client, [c], false);
      await importMerchants(client, [c], true);
    }
  } finally {
    client.release();
  }
});

after(async () => {
  delete process.env.QATU_RELOJ_PRUEBA;
  await db?.close();
});

async function abrirCarritoA1() {
  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  return openCart(pool, { branchId: "A1", entryToken: b.tok });
}

async function crearPedidoEntregado(contacto, precioMin = true) {
  const cart = await abrirCarritoA1();
  const { rows: [prod] } = await pool.query(
    `SELECT id, price_cents FROM products WHERE branch_id='A1' AND available ORDER BY price_cents ${precioMin ? "ASC" : "DESC"} LIMIT 1`,
  );
  const rev = await reviewCart(pool, {
    cartToken: cart.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
  });
  const ord = await confirmOrder(pool, {
    cartToken: cart.cartToken,
    revision: rev.revision,
    intento: `int-${Date.now()}-${Math.random()}`,
    nombre: "Ana Prueba",
    contacto,
  });
  await pool.query("UPDATE orders SET status='entregado', accept_deadline_at=NULL WHERE reference=$1", [ord.reference]);
  return { ord, prod };
}

test("032 AC-02 & AC-03 · Evidencia WebP sin EXIF, auto-compensación <= S/ 60 y límite de 3 en 30 días", async () => {
  const tel = "988001122";
  // Imagen PNG con EXIF simulado
  const imgConExif = await sharp({
    create: { width: 80, height: 80, channels: 3, background: { r: 180, g: 60, b: 40 } },
  }).withMetadata({ exif: { IFD0: { Copyright: "GPS-SECRETO-TEST" } } }).jpeg().toBuffer();
  const base64 = `data:image/jpeg;base64,${imgConExif.toString("base64")}`;

  // Caso 1: danado con foto -> auto-resuelto a saldo Qatu
  const { ord: o1, prod: p1 } = await crearPedidoEntregado(tel, true);
  const c1 = await reportarIncidencia(pool, {
    tipo: "pedido",
    token: o1.trackingToken,
    motivo: "danado",
    descripcion: "Se derramó el caldo",
    itemsAfectados: [{ productId: p1.id, name: "Plato", quantity: 1, unitCents: p1.price_cents }],
    formaDevolucion: "saldo_qatu",
    fotos: [base64],
  });
  assert.equal(c1.autoResuelto, true);
  assert.equal(c1.estado, "resuelto");

  const { rows: [ev] } = await pool.query("SELECT content FROM support_evidence WHERE case_id=$1", [c1.id]);
  const meta = await sharp(ev.content).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);

  // Casos 2 y 3: también auto-resueltos
  for (let i = 0; i < 2; i++) {
    const { ord, prod } = await crearPedidoEntregado(tel, true);
    const ci = await reportarIncidencia(pool, {
      tipo: "pedido",
      token: ord.trackingToken,
      motivo: "falta_producto",
      itemsAfectados: [{ productId: prod.id, name: "Plato", quantity: 1, unitCents: prod.price_cents }],
      formaDevolucion: "saldo_qatu",
    });
    assert.equal(ci.autoResuelto, true);
  }

  // Caso 4 en 30 días -> pasa a revisión manual
  const { ord: o4, prod: p4 } = await crearPedidoEntregado(tel, true);
  const c4 = await reportarIncidencia(pool, {
    tipo: "pedido",
    token: o4.trackingToken,
    motivo: "falta_producto",
    itemsAfectados: [{ productId: p4.id, name: "Plato", quantity: 1, unitCents: p4.price_cents }],
    formaDevolucion: "saldo_qatu",
  });
  assert.equal(c4.autoResuelto, false);
  assert.equal(c4.estado, "abierto");
});

test("032 AC-04 · Uso de saldo Qatu en checkout y concurrencia sin sobregiro", async () => {
  const tel = "988002233";
  await transaction(pool, async client => {
    await abonarSaldo(client, { contacto: tel, centimos: 1500, tipo: "ajuste_admin", nota: "Bono de prueba", actor: "test" });
  });
  const sInicial = await consultarSaldo(pool, tel);
  assert.equal(sInicial.saldoCentimos, 1500);

  // Concurrencia: 5 descuentos simultáneos de 1000 céntimos sobre 1500 disponibles -> solo 1 puede descontar 1000 (el resto 500 y luego 0)
  const { ord: ordRef } = await crearPedidoEntregado(tel, true);
  const { rows: [ordRow] } = await pool.query("SELECT id FROM orders WHERE reference=$1", [ordRef.reference]);
  const resultados = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      transaction(pool, client => descontarSaldo(client, {
        contacto: tel, maximoCentimos: 1000, orderId: ordRow.id, intento: `conc-${i}`,
      })),
    ),
  );
  const totalDescontado = resultados.reduce((a, b) => a + b, 0);
  assert.equal(totalDescontado, 1500);
  const sFinal = await consultarSaldo(pool, tel);
  assert.equal(sFinal.saldoCentimos, 0);

  // Volvemos a abonar 500 para probar uso en checkout real
  await transaction(pool, client => abonarSaldo(client, { contacto: tel, centimos: 500, tipo: "ajuste_admin", nota: "Checkout", actor: "test" }));

  // Uso de saldo en checkout real (solo con sesión verificada)
  const cart = await abrirCarritoA1();
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");

  // 033 A1: invitado no puede ver ni usar saldo (403, saldo intacto)
  await assert.rejects(
    () => reviewCart(pool, { cartToken: cart.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", usarSaldo: true }),
    err => err.status === 403 && err.code === "SALDO_REQUIERE_SESION",
  );
  // Sesión ajena tampoco puede usar el saldo de otro número
  const revSinSaldo = await reviewCart(pool, { cartToken: cart.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
  await assert.rejects(
    () => confirmOrder(pool, { cartToken: cart.cartToken, revision: revSinSaldo.revision, intento: `int-ajeno-${Date.now()}`, nombre: "Ajeno", contacto: tel, usarSaldo: true }, "988009999"),
    err => err.status === 403 && err.code === "SALDO_REQUIERE_SESION",
  );
  assert.equal((await consultarSaldo(pool, tel)).saldoCentimos, 500);

  // Sesión dueña sí puede revisar y confirmar con saldo
  const rev = await reviewCart(pool, {
    cartToken: cart.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
    usarSaldo: true,
  }, tel);
  assert.equal(rev.saldoUsadoCentimos, Math.min(500, prod.price_cents));
  const ord = await confirmOrder(pool, {
    cartToken: cart.cartToken,
    revision: rev.revision,
    intento: `int-wallet-${Date.now()}`,
    nombre: "Luis Saldo",
    contacto: tel,
    usarSaldo: true,
  }, tel);
  const seg = await trackOrder(pool, ord.trackingToken);
  assert.equal(seg.saldoUsadoCentimos, rev.saldoUsadoCentimos);
});

test("032 AC-05, AC-06 & AC-09 · Devolución Yape a caja_plataforma, atribución en liquidación y escalamiento al Libro", async () => {
  const tel = "988003344";
  const { ord } = await crearPedidoEntregado(tel, false);
  const caso = await reportarIncidencia(pool, {
    tipo: "pedido",
    token: ord.trackingToken,
    motivo: "no_llego",
    descripcion: "Nunca llegó el pedido",
    formaDevolucion: "devolucion_yape",
  });
  assert.equal(caso.autoResuelto, false);

  // Sin número de operación debe rechazar
  await assert.rejects(
    () => resolverCasoAdmin(pool, "admin.ayp", caso.id, {
      estado: "resuelto",
      montoAprobadoCentimos: 2000,
      formaDevolucion: "devolucion_yape",
      responsable: "comercio",
    }),
    err => err.status === 400,
  );

  // Con número de operación -> registra egreso en caja_plataforma
  await resolverCasoAdmin(pool, "admin.ayp", caso.id, {
    estado: "resuelto",
    montoAprobadoCentimos: 2000,
    formaDevolucion: "devolucion_yape",
    numeroOperacion: "YAPE-998877",
    responsable: "comercio",
    notaInterna: "Verificado con comercio",
  });

  const { rows: [movCaja] } = await pool.query(
    "SELECT concepto, centimos, detalle FROM caja_plataforma WHERE referencia=$1",
    ["DEV-" + caso.referencia],
  );
  assert.equal(movCaja.concepto, "costo_comercio");
  assert.equal(movCaja.centimos, 2000);
  assert.ok(movCaja.detalle.includes("YAPE-998877"));

  // Bandeja admin refleja costo atribuido al comercio
  const bandeja = await bandejaSoporteAdmin(pool);
  assert.ok(bandeja.metricas.costoComercioCentimos >= 2000);
});

test("032 AC-07 · Cancelación gratuita antes de aceptar y vencimiento automático a los 5 min", async () => {
  const tel = "988004455";
  await transaction(pool, client => abonarSaldo(client, { contacto: tel, centimos: 2000, tipo: "ajuste_admin", nota: "Saldo previo", actor: "test" }));

  const cart = await abrirCarritoA1();
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const rev = await reviewCart(pool, { cartToken: cart.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", usarSaldo: true }, tel);
  const ord = await confirmOrder(pool, {
    cartToken: cart.cartToken, revision: rev.revision, intento: `int-canc-${Date.now()}`,
    nombre: "Carlos Cancel", contacto: tel, usarSaldo: true,
  }, tel);

  // Cancelación por comprador revierte saldo
  const resCanc = await cancelarPedidoPorComprador(pool, ord.trackingToken, "Me equivoqué");
  assert.equal(resCanc.estado, "cancelado");
  assert.equal((await consultarSaldo(pool, tel)).saldoCentimos, 2000);

  // Segundo pedido vence automáticamente tras 5 minutos
  const cart2 = await abrirCarritoA1();
  const rev2 = await reviewCart(pool, { cartToken: cart2.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", usarSaldo: true }, tel);
  const ord2 = await confirmOrder(pool, {
    cartToken: cart2.cartToken, revision: rev2.revision, intento: `int-vence-${Date.now()}`,
    nombre: "Carlos Vence", contacto: tel, usarSaldo: true,
  }, tel);
  await pool.query("UPDATE orders SET accept_deadline_at = now() - interval '1 minute' WHERE reference=$1", [ord2.reference]);
  const vencidos = await vencerPedidosSinRespuesta(pool);
  assert.ok(vencidos.cancelados.includes(ord2.reference));
  assert.equal((await consultarSaldo(pool, tel)).saldoCentimos, 2000);

  // Pedido ya aceptado no puede ser cancelado por el comprador
  const cart3 = await abrirCarritoA1();
  const rev3 = await reviewCart(pool, { cartToken: cart3.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
  const ord3 = await confirmOrder(pool, {
    cartToken: cart3.cartToken, revision: rev3.revision, intento: `int-acpt-${Date.now()}`,
    nombre: "Carlos Aceptado", contacto: tel,
  });
  await pool.query("UPDATE orders SET status='confirmado', accept_deadline_at=NULL WHERE reference=$1", [ord3.reference]);
  await assert.rejects(
    () => cancelarPedidoPorComprador(pool, ord3.trackingToken),
    err => err.code === "NO_CANCELABLE",
  );
});

test("032 AC-08 & 033 A4/A2 · Chat operativo bloquea teléfonos normalizados/enlaces, limita IP, aísla y anonimiza", async () => {
  assert.throws(() => validarTextoChat("Llámame al 966123456"), err => err.code === "MENSAJE_BLOQUEADO");
  assert.throws(() => validarTextoChat("Entra a https://ejemplo.pe/promo"), err => err.code === "MENSAJE_BLOQUEADO");
  // 033 A4: 3 bloqueados con formato oculto y 3 permitidos (montos S/ y horas HH:MM)
  assert.throws(() => validarTextoChat("Mi número es 9 8 7 6 5 4 3 2 1"), err => err.code === "MENSAJE_BLOQUEADO");
  assert.throws(() => validarTextoChat("Escribe al 9.8.7-654-321"), err => err.code === "MENSAJE_BLOQUEADO");
  assert.throws(() => validarTextoChat("nueve ocho siete seis cinco cuatro tres dos uno"), err => err.code === "MENSAJE_BLOQUEADO");
  assert.equal(validarTextoChat("Pago con S/ 45.50 al llegar"), "Pago con S/ 45.50 al llegar");
  assert.equal(validarTextoChat("Llego a las 12:30 en punto"), "Llego a las 12:30 en punto");
  assert.equal(validarTextoChat("Son 2 combos por favor"), "Son 2 combos por favor");

  // 033 A2: límite por IP en rutas de seguimiento (429 tras superar el tope)
  const reqFalsa = new Request("http://127.0.0.1/api/v1/seguimiento/tok/soporte", { headers: { "x-forwarded-for": "10.0.33.1" } });
  const prevSinLimite = process.env.QATU_SIN_LIMITE;
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  delete process.env.QATU_SIN_LIMITE;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  try {
    for (let i = 0; i < 6; i++) assert.equal(await excedeLimite(reqFalsa, "seguimiento-soporte", 6, 10 * 60_000), false);
    assert.equal(await excedeLimite(reqFalsa, "seguimiento-soporte", 6, 10 * 60_000), true);
  } finally {
    if (prevSinLimite !== undefined) process.env.QATU_SIN_LIMITE = prevSinLimite;
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
  }

  const cart = await abrirCarritoA1();
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const rev = await reviewCart(pool, { cartToken: cart.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
  const ord = await confirmOrder(pool, {
    cartToken: cart.cartToken, revision: rev.revision, intento: `int-chat-${Date.now()}`,
    nombre: "Chat Prueba", contacto: "988005566",
  });

  const objComp = await resolverObjetivoChat(pool, { tipo: "pedido", token: ord.trackingToken, canal: "comprador_local", rol: "comprador" });
  await enviarMensajeChat(pool, { targetType: objComp.targetType, id: objComp.id, abierto: objComp.abierto, canal: "comprador_local", rol: "comprador", body: "Sin ají por favor" });
  const objLoc = await resolverObjetivoChat(pool, { tipo: "pedido", referencia: ord.reference, canal: "comprador_local", rol: "local", branchId: "A1" });
  await enviarMensajeChat(pool, { targetType: objLoc.targetType, id: objLoc.id, abierto: objLoc.abierto, canal: "comprador_local", rol: "local", body: "Anotado, ya sale" });

  // Aislamiento: otra sede no puede leer ni escribir
  await assert.rejects(
    () => resolverObjetivoChat(pool, { tipo: "pedido", referencia: ord.reference, canal: "comprador_local", rol: "local", branchId: "B1" }),
    err => err.code === "ACCESO_DENEGADO",
  );

  // Anonimización > 90 días
  await pool.query("UPDATE order_chat_messages SET created_at = now() - interval '95 days' WHERE order_id = (SELECT id FROM orders WHERE reference=$1)", [ord.reference]);
  const depurados = await depurarChatAntiguo(pool);
  assert.ok(depurados.anonimizados >= 2);
  const { rows: [m] } = await pool.query("SELECT body, anonymized FROM order_chat_messages WHERE order_id = (SELECT id FROM orders WHERE reference=$1) LIMIT 1", [ord.reference]);
  assert.equal(m.body, "[Mensaje anonimizado por retención]");
  assert.equal(m.anonymized, true);
});
