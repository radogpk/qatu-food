import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { baseTemporal } from "../tests/integration/base-temporal.mjs";
import { demoMerchants, importMerchants } from "./db.mjs";

const args = process.argv.slice(2);
const idxBase = args.indexOf("--base-url");
const urlBaseExterno = idxBase >= 0 && args[idxBase + 1] ? args[idxBase + 1].replace(/\/$/, "") : null;
const ipPorComprador = args.includes("--ip-por-comprador");
const xff = (grupo, idx) => (ipPorComprador ? { "x-forwarded-for": `198.18.${grupo}.${(idx % 250) + 1}` } : {});

function puertoLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on("error", reject);
  });
}

function percentil(valores, p) {
  const ordenados = [...valores].sort((a, b) => a - b);
  const idx = Math.min(ordenados.length - 1, Math.floor((ordenados.length - 1) * p));
  return Number(ordenados[idx].toFixed(2));
}

async function medirLotes(total, concurrencia, tarea) {
  const tiempos = [];
  const resultados = [];
  const inicioTotal = performance.now();
  for (let i = 0; i < total; i += concurrencia) {
    const lote = Array.from({ length: Math.min(concurrencia, total - i) }, (_, j) => (async () => {
      const t0 = performance.now();
      const res = await tarea(i + j);
      tiempos.push(performance.now() - t0);
      return res;
    })());
    resultados.push(...await Promise.all(lote));
  }
  const duracionMs = Number((performance.now() - inicioTotal).toFixed(2));
  return {
    total,
    concurrencia,
    duracionMs,
    rps: Number(((total * 1000) / duracionMs).toFixed(2)),
    p50Ms: percentil(tiempos, 0.5),
    p95Ms: percentil(tiempos, 0.95),
    p99Ms: percentil(tiempos, 0.99),
    resultados,
  };
}

const base = urlBaseExterno
  ? (() => {
      const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      return { pool, databaseUrl: process.env.DATABASE_URL, close: () => pool.end() };
    })()
  : await baseTemporal();
const puerto = urlBaseExterno ? null : await puertoLibre();
const urlBase = urlBaseExterno ?? `http://127.0.0.1:${puerto}`;
let srv;

