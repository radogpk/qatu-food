import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants, semillaHuamanga } from "../../scripts/db.mjs";
import { calcularRuta, buscarLugares, estimarEntregaMin } from "../../src/mapa/rutas.ts";
import { excedeLimite } from "../../src/lib/limite.ts";
import { tarifaConDistancia } from "../../src/despacho/distancia.ts";
import { cotizarEnvio } from "../../src/envios/envios.ts";
import { registrarPosicion, enVivoPublico } from "../../src/despacho/posicion.ts";
import { openCart, reviewCart, confirmOrder, trackOrder } from "../../src/compra-servidor/compras.ts";
import { altaRepartidor, cambiarTurnoRepartidor, ubicarRepartidor, reglasOperador } from "../../src/despacho/repartidores.ts";
import { ofrecer } from "../../src/despacho/asignacion.ts";
import { transaction } from "../../src/compra-servidor/validacion.ts";

function haversineM(a, b) {
  const rad = g => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

let db, pool;

before(async () => {
  db = await baseTemporal();
  pool = db.pool;
  const client = await pool.connect();
  try {
    for (const c of await demoMerchants()) {
      await importMerchants(client, [c], false);
      await importMerchants(client, [c], true);
    }
    const extra = await semillaHuamanga();
    await importMerchants(client, extra, false);
    await importMerchants(client, extra, true);
  } finally {
    client.release();
  }
});

after(async () => {
  await db?.close();
});

test("031 AC-01 · 5 pares reales de Huamanga: distancia por calle entre 1.0× y 2.0× la línea recta, usada en delivery y Envíos", async () => {
  const pares = [
    ["Plaza de Armas -> Terminal Terrestre", { lat: -13.1604, lng: -74.2257 }, { lat: -13.1494, lng: -74.2128 }],
    ["Plaza de Armas -> Aeropuerto", { lat: -13.1604, lng: -74.2257 }, { lat: -13.1548, lng: -74.2044 }],
    ["Plaza de Armas -> Carmen Alto", { lat: -13.1604, lng: -74.2257 }, { lat: -13.1760, lng: -74.2262 }],
    ["Magdalena -> San Juan Bautista", { lat: -13.1530, lng: -74.2265 }, { lat: -13.1712, lng: -74.2150 }],
    ["Belén -> Jesús Nazareno", { lat: -13.1636, lng: -74.2300 }, { lat: -13.1475, lng: -74.2195 }],
  ];
  for (const [nombre, a, b] of pares) {
    const ruta = calcularRuta(a, b);
    const recta = haversineM(a, b);
    const razon = ruta.distanciaM / recta;
    assert.equal(ruta.respaldo, false, `${nombre}: debe usar grafo OSM real`);
    assert.ok(ruta.distanciaM >= recta * 0.99, `${nombre}: ruta (${ruta.distanciaM} m) >= recta (${Math.round(recta)} m)`);
    assert.ok(razon >= 1.0 && razon <= 2.0, `${nombre}: razón ${razon.toFixed(2)} debe estar entre 1.0 y 2.0`);
    assert.ok(ruta.polilinea.length >= 3, `${nombre}: polilínea con al menos 3 puntos`);
  }

  // Verificar que tarifaConDistancia y cotizarEnvio usan la distancia de ruta por calles
  await pool.query("UPDATE delivery_pricing SET active=true, included_m=1000, per_km_cents=150, max_m=10000 WHERE carrier_id='aliado-demo'");
  const { rows: [sedeA1] } = await pool.query("SELECT lat::float8 AS lat, lng::float8 AS lng FROM branches WHERE id='A1'");
  const destino = { lat: -13.1712, lng: -74.2150 }; // San Juan Bautista
  const rutaA1 = calcularRuta(sedeA1, destino);
  const tarifa = await tarifaConDistancia(pool, "A1", { carrierId: "aliado-demo", zona: "Centro", franja: "Ensayo local", envioCentimos: 900, operadorCentimos: 800 }, destino);
  assert.equal(tarifa.distanciaM, rutaA1.distanciaM);

  await pool.query("UPDATE parcel_rates SET active=true WHERE id=1");
  const cotEnvio = await cotizarEnvio(pool, { origen: pares[0][1], destino: pares[0][2], tamano: "pequeno" });
  const rutaEnvio = calcularRuta(pares[0][1], pares[0][2]);
  assert.equal(cotEnvio.distanciaM, rutaEnvio.distanciaM);
  assert.equal(cotEnvio.duracionMin, rutaEnvio.duracionMin);
  assert.ok(Array.isArray(cotEnvio.polilinea) && cotEnvio.polilinea.length >= 3);
});

test("031 AC-02 · respeta sentidos únicos (oneway) en Jr. 9 de Diciembre", () => {
  // Jr. 9 de Diciembre (way 128228590, oneway=yes): sentido único de start (-13.159733, -74.226201) hacia end (-13.154807, -74.225099)
  const a = { lat: -13.159733, lng: -74.226201 };
  const b = { lat: -13.154807, lng: -74.225099 };
  const ida = calcularRuta(a, b);
  const vuelta = calcularRuta(b, a);
  assert.equal(ida.respaldo, false);
  assert.equal(vuelta.respaldo, false);
  // En sentido contrario debe rodear la manzana (distancia claramente mayor)
  assert.notEqual(ida.distanciaM, vuelta.distanciaM, "ida y vuelta en calle de un solo sentido no pueden ser iguales");
  assert.ok(vuelta.distanciaM > ida.distanciaM, `vuelta (${vuelta.distanciaM} m) debe rodear respecto a ida (${ida.distanciaM} m)`);
});

test("031 AC-03 · tiempo estimado en carrito, seguimiento y actualización al mover al repartidor", async () => {
  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const cart = await openCart(pool, { branchId: "A1", entryToken: b.tok });
  const rev = await reviewCart(pool, {
    cartToken: cart.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "yape",
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }), direccion: "Jr. Callao 150", punto: { lat: -13.1645, lng: -74.2210 } },
  });
  assert.ok(Number.isInteger(rev.etaMin) && rev.etaMin >= 5, `etaMin en carrito=${rev.etaMin}`);
  assert.ok(Array.isArray(rev.polilinea) && rev.polilinea.length >= 2);

  const pedido = await confirmOrder(pool, { cartToken: cart.cartToken, revision: rev.revision, intento: "intento-031-ac03", nombre: "Ana Prueba", contacto: "966111222" });
  const seg1 = await trackOrder(pool, pedido.trackingToken);
  assert.ok(Number.isInteger(seg1.etaMin) && seg1.etaMin >= 5, `etaMin en seguimiento=${seg1.etaMin}`);

  // Simular que el local marca listo y el repartidor retira y envía posiciones cada vez más cercanas
  await pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [pedido.reference]);
  await pool.query("UPDATE delivery_trips SET state='retirado', carrier_id='aliado-demo' WHERE order_id=(SELECT id FROM orders WHERE reference=$1)", [pedido.reference]);

  await registrarPosicion(pool, "aliado-demo", pedido.reference, { lat: -13.1610, lng: -74.2250, precisionM: 12 });
  const vivo1 = await enVivoPublico(pool, createHashToken(pedido.trackingToken));
  assert.ok(vivo1 && vivo1.etaMin >= 1 && vivo1.faltanM > 100);

  // Mover repartidor más cerca del destino (limpiando intervalo mínimo para la prueba)
  await pool.query("DELETE FROM delivery_positions");
  await registrarPosicion(pool, "aliado-demo", pedido.reference, { lat: -13.1642, lng: -74.2214, precisionM: 10 });
  const vivo2 = await enVivoPublico(pool, createHashToken(pedido.trackingToken));
  assert.ok(vivo2 && vivo2.faltanM < vivo1.faltanM, `faltanM bajó de ${vivo1.faltanM} a ${vivo2.faltanM}`);
  assert.ok(vivo2.etaMin <= vivo1.etaMin, `etaMin bajó/mantuvo de ${vivo1.etaMin} a ${vivo2.etaMin}`);
});

