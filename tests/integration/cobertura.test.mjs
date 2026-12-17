process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { aplicarCobertura } from "../../scripts/cobertura.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador, autenticarOperador, sesionOperador, viajesOperador } from "../../src/despacho/operador.ts";
import { baseTemporal } from "./base-temporal.mjs";

const resolver = registerHooks({ resolve(s, c, next) {
  return next(s.startsWith(".") && !/\.[a-z]+$/i.test(s) ? s + ".ts" : s, c);
} });
const { aplicarEstado } = await import("../../src/gestion/turno.ts");
const { getPool } = await import("../../src/lib/db.ts");
resolver.deregister();

test("002 · un segundo corredor puede abrir, cambiar tarifa y pausar cupos conservando viajes aceptados", async () => {
  const base = await baseTemporal();
  const pool = base.pool;
  const ficha = JSON.parse(await readFile(new URL("../../db/seed/cobertura-ejemplo.json", import.meta.url), "utf8"));
  const regla = ficha.franjas[0];
  Object.assign(regla, { inicio: "00:00", corte: "24:00" });
  const nombreVariable = "AYP_CLAVE_ENSAYO_COBERTURA_" + randomUUID().replaceAll("-", "").toUpperCase();
  ficha.operador.passwordEnv = nombreVariable;
  process.env.DATABASE_URL = base.databaseUrl;
  const c = await pool.connect();
  try {
    const [demo] = await demoMerchants();
    const tercero = { ...demo, id:"C", name:"Cafetería de ensayo", slug:"cafe-sur", domain:"cafe-sur.test",
      branch:{id:"C1", name:"Sede Sur", address:"Pasaje ficticio 12"}, staff:[],
      products:[{id:"C-P1",name:"Desayuno",priceCents:2500,available:true}] };
    await importMerchants(c, [demo, tercero], true);
    assert.deepEqual(await opcionesEntrega(pool, "C1"), { opciones:[] });
    await assert.rejects(aplicarCobertura(c, "aplicar", ficha), /Falta la contraseña/);
    process.env[nombreVariable] = randomUUID();
    await aplicarCobertura(c, "aplicar", ficha);
    const token = await autenticarOperador(pool, ficha.operador.login, process.env[nombreVariable]);
    const op = (await sesionOperador(pool, token)).id;
    delete process.env[nombreVariable];
    await aplicarCobertura(c, "aplicar", ficha);
    const conteo = await pool.query("SELECT count(*)::int AS n FROM delivery_rules WHERE carrier_id=$1", [op]);
    assert.equal(conteo.rows[0].n, 1);
    const zonas = async (sede) => (await opcionesEntrega(pool, sede)).opciones;
    assert.ok((await zonas("A1")).every(f => f.zona === "Centro"));
    assert.ok((await zonas("C1")).every(f => f.zona === regla.zona));
    await assert.rejects(aplicarCobertura(c,"aplicar",{...ficha,sedes:[{comercio:"A",sede:"A1"}]}), /operador asignado/);
    await assert.rejects(aplicarCobertura(c,"aplicar",{...ficha,sedes:[{comercio:"A",sede:"C1"}]}), /Revisa la sede/);

    const opcion = (await zonas("C1"))[0];
    const entrega = { zona:opcion.zona, franja:opcion.franja, fecha:opcion.fecha, direccion:"Calle de prueba 30" };
    const credencial = (await pool.query("SELECT market_entry_token FROM branches WHERE id='C1'")).rows[0].market_entry_token;
    const abrir = async () => (await openCart(pool, {branchId:"C1",entryToken:credencial})).cartToken;
    const items = [{productId:"C-P1",quantity:1}];
    const revisar = cartToken => reviewCart(pool, {cartToken,items,entrega});
    const cartToken = await abrir();
    const revision = await revisar(cartToken);
    assert.equal(revision.totalCents, 3250);
    const compra = await confirmOrder(pool, {cartToken,revision:revision.revision,intento:randomUUID(),nombre:"Ensayo",contacto:"000000000"});
    const actuar = (estado) => actuarOperador(pool, op, compra.reference, {estado,intento:randomUUID()});
    await actuar("aceptado");
    assert.equal((await viajesOperador(pool, "aliado-demo")).viajes.length, 0);
    assert.equal((await viajesOperador(pool, op)).viajes.length, 1);
    await assert.rejects(actuarOperador(pool,"aliado-demo",compra.reference,{estado:"retirado",intento:randomUUID()}), {status:404});

    Object.assign(regla, { envioCentimos:950, operadorCentimos:825 });
    await aplicarCobertura(c, "aplicar", ficha);
    const nuevoCarrito = await abrir();
    const nueva = await revisar(nuevoCarrito);
    assert.equal(nueva.totalCents, 3450);
    await aplicarCobertura(c, "pausar", ficha);
    await aplicarCobertura(c, "pausar", ficha);
    assert.ok((await zonas("C1")).every(f => f.disponibles === 0));
    assert.ok((await zonas("A1")).some(f => f.disponibles > 0));
    await assert.rejects(revisar(nuevoCarrito), {code:"SIN_CUPO"});
    await assert.rejects(confirmOrder(pool,{cartToken:nuevoCarrito,revision:nueva.revision,intento:randomUUID(),nombre:"Cliente",contacto:"000000000"}),{code:"SIN_CUPO"});
    for (const estado of ["confirmado","en preparación","listo"]) await aplicarEstado({login:"turno sur",rol:"dueno",sede:"C1"}, compra.reference, {estado});
    await actuar("retirado"); await actuar("entregado");
    assert.equal((await trackOrder(pool, compra.trackingToken)).totalCents, 3250);
    const historico = (await pool.query("SELECT envio_centimos,operador_centimos FROM entregas_para_liquidar WHERE referencia=$1", [compra.reference])).rows[0];
    assert.deepEqual(historico, {envio_centimos:"750",operador_centimos:"650"});
  } finally {
    delete process.env[nombreVariable];
    c.release();
    if (globalThis.aypPool) await getPool().end();
    await base.close();
  }
});