try {
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }

  if (!urlBaseExterno) {
    srv = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(puerto)], {
      env: { ...process.env, DATABASE_URL: base.databaseUrl, NEXT_TELEMETRY_DISABLED: "1", QATU_SIN_LIMITE: "1", QATU_PRUEBAS_URL: urlBase, QATU_RELOJ_PRUEBA: "2026-12-13T15:00:00-05:00" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Diagnóstico opcional: QATU_CARGA_LOG=<archivo> guarda la salida de error del servidor.
    if (process.env.QATU_CARGA_LOG) srv.stderr.pipe((await import("node:fs")).createWriteStream(process.env.QATU_CARGA_LOG));
  }

  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`${urlBase}/api/v1/salud`);
      if (r.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }

  // 1) Lectura concurrente de catálogo + imagen (80 peticiones, concurrencia 20).
  // El primer lote tras iniciar el servidor paga compilación JIT y conexiones nuevas al pool: se mide
  // aparte como arranque en frío para que el p95 en caliente sea comparable entre corridas.
  const leer = async i => {
    const ruta = i % 2 === 0 ? "/api/v1/comercios/polleria?sede=A1" : "/imagenes/pollo.jpg";
    const r = await fetch(`${urlBase}${ruta}`, { headers: xff(1, i) });
    await r.arrayBuffer();
    return r.status;
  };
  const arranqueEnFrio = await medirLotes(20, 20, leer);
  assert.ok(arranqueEnFrio.resultados.every(s => s === 200), "Las lecturas en frío deben devolver 200.");
  const lectura = await medirLotes(80, 20, leer);
  assert.ok(lectura.resultados.every(s => s === 200), "Todas las lecturas deben devolver 200.");

  // 2) Contención de cupos en hora punta (10 compras simultáneas compitiendo por 2 cupos)
  const franja = (await (await fetch(`${urlBase}/api/v1/despacho/opciones?sede=A1`)).json())
    .opciones.find(o => o.franja === "Ensayo local" && o.disponibles >= 2);
  assert.ok(franja);
  // La capacidad se define por aliado, zona y franja en delivery_rules; los ocupados se cuentan en delivery_trips.
  // Se fija la capacidad para que queden exactamente 2 plazas libres en la fecha cotizada.
  const ajuste = await base.pool.query(
    `UPDATE delivery_rules r SET capacity = 2 + (
       SELECT count(*)::int FROM delivery_trips t WHERE t.carrier_id=r.carrier_id AND t.zone=r.zone AND t.slot=r.slot
         AND t.service_date=$3::date AND (t.state NOT IN ('cancelado','rechazado','incidencia') OR t.picked_up_at IS NOT NULL))
     FROM delivery_branches b
     WHERE b.branch_id='A1' AND r.carrier_id=b.carrier_id AND r.zone=$1 AND r.slot=$2`,
    [franja.zona, franja.franja, franja.fecha],
  );
  assert.equal(ajuste.rowCount, 1, "Debe ajustarse exactamente una regla de reparto.");
  const comprobacion = (await (await fetch(`${urlBase}/api/v1/despacho/opciones?sede=A1`)).json())
    .opciones.find(o => o.zona === franja.zona && o.franja === franja.franja && o.fecha === franja.fecha);
  assert.equal(comprobacion?.disponibles, 2, "La franja debe ofrecer exactamente 2 cupos antes de la contención.");
  const { direct_entry_token: tokenEntrada } = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];

  const contencion = await medirLotes(10, 10, async idx => {
    const h = { "content-type": "application/json", ...xff(2, idx) };
    const c = await (await fetch(`${urlBase}/api/v1/carritos`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ branchId: "A1", entryToken: tokenEntrada }),
    })).json();
    const rev = await (await fetch(`${urlBase}/api/v1/carritos/revisar`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        cartToken: c.cartToken,
        items: [{ productId: "A-P01", quantity: 1 }],
        entrega: { zona: franja.zona, fecha: franja.fecha, franja: franja.franja, direccion: `Av. Carga ${idx}` },
      }),
    })).json();
    const conf = await fetch(`${urlBase}/api/v1/pedidos`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        cartToken: c.cartToken, revision: rev.revision, intento: randomUUID(),
        nombre: `Cliente ${idx}`, contacto: "966000999",
      }),
    });
    const body = await conf.json();
    return { status: conf.status, code: body.code ?? null, reference: body.reference ?? null };
  });

  const okContencion = contencion.resultados.filter(r => r.status === 200);
  const sinCupo = contencion.resultados.filter(r => r.status === 409 && r.code === "SIN_CUPO");
  assert.equal(okContencion.length, 2, "Solo deben aprobarse exactamente 2 pedidos.");
  assert.equal(sinCupo.length, 8, "Los 8 restantes deben recibir 409 SIN_CUPO.");

  // 3) Idempotencia bajo 10 reintentos paralelos
  const cIdem = await (await fetch(`${urlBase}/api/v1/carritos`, {
    method: "POST",
    headers: { "content-type": "application/json", ...xff(4, 0) },
    body: JSON.stringify({ branchId: "A1", entryToken: tokenEntrada }),
  })).json();
  const revIdem = await (await fetch(`${urlBase}/api/v1/carritos/revisar`, {
    method: "POST",
    headers: { "content-type": "application/json", ...xff(4, 0) },
    body: JSON.stringify({ cartToken: cIdem.cartToken, items: [{ productId: "A-P01", quantity: 1 }] }),
  })).json();
  const payloadIdem = JSON.stringify({
    cartToken: cIdem.cartToken, revision: revIdem.revision, intento: randomUUID(), nombre: "Idem", contacto: "966111222",
  });
  const idempotencia = await medirLotes(10, 10, async idx => {
    const r = await fetch(`${urlBase}/api/v1/pedidos`, {
      method: "POST", headers: { "content-type": "application/json", ...xff(4, idx) }, body: payloadIdem,
    });
    return { status: r.status, reference: (await r.json()).reference };
  });
  assert.ok(idempotencia.resultados.every(r => r.status === 200));
  assert.equal(new Set(idempotencia.resultados.map(r => r.reference)).size, 1);

  // 4) 029 · Asignación bajo concurrencia: 5 repartidores (1 viaje a la vez) aceptan sus ofertas mientras el despachador asigna
  // a mano los mismos envíos. Invariantes: un envío nunca queda con dos repartidores, nadie supera su capacidad y no hay dos
  // ofertas pendientes por envío ni por repartidor.
  const claveCarga = "Carga-Reparto-029!";
  for (let i = 1; i <= 5; i += 1) {
    const sal = randomBytes(16).toString("hex");
    await base.pool.query(`INSERT INTO delivery_riders(id,carrier_id,login,password_hash,must_change_password,name,phone,vehicle,plate,doc_type,doc_number,on_shift,available_since,docs_status,training_completed,legal_version)
      VALUES($1,'aliado-demo',$2,$3,false,$4,$5,'moto',$6,'DNI',$7,true,now() - make_interval(secs => $8),'aprobado',true,'v1.0-2026-12')`,
      ["RCARGA0" + i, "carga" + i + ".reparto", "scrypt:" + sal + ":" + scryptSync(claveCarga, sal, 64).toString("hex"), "Carga " + i,
        "90000010" + i, "CARGA-0" + i, "1000000" + i, i * 10]);
  }
  const entrar = async (login, password, idx = 0) => {
    const r = await fetch(`${urlBase}/api/v1/operador/sesion`, { method: "POST", headers: { "content-type": "application/json", ...xff(5, idx) }, body: JSON.stringify({ login, password }) });
    assert.equal(r.status, 200, "ingreso " + login);
    return r.headers.get("set-cookie").split(";")[0];
  };
  const cookiesRepartidores = await Promise.all([1, 2, 3, 4, 5].map(i => entrar("carga" + i + ".reparto", claveCarga, i)));
  const cookieDespacho = await entrar("operador.local", "AliadoLocal-002!", 10);
  const operar = async (cookie, ruta, datos) => {
    const r = await fetch(`${urlBase}/api/v1/operador/${ruta}`, { method: datos ? "POST" : "GET", headers: { cookie, ...xff(5, 20), ...(datos ? { "content-type": "application/json" } : {}) },
      body: datos ? JSON.stringify(datos) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const ENVIOS = 15;
  const creados = await medirLotes(ENVIOS, 15, async i => {
    const r = await fetch(`${urlBase}/api/v1/envios`, { method: "POST", headers: { "content-type": "application/json", ...xff(6, i) }, body: JSON.stringify({
      intento: randomUUID(), remitente: "Remitente Carga", contactoRemitente: "966000111", direccionOrigen: "Jr. Carga " + i, origen: { lat: -13.1601, lng: -74.2251 },
      destinatario: "Destino Carga", contactoDestinatario: "966000222", direccionDestino: "Av. Carga " + i, destino: { lat: -13.1700, lng: -74.2150 },
      descripcion: "Paquete de ensayo", tamano: "pequeno", medioPago: "efectivo", declaraPermitido: true }) });
    return { status: r.status, referencia: (await r.json()).referencia };
  });
  assert.ok(creados.resultados.every(r => r.status === 201 || r.status === 200), "Todos los envíos deben registrarse.");
  const invariantes = async () => {
    const [dobles] = (await base.pool.query(`SELECT
      (SELECT count(*) FROM (SELECT parcel_id FROM delivery_offers WHERE state='pendiente' AND parcel_id IS NOT NULL GROUP BY parcel_id HAVING count(*)>1) x)::int AS "porEnvio",
      (SELECT count(*) FROM (SELECT rider_id FROM delivery_offers WHERE state='pendiente' GROUP BY rider_id HAVING count(*)>1) x)::int AS "porRepartidor",
      (SELECT count(*) FROM delivery_riders r WHERE (SELECT count(*) FROM parcels p WHERE p.rider_id=r.id AND p.state IN ('aceptado','recogido')) > r.capacity)::int AS "sobreCapacidad"`)).rows;
    assert.deepEqual(dobles, { porEnvio: 0, porRepartidor: 0, sobreCapacidad: 0 }, "Invariantes de asignación");
  };
  const respuestas = [];
  let rondas = 0;
  while (rondas < 12) {
    rondas += 1;
    const { rows: [{ pendientes }] } = await base.pool.query("SELECT count(*)::int AS pendientes FROM parcels WHERE state<>'entregado'");
    if (!pendientes) break;
    // Cada repartidor acepta lo que le ofrecen mientras el despachador asigna a mano envíos sin repartidor.
    const sinRepartidor = (await operar(cookieDespacho, "envios")).body.envios.filter(e => e.estado === "solicitado").map(e => e.referencia);
    const tareas = [
      ...cookiesRepartidores.map(c => async () => {
        const of = (await operar(c, "ofertas")).body.ofertas ?? [];
        return Promise.all(of.map(o => operar(c, "ofertas/" + o.id, { decision: "aceptar" })));
      }),
      ...sinRepartidor.slice(0, 3).map((ref, k) => async () => [await operar(cookieDespacho, "envios/" + ref + "/asignar", { repartidor: "RCARGA0" + ((rondas + k) % 5 + 1) })]),
    ];
    const lote = await medirLotes(tareas.length, tareas.length, i => tareas[i]());
    for (const t of lote.resultados) for (const r of t) respuestas.push(r.status === 200 ? "ok" : r.body.code ?? String(r.status));
    await invariantes();
    // Quien tiene un envío lo recoge y entrega, y queda libre para la siguiente ronda.
    await Promise.all(cookiesRepartidores.map(async c => {
      for (const e of (await operar(c, "envios")).body.envios.filter(x => x.estado === "aceptado" || x.estado === "recogido")) {
        if (e.estado === "aceptado") await operar(c, "envios/" + e.referencia, { estado: "recogido", intento: randomUUID() });
        await operar(c, "envios/" + e.referencia, { estado: "entregado", intento: randomUUID() });
      }
    }));
    await invariantes();
    // El barrido (que también corre en cada consulta del portal) ofrece lo que quedó libre.
    await operar(cookieDespacho, "repartidores");
  }
  const { rows: [final] } = await base.pool.query(`SELECT count(*) FILTER (WHERE state='entregado')::int AS entregados,
    count(*) FILTER (WHERE rider_id IS NULL)::int AS "sinRepartidor" FROM parcels`);
  assert.equal(final.entregados, ENVIOS, "Todos los envíos deben terminar entregados.");
  assert.equal(final.sinRepartidor, 0, "Cada envío debe tener exactamente un repartidor.");
  const { rows: [eventos] } = await base.pool.query(`SELECT count(*)::int AS n FROM (SELECT parcel_id FROM parcel_events WHERE state='entregado' GROUP BY parcel_id HAVING count(*)>1) x`);
  assert.equal(eventos.n, 0, "Ningún envío se entrega dos veces.");
  const cuenta = respuestas.reduce((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {});

  // 5) 031 · Latencia de cálculo de rutas sobre el grafo OSM de Huamanga (50 rutas distintas, meta p95 < 50 ms)
  const rutasHuamanga = await medirLotes(50, 5, async i => {
    const origen = { lat: -13.152 - (i % 7) * 0.003, lng: -74.230 + (i % 5) * 0.003 };
    const destino = { lat: -13.175 + (i % 6) * 0.003, lng: -74.212 - (i % 4) * 0.003 };
    const r = await fetch(`${urlBase}/api/v1/mapa/ruta`, {
      method: "POST", headers: { "content-type": "application/json", ...xff(3, i) }, body: JSON.stringify({ origen, destino }),
    });
    assert.equal(r.status, 200);
    return (await r.json()).distanciaM;
  });
  const limiteRutasP95 = urlBaseExterno ? 250 : 50;
  assert.ok(rutasHuamanga.p95Ms < limiteRutasP95, `p95 de rutas (${rutasHuamanga.p95Ms} ms) debe ser < ${limiteRutasP95} ms`);

  // 6) 032 · Concurrencia en gasto de saldo Qatu: 10 descuentos paralelos sobre S/ 20.00 -> total descontado <= 2000 y saldo >= 0
  const telSaldo = "988999111";
  await base.pool.query(
    `INSERT INTO wallet_movements(buyer_phone, kind, amount_cents, note, created_by)
     VALUES($1, 'ajuste_admin', 2000, 'Carga saldo 032', 'carga')`,
    [telSaldo],
  );
  const { rows: [ordCarga] } = await base.pool.query("SELECT id FROM orders LIMIT 1");
  const { descontarSaldo } = await import("../src/soporte/saldo.ts");
  const { transaction } = await import("../src/compra-servidor/validacion.ts");
  const saldoCarga = await medirLotes(10, 10, async i => transaction(base.pool, client =>
    descontarSaldo(client, { contacto: telSaldo, maximoCentimos: 700, orderId: ordCarga.id, intento: `carga-saldo-${i}` }),
  ));
  const descontadoTotal = saldoCarga.resultados.reduce((a, b) => a + b, 0);
  const { rows: [saldoFinalRow] } = await base.pool.query(
    "SELECT coalesce(sum(amount_cents),0)::int AS saldo FROM wallet_movements WHERE buyer_phone=$1",
    [telSaldo],
  );
  assert.equal(descontadoTotal, 2000, "Total descontado debe ser exactamente 2000 céntimos.");
  assert.equal(saldoFinalRow.saldo, 0, "Saldo final no puede ser negativo.");

  // 7) 033 · Franjas concurrentes: 20 checkouts paralelos a la misma franja con capacidad 4 -> exactamente 4 aceptados; y liberación concurrente sin duplicados
  const mananaLima = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date(Date.now() + 86_400_000));
  const slotCarga = `${mananaLima}T14:00:00-05:00`;
  const { openCart, reviewCart, confirmOrder } = await import("../src/compra-servidor/compras.ts");
  const { liberarProgramadosYEstado } = await import("../src/tiempos/saturacion.ts");
  const { rows: [bCarga] } = await base.pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  const { rows: [prodCarga] } = await base.pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const franjasCarga = await medirLotes(20, 20, async i => {
    try {
      const c = await openCart(base.pool, { branchId: "A1", entryToken: bCarga.tok });
      const r = await reviewCart(base.pool, {
        cartToken: c.cartToken,
        items: [{ productId: prodCarga.id, quantity: 1 }],
        medioPago: "efectivo",
        programadoPara: slotCarga,
      });
      const o = await confirmOrder(base.pool, {
        cartToken: c.cartToken,
        revision: r.revision,
        intento: `carga-slot-${i}-${randomUUID()}`,
        nombre: "Slot " + i,
        contacto: "988700" + String(i).padStart(3, "0"),
      });
      return { ok: true, ref: o.reference };
    } catch (e) {
      return { ok: false, code: e.code ?? "ERROR" };
    }
  });
  const aceptadosSlot = franjasCarga.resultados.filter(r => r.ok).length;
  const llenosSlot = franjasCarga.resultados.filter(r => !r.ok && r.code === "FRANJA_LLENA").length;
  assert.equal(aceptadosSlot, 4, `Solo 4 pedidos deben ocupar la franja (fueron ${aceptadosSlot}).`);
  assert.equal(llenosSlot, 16, `Los 16 restantes deben recibir FRANJA_LLENA (fueron ${llenosSlot}).`);

  const { rows: [oLibCarga] } = await base.pool.query("SELECT release_at FROM orders WHERE scheduled_for=$1::timestamptz AND status='programado' LIMIT 1", [slotCarga]);
  const [libA, libB] = await Promise.all([
    liberarProgramadosYEstado(base.pool, new Date(new Date(oLibCarga.release_at).getTime() + 60_000)),
    liberarProgramadosYEstado(base.pool, new Date(new Date(oLibCarga.release_at).getTime() + 60_000)),
  ]);
  assert.equal(libA.liberados.length + libB.liberados.length, 4, "La liberación concurrente de los 4 programados no debe duplicarse.");

  // 8) 034 · Presupuesto concurrente: 30 canjes paralelos de una promo de plataforma con presupuesto para 10 => exactamente 10 aplicados.
  const { actualizarPresupuestoAdmin, estadoPresupuestoMensual, guardarPromocion } = await import("../src/marketing/promociones.ts");
  const { obtenerOCrearCodigoReferido, premiarReferidoAlEntregar } = await import("../src/marketing/referidos.ts");
  await base.pool.query("UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, capacity_active=100 WHERE id='A1'");
  await base.pool.query("UPDATE marketing_promotions SET active=false");
  const { rows: [prodPres] } = await base.pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const promoPres = await guardarPromocion(base.pool, {
    nombre: "Carga Plataforma 20%",
    pagador: "plataforma",
    tipo: "porcentaje",
    descuentoPct: 20,
    minimoCentimos: 0,
    iniciaEn: "2026-01-01T00:00:00-05:00",
    terminaEn: "2027-12-31T23:59:00-05:00",
    activo: true,
  }, null);
  const descPorPedido = Math.round((prodPres.price_cents * 20) / 100);
  const presInicial = await estadoPresupuestoMensual(base.pool);
  await actualizarPresupuestoAdmin(base.pool, { topeCentimos: presInicial.gastadoCentimos + 10 * descPorPedido });

  const carritosPres = [];
  for (let i = 0; i < 30; i += 1) {
    const c = await openCart(base.pool, { branchId: "A1", entryToken: bCarga.tok });
    const r = await reviewCart(base.pool, { cartToken: c.cartToken, items: [{ productId: prodPres.id, quantity: 1 }], medioPago: "efectivo" });
    carritosPres.push({ cartToken: c.cartToken, revision: r.revision });
  }
  const presCarga = await medirLotes(30, 30, async i => {
    try {
      const o = await confirmOrder(base.pool, {
        cartToken: carritosPres[i].cartToken,
        revision: carritosPres[i].revision,
        intento: `carga-pres-${i}-${randomUUID()}`,
        nombre: "Pres " + i,
        contacto: "988800" + String(i).padStart(3, "0"),
      });
      return { ok: true, ref: o.reference };
    } catch (e) {
      return { ok: false, code: e.code ?? "ERROR" };
    }
  });
  const { rows: [cntPromoPres] } = await base.pool.query(
    "SELECT count(*)::int AS n, coalesce(sum(promo_platform_cents),0)::int AS gasto FROM orders WHERE promo_id=$1",
    [promoPres.id],
  );
  const aplicadosPres = cntPromoPres.n;
  const agotadosPres = presCarga.resultados.filter(r => !r.ok && r.code === "PRESUPUESTO_AGOTADO").length;
  assert.equal(aplicadosPres, 10, `Solo 10 canjes deben entrar al presupuesto (fueron ${aplicadosPres})`);
  assert.equal(cntPromoPres.gasto, 10 * descPorPedido, "El gasto total de plataforma debe ser exactamente 10 canjes");
  await base.pool.query("UPDATE marketing_promotions SET active=false WHERE id=$1", [promoPres.id]);
  await actualizarPresupuestoAdmin(base.pool, { topeCentimos: presInicial.gastadoCentimos + 500000 });

  // 9) 034 · Referidos concurrentes: 10 intentos paralelos del mismo invitado => un solo premio/referido.
  const telInvCarga = "988999111";
  const codCargaRef = await obtenerOCrearCodigoReferido(base.pool, "988999000");
  const qtyRefCarga = Math.max(1, Math.ceil(2000 / prodPres.price_cents));
  const carritosRef = [];
  for (let i = 0; i < 10; i += 1) {
    const c = await openCart(base.pool, { branchId: "A1", entryToken: bCarga.tok });
    const r = await reviewCart(base.pool, {
      cartToken: c.cartToken,
      items: [{ productId: prodPres.id, quantity: qtyRefCarga }],
      medioPago: "efectivo",
      codigoReferido: codCargaRef,
    }, telInvCarga);
    carritosRef.push({ cartToken: c.cartToken, revision: r.revision });
  }
  const refCarga = await medirLotes(10, 10, async i => {
    try {
      const o = await confirmOrder(base.pool, {
        cartToken: carritosRef[i].cartToken,
        revision: carritosRef[i].revision,
        intento: `carga-ref-${i}-${randomUUID()}`,
        nombre: "RefCarga " + i,
        contacto: telInvCarga,
        codigoReferido: codCargaRef,
      }, telInvCarga);
      return { ok: true, ref: o.reference };
    } catch (e) {
      return { ok: false, code: e.code ?? "ERROR" };
    }
  });
  const { rows: [refCnt] } = await base.pool.query("SELECT count(*)::int AS n FROM marketing_referrals WHERE invitee_phone=$1", [telInvCarga]);
  assert.equal(refCnt.n, 1, "10 referidos concurrentes del mismo invitado deben producir exactamente 1 referido");
  const { rows: [ordRefCarga] } = await base.pool.query("SELECT order_id FROM marketing_referrals WHERE invitee_phone=$1", [telInvCarga]);
  const cPrem = await base.pool.connect();
  try {
    await cPrem.query("BEGIN");
    await premiarReferidoAlEntregar(cPrem, ordRefCarga.order_id);
    await premiarReferidoAlEntregar(cPrem, ordRefCarga.order_id);
    await cPrem.query("COMMIT");
  } finally {
    cPrem.release();
  }
  const { rows: [premCnt] } = await base.pool.query("SELECT count(*)::int AS n FROM wallet_movements WHERE buyer_phone='988999000' AND kind='abono_promo'");
  assert.equal(premCnt.n, 1, "Solo debe acreditarse 1 premio");

  // 8) 035 · 50 compradores simultáneos (portada, opciones/carta, carrito, pedido, seguimiento)
  const errores50 = [];
  const refs50 = new Set();
  const tiempos50 = [];
  const medirPaso = async fn => {
    const t0 = performance.now();
    const res = await fn();
    tiempos50.push(performance.now() - t0);
    if (res.status >= 500) errores50.push(`${res.url} -> ${res.status}`);
    return res;
  };
  const compradores50 = await medirLotes(50, 50, async i => {
    const h = xff(0, i);
    const rPortada = await medirPaso(() => fetch(`${urlBase}/api/v1/inicio?ciudad=huamanga`, { headers: h }));
    assert.equal(rPortada.status, 200);
    const rOpc = await medirPaso(() => fetch(`${urlBase}/api/v1/despacho/opciones?sede=A1`, { headers: h }));
    assert.equal(rOpc.status, 200);
    const rCar = await medirPaso(() => fetch(`${urlBase}/api/v1/carritos`, {
      method: "POST",
      headers: { "content-type": "application/json", ...h },
      body: JSON.stringify({ branchId: "A1", entryToken: tokenEntrada }),
    }));
    const dCar = await rCar.json();
    const rRev = await medirPaso(() => fetch(`${urlBase}/api/v1/carritos/revisar`, {
      method: "POST",
      headers: { "content-type": "application/json", ...h },
      body: JSON.stringify({
        cartToken: dCar.cartToken,
        items: [{ productId: "A-P01", quantity: 1 }],
        medioPago: "efectivo",
      }),
    }));
    const dRev = await rRev.json();
    const rPed = await medirPaso(() => fetch(`${urlBase}/api/v1/pedidos`, {
      method: "POST",
      headers: { "content-type": "application/json", ...h },
      body: JSON.stringify({
        cartToken: dCar.cartToken,
        revision: dRev.revision,
        intento: `carga50-${i}-${randomUUID()}`,
        nombre: `Comprador50 ${i}`,
        contacto: `9${String(70000000 + i).padStart(8, "0")}`,
      }),
    }));
    assert.equal(rPed.status, 200);
    const dPed = await rPed.json();
    refs50.add(dPed.reference);
    const rSeg = await medirPaso(() => fetch(`${urlBase}/api/v1/seguimiento/${encodeURIComponent(dPed.trackingToken)}`, { headers: h }));
    assert.equal(rSeg.status, 200);
    return { reference: dPed.reference };
  });
  const p95Pasos50 = percentil(tiempos50, 0.95);
  assert.equal(errores50.length, 0, `0 respuestas 5xx esperadas, obtuvo: ${errores50.join(", ")}`);
  assert.equal(refs50.size, 50, "50 compradores simultáneos deben generar 50 referencias únicas");
  const limiteP95Pasos = urlBaseExterno ? 1000 : 400;
  assert.ok(p95Pasos50 <= limiteP95Pasos, `p95 de los pasos debe ser <= ${limiteP95Pasos} ms, fue ${p95Pasos50} ms`);

  // 9) 035 · 2 instancias compartiendo PostgreSQL (rate_limits compartido + liberación concurrente)
  let estadosInst = [];
  if (urlBaseExterno) {
    const dev = `dos_instancias_carga_035_${Date.now()}`;
    for (let i = 0; i < 11; i += 1) {
      const r = await fetch(`${urlBase}/api/v1/cuenta/codigo`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-qf-device": dev, ...xff(250, 0) },
        body: JSON.stringify({ correo: "dos.instancias@ejemplo.com" }),
      });
      estadosInst.push({ inst: i < 6 ? "A" : "B", status: r.status });
    }
    assert.equal(estadosInst[10].status, 429, "El intento 11 en la segunda instancia debe recibir 429 por límite compartido en PostgreSQL");
  } else {
    const pA = await puertoLibre();
    const pB = await puertoLibre();
    const urlA = `http://127.0.0.1:${pA}`;
    const urlB = `http://127.0.0.1:${pB}`;
    const envInst = { ...process.env, DATABASE_URL: base.databaseUrl, NEXT_TELEMETRY_DISABLED: "1", QATU_RELOJ_PRUEBA: "2026-12-13T15:00:00-05:00" };
    delete envInst.QATU_SIN_LIMITE;
    delete envInst.AYP_SIN_LIMITE;
    const srvA = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(pA)], { env: envInst, stdio: ["ignore", "ignore", "pipe"] });
    const srvB = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(pB)], { env: envInst, stdio: ["ignore", "ignore", "pipe"] });
    try {
      for (const u of [urlA, urlB]) {
        for (let i = 0; i < 60; i += 1) {
          try { const r = await fetch(`${u}/api/v1/salud`); if (r.ok) break; } catch {}
          await new Promise(r => setTimeout(r, 200));
        }
      }
      for (let i = 0; i < 6; i += 1) {
        const r = await fetch(`${urlA}/api/v1/cuenta/codigo`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-qf-device": "dos_instancias_carga_035" },
          body: JSON.stringify({ correo: "dos.instancias@ejemplo.com" }),
        });
        estadosInst.push({ inst: "A", status: r.status });
      }
      for (let i = 0; i < 5; i += 1) {
        const r = await fetch(`${urlB}/api/v1/cuenta/codigo`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-qf-device": "dos_instancias_carga_035" },
          body: JSON.stringify({ correo: "dos.instancias@ejemplo.com" }),
        });
        estadosInst.push({ inst: "B", status: r.status });
      }
      assert.equal(estadosInst[10].status, 429, "El intento 11 en la segunda instancia debe recibir 429 por límite compartido en PostgreSQL");
    } finally {
      srvA.kill();
      srvB.kill();
    }
  }

  const resumen = {
    fechaUTC: new Date().toISOString(),
    asignacionConcurrente: { repartidores: 5, envios: ENVIOS, rondas, respuestas: cuenta, entregados: final.entregados, invariantes: "sin dobles ofertas, sin sobrecapacidad, un repartidor por envío" },
    arranqueEnFrio: { ...arranqueEnFrio, resultados: undefined },
    lecturaSimultanea: { ...lectura, resultados: undefined },
    rutasHuamanga: { ...rutasHuamanga, resultados: undefined },
    saldoConcurrente: { ...saldoCarga, resultados: undefined, descontadoTotal, saldoFinal: saldoFinalRow.saldo },
    franjasConcurrentes: { ...franjasCarga, resultados: undefined, aceptadosSlot, llenosSlot, liberadosSinDuplicados: libA.liberados.length + libB.liberados.length },
    presupuestoConcurrente: { ...presCarga, resultados: undefined, aplicados: aplicadosPres, agotados: agotadosPres },
    referidosConcurrentes: { ...refCarga, resultados: undefined, referidosRegistrados: refCnt.n, premiosAcreditados: premCnt.n },
    compradores50Simultaneos: { total: 50, referenciasUnicas: refs50.size, errores5xx: errores50.length, p95PorPasoMs: p95Pasos50, duracionTotalMs: compradores50.duracionMs },
    dosInstanciasCompartidas: { intentos: estadosInst.length, ultimoStatusInstanciaB: estadosInst[10].status },
    contencionCupos: { ...contencion, resultados: undefined, aprobados: okContencion.length, rechazadosSinCupo: sinCupo.length },
    idempotenciaParalela: { ...idempotencia, resultados: undefined, referenciasUnicas: 1 },
  };
  await mkdir(".ayp-local/evidencia-010", { recursive: true });
  const archivoSalida = urlBaseExterno ? ".ayp-local/evidencia-010/carga-caddy.json" : ".ayp-local/evidencia-010/carga-local.json";
  await writeFile(archivoSalida, JSON.stringify(resumen, null, 2));
  console.log(JSON.stringify(resumen, null, 2));
} finally {
  if (srv) srv.kill();
  await base.close();
}