import { createHash } from "node:crypto";
function createHashToken(t) { return createHash("sha256").update(t).digest("hex"); }

test("031 AC-04 · asignación automática ordena por tiempo de llegada por ruta de calles", async () => {
  await pool.query("DELETE FROM delivery_offers");
  await pool.query("DELETE FROM delivery_riders");
  const rCerca = await altaRepartidor(pool, "aliado-demo", "admin", { usuario: "rep.cerca", nombre: "Rep Cerca", celular: "966000011", vehiculo: "moto", placa: "AYP-011", tipoDocumento: "DNI", documento: "70000011" });
  const rLejos = await altaRepartidor(pool, "aliado-demo", "admin", { usuario: "rep.lejos", nombre: "Rep Lejos", celular: "966000012", vehiculo: "moto", placa: "AYP-012", tipoDocumento: "DNI", documento: "70000012" });
  await pool.query("UPDATE delivery_riders SET docs_status='aprobado', training_completed=true, legal_version='v1.0-2026-12' WHERE id IN ($1,$2)", [rCerca.id, rLejos.id]);
  await pool.query("UPDATE delivery_riders SET must_change_password=false");
  await cambiarTurnoRepartidor(pool, { id: rCerca.id, carrierId: "aliado-demo" }, { disponible: true });
  await cambiarTurnoRepartidor(pool, { id: rLejos.id, carrierId: "aliado-demo" }, { disponible: true });

  // Sede A1 está en (-13.16, -74.225)
  await ubicarRepartidor(pool, rLejos.id, { lat: -13.1494, lng: -74.2128 }); // Terminal (~2.6 km)
  await ubicarRepartidor(pool, rCerca.id, { lat: -13.1604, lng: -74.2257 }); // Plaza de Armas (~100 m)

  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const cart = await openCart(pool, { branchId: "A1", entryToken: b.tok });
  const rev = await reviewCart(pool, {
    cartToken: cart.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "yape",
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }), direccion: "Jr. Arequipa 200", punto: { lat: -13.1620, lng: -74.2230 } },
  });
  const pedido = await confirmOrder(pool, { cartToken: cart.cartToken, revision: rev.revision, intento: "intento-031-ac04", nombre: "Luis", contacto: "966333444" });
  const { rows: [oferta] } = await pool.query(
    `SELECT f.rider_id FROM delivery_offers f JOIN orders o ON o.id=f.order_id WHERE o.reference=$1 AND f.state='pendiente'`,
    [pedido.reference],
  );
  assert.equal(oferta?.rider_id, rCerca.id, "debe ofrecer primero al repartidor con menor tiempo por ruta");
});

test("031 AC-05 · búsqueda local offline encuentra Plaza de Armas, Mercado Santa Clara y Universidad San Cristóbal", () => {
  for (const q of ["Plaza de Armas", "Mercado Santa Clara", "Universidad San Cristóbal"]) {
    const res = buscarLugares(q, 5);
    assert.ok(res.length >= 1, `buscar "${q}" debe devolver resultados sin internet`);
    assert.ok(Number.isFinite(res[0].lat) && Number.isFinite(res[0].lng));
  }
});

test("031 AC-09 · valores por defecto: tope de efectivo S/ 300 y horario sin efectivo 22:00-05:00 activos", async () => {
  await pool.query("INSERT INTO delivery_carriers(id,login,password_hash) VALUES('aliado-nuevo','nuevo.local','scrypt:00:00') ON CONFLICT (id) DO NOTHING");
  const reglas = await reglasOperador(pool, "aliado-nuevo");
  assert.equal(reglas.limiteEfectivoCentimos, 30000, "tope de efectivo por defecto debe ser S/ 300 (30000 céntimos)");
  assert.equal(reglas.sinEfectivoDesde, "22:00", "horario nocturno sin efectivo debe iniciar a las 22:00");
  assert.equal(reglas.sinEfectivoHasta, "05:00", "horario nocturno sin efectivo debe terminar a las 05:00");
  const est = estimarEntregaMin({ sede: { lat: -13.1604, lng: -74.2257 }, destino: { lat: -13.1528, lng: -74.2275 }, preparacionMin: 15 });
  assert.ok(est.min >= 15);
});

test("032 A1 · límites de peticiones por IP (excedeLimite) y reloj diurno de prueba", async () => {
  const prevSinLimite = process.env.QATU_SIN_LIMITE;
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  delete process.env.QATU_SIN_LIMITE;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  try {
    const reqSim = { headers: new Headers({ "x-forwarded-for": "10.0.0.77" }) };
    assert.equal(await excedeLimite(reqSim, "mapa-distancias-unit", 20, 60_000), false);
    for (let i = 1; i < 20; i++) assert.equal(await excedeLimite(reqSim, "mapa-distancias-unit", 20, 60_000), false);
    assert.equal(await excedeLimite(reqSim, "mapa-distancias-unit", 20, 60_000), true, "al superar 20/min debe devolver true");
    assert.equal(await excedeLimite({ headers: new Headers({ "x-forwarded-for": "10.0.0.78" }) }, "mapa-distancias-unit", 20, 60_000), false);
  } finally {
    if (prevSinLimite !== undefined) process.env.QATU_SIN_LIMITE = prevSinLimite;
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
  }
});
