import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { baseTemporal } from "../tests/integration/base-temporal.mjs";
import { demoMerchants, importMerchants, localConnection } from "./db.mjs";
import { confirmOrder, openCart, reviewCart, trackOrder } from "../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../src/despacho/cotizacion.ts";
import { actuarOperador } from "../src/despacho/operador.ts";
import { corte as corteDeCaja, registrar as registrarCaja } from "./corte-negocio.mjs";

// Resolver los módulos TypeScript de gestión del mismo modo que el ensayo de integración.
const resolucion = registerHooks({ resolve(specifier, context, siguiente) {
  if (specifier === "next/server") return siguiente("next/server.js", context);
  if (context.parentURL?.startsWith(new URL("../src/", import.meta.url).href)
      && specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return siguiente(specifier + ".ts", context);
  return siguiente(specifier, context);
} });
const { aplicarEstado, pedidos, resumen } = await import("../src/gestion/turno.ts");
const { crearProducto, productos } = await import("../src/gestion/carta.ts");
const { guardarFoto, leerFoto } = await import("../src/gestion/fotos.ts");
const { consultar, registrar: registrarLiquidacion } = await import("../src/liquidaciones/periodo.ts");
const { importes } = await import("../src/liquidaciones/modelo.ts");
resolucion.deregister();

const ejecutar = promisify(execFile);
const raiz = fileURLToPath(new URL("../", import.meta.url));
const carpetaPublica = join(raiz, "public");
const huella = bytes => createHash("sha256").update(bytes).digest("hex");

function datosPostgres(temporal) {
  const url = localConnection(temporal.databaseUrl);
  const nombre = url.pathname.slice(1);
  assert.match(nombre, /^ayp_prueba_[a-f0-9]{24}$/);
  const host = url.hostname === "[::1]" ? "::1" : "127.0.0.1";
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^PG|^DATABASE_URL$/i.test(k)));
  return {
    nombre,
    argumentos: ["--no-password", "--host", host, "--port", url.port || "5432", "--username", decodeURIComponent(url.username), "--dbname", nombre],
    env: { ...env, PGHOSTADDR: host, PGPASSWORD: decodeURIComponent(url.password) },
  };
}

async function personal(pool, login) {
  const { rows } = await pool.query(`SELECT s.login,s.role AS rol,b.id AS sede,b.name AS "nombreSede",
    m.id AS comercio,m.slug,m.name AS "nombreComercio" FROM staff s JOIN branches b ON b.id=s.branch_id
    JOIN merchants m ON m.id=b.merchant_id WHERE s.login=$1`, [login]);
  assert.equal(rows.length, 1);
  return rows[0];
}

async function sembrar(origen) {
  const cliente = await origen.pool.connect();
  try { await importMerchants(cliente, await demoMerchants(), true); }
  finally { cliente.release(); }
  const sucursal = (await origen.pool.query("SELECT market_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(origen.pool, { branchId: "A1", entryToken: sucursal.market_entry_token });
  const { revision } = await reviewCart(origen.pool, { cartToken, items: [{ productId: "A-P01", quantity: 1 }] });
  const pedido = await confirmOrder(origen.pool, { cartToken, revision, intento: randomUUID(), nombre: "Cliente del ensayo de respaldo", contacto: "contacto ficticio" });
  globalThis.aypPool = origen.pool;
  const encargado = await personal(origen.pool, "encargado.a");
  const foto = await guardarFoto(encargado, new File([await readFile(join(carpetaPublica, "imagenes", "papas.jpg"))], "ensayo.jpg"), "Papas de ensayo");
  const plato = await crearProducto(encargado, {
    intento: randomUUID(), nombre: "Papas del turno", precioCentimos: 850, disponible: true, imagen: foto.ruta,
    gruposOpciones: [{ id: "extras", nombre: "Salsas", min: 0, max: 1, opciones: [{ id: "aji", nombre: "Ají", deltaCentimos: 0, disponible: true }, { id: "queso", nombre: "Queso", deltaCentimos: 200, disponible: true }] }],
  });
  for (const estado of ["confirmado", "en preparación", "listo", "recogido"])
    await aplicarEstado(encargado, pedido.reference, { estado, cobroConfirmado: estado === "recogido" });
  // 032 A4 · Usa reloj diurno de ensayo sin alterar los valores por defecto del operador en la base.
  process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
  const { opciones } = await opcionesEntrega(origen.pool, "A1");
  const disponible = opciones.find(o => o.zona === "Centro" && o.franja === "Ensayo local" && o.disponibles > 0);
  assert.ok(disponible, "La sede ficticia necesita una franja disponible.");
  const otro = await openCart(origen.pool, { branchId: "A1", entryToken: sucursal.market_entry_token });
  const cotizado = await reviewCart(origen.pool, { cartToken: otro.cartToken, items: [{ productId: "A-P01", quantity: 1 }],
    entrega: { zona: disponible.zona, franja: disponible.franja, fecha: disponible.fecha, direccion: "Dirección ficticia de respaldo" } });
  const entrega = await confirmOrder(origen.pool, { cartToken: otro.cartToken, revision: cotizado.revision, intento: randomUUID(),
    nombre: "Entrega de respaldo", contacto: "contacto ficticio" });
  for (const estado of ["confirmado", "en preparación", "listo"])
    await aplicarEstado(encargado, entrega.reference, { estado });
  for (const estado of ["aceptado", "retirado", "entregado"])
    await actuarOperador(origen.pool, "aliado-demo", entrega.reference, { estado, intento: randomUUID() });
  const dia = (await origen.pool.query("SELECT to_char(entregado_en AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS dia FROM entregas_para_liquidar WHERE referencia=$1",
    [entrega.reference])).rows[0].dia;
  const dueno = await personal(origen.pool, "dueno.a");
  await registrarLiquidacion(origen.pool, dueno, { dia, accion: "rendir", referencia: entrega.reference, centimos: 4800 });
  await registrarLiquidacion(origen.pool, dueno, { dia, accion: "ajustar", referencia: entrega.reference, centimos: 100, motivo: "Se rindió un sol adicional en el ensayo de respaldo" });
  const { firma } = await consultar(origen.pool, dueno, dia);
  const { corte } = await registrarLiquidacion(origen.pool, dueno, { dia, accion: "cerrar", firma });
  const refCaja = "RESPALDO-" + randomUUID();
  await registrarCaja(origen.pool, { referencia: refCaja, fecha: dia, comercio: "A", concepto: "mensualidad",
    centimos: 7900, detalle: "Mensualidad ficticia del ensayo de restauración" });
  const { rows: [ordSop] } = await origen.pool.query("SELECT id FROM orders WHERE reference=$1", [entrega.reference]);
  const { rows: [casoRespaldo] } = await origen.pool.query(
    `INSERT INTO support_cases(reference, target_type, order_id, branch_id, buyer_name, buyer_phone, buyer_contact, reason, description,
       requested_amount_cents, approved_amount_cents, compensation_type, cost_bearer, status, auto_resolved)
     VALUES('SUP-RESPALDO-1', 'pedido', $1, 'A1', 'Entrega de respaldo', '966554433', '966554433', 'danado', 'Ensayo respaldo', 1200, 1200, 'saldo_qatu', 'comercio', 'resuelto', true)
     RETURNING id`,
    [ordSop.id],
  );
  await origen.pool.query(
    "INSERT INTO support_evidence(case_id, content, sha256) VALUES($1, $2, 'sha256-respaldo')",
    [casoRespaldo.id, Buffer.from("RIFFWEBP-TEST")],
  );
  await origen.pool.query(
    "INSERT INTO wallet_movements(buyer_phone, kind, amount_cents, order_id, case_id, note, created_by) VALUES('966554433', 'abono_soporte', 1200, $1, $2, 'Respaldo', 'ensayo')",
    [ordSop.id, casoRespaldo.id],
  );
  await origen.pool.query(
    "INSERT INTO order_chat_messages(target_type, order_id, channel, sender_role, body) VALUES('pedido', $1, 'comprador_local', 'comprador', 'Mensaje respaldo')",
    [ordSop.id],
  );
  await origen.pool.query(
    "INSERT INTO branch_special_dates(branch_id, special_date, closed, label) VALUES('A1', '2027-04-01', true, 'Feriado respaldo') ON CONFLICT DO NOTHING",
  );
  await origen.pool.query(
    "INSERT INTO branch_status_events(branch_id, kind, extra_minutes, reason, actor) VALUES('A1', 'ocupado_manual', 20, 'Ocupado respaldo', 'dueno.a')",
  );
  return { pedido, entrega, dia, corte, refCaja, plato, foto };
}

async function controles(base, muestra) {
  const { pedido, entrega, dia, corte, refCaja } = muestra;
  globalThis.aypPool = base.pool;
  const duenoA = await personal(base.pool, "dueno.a");
  const duenoB = await personal(base.pool, "dueno.b");
  const cocinaA = await personal(base.pool, "cocina.a");
  const foto = await leerFoto(muestra.foto.ruta.split('/').at(-1), null);
  assert.ok(foto, "La foto del nuevo plato debe poder abrirse sin sesión.");
  const plato = (await productos(duenoA)).find(p => p.id === muestra.plato.id);
  assert.equal(plato.imagen, muestra.foto.ruta);
  const fotoPublicada = { producto: plato.id, ruta: plato.imagen, sha256: huella(foto), bytes: foto.length };
  const visible = (await pedidos(duenoA, pedido.reference))[0];
  assert.equal(visible.estado, "recogido");
  assert.equal(visible.totalCentimos, 4000);
  assert.equal(visible.comisionCentimos, 160);
  await assert.rejects(() => pedidos(duenoB, pedido.reference), e => e.status === 404);
  await assert.rejects(() => productos(cocinaA), e => e.status === 403);
  const seguimiento = await trackOrder(base.pool, pedido.trackingToken);
  assert.equal(seguimiento.reference, pedido.reference);
  const seguimientoEntrega = await trackOrder(base.pool, entrega.trackingToken);
  assert.equal(seguimientoEntrega.status, "entregado");
  assert.equal(seguimientoEntrega.totalCents, 4900);
  const periodo = await consultar(base.pool, duenoA, dia);
  assert.equal(periodo.cortes.length, 1);
  assert.equal(periodo.pendientes.length, 0);
  const cerrado = periodo.cortes[0];
  assert.equal(cerrado.id, corte);
  assert.equal(cerrado.lineas[0].referencia, entrega.reference);
  assert.equal(cerrado.lineas[0].ajustadoPor, duenoA.login);
  assert.equal(cerrado.lineas[0].motivo, "Se rindió un sol adicional en el ensayo de respaldo");
  const distribucion = importes(cerrado.lineas);
  assert.deepEqual(distribucion, { esperado:4900, comercio:3840, operador:800, plataforma:260, promocion:0, rendido:4800, ajuste:100, saldo:0 });
  await assert.rejects(consultar(base.pool, cocinaA, dia), e => e.status === 403);
  assert.deepEqual((await consultar(base.pool, duenoB, dia)).cortes, []);
  const { rows: [movimiento] } = await base.pool.query("SELECT referencia,fecha,comercio,concepto,centimos,detalle,registrado_en FROM caja_plataforma WHERE referencia=$1", [refCaja]);
  assert.equal(movimiento.centimos,7900);
  assert.equal(movimiento.concepto,"mensualidad");
  const caja = await corteDeCaja(base.pool, dia, dia);
  assert.equal(caja.cajaPlataforma.ingresosRegistradosCentimos,7900);
  assert.equal(caja.actividad.entregas,1);
  const trazas = (await base.pool.query(`SELECT e.state,e.actor,e.created_at FROM delivery_events e
    JOIN orders o ON o.id=e.order_id WHERE o.reference=$1 ORDER BY e.id`, [entrega.reference])).rows;
  assert.deepEqual(trazas.map(t => t.state), ["solicitado","aceptado","retirado","entregado"]);
  const lista = async sql => (await base.pool.query(sql)).rows;
  return {
    comercios: await lista("SELECT id,name,slug,domain,design,plan,rate_bps,published,category,cover_image FROM merchants ORDER BY id"),
    sedes: await lista("SELECT id,merchant_id,name,address,payment_methods FROM branches ORDER BY id"),
    carta: await lista("SELECT id,branch_id,name,price_cents,available,image,archived,option_groups FROM products ORDER BY id"),
    fotosSubidas: await lista("SELECT id,comercio,huella,encode(sha256(contenido),'hex') AS huella_leida FROM imagenes_carta ORDER BY id"),
    fotoPublicada,
    permisos: await lista("SELECT id,login,role,branch_id FROM staff ORDER BY id"),
    migraciones: await lista("SELECT name FROM schema_migrations ORDER BY name"),
    seguimiento, pedido: visible, cierreA: await resumen(duenoA), cierreB: await resumen(duenoB),
    seguimientoEntrega, trazas, cerrado, distribucion, movimiento, caja,
    soporteCasos: await lista("SELECT reference, status, approved_amount_cents, cost_bearer FROM support_cases ORDER BY reference"),
    soporteEvidencia: await lista("SELECT sha256, octet_length(content)::int AS bytes FROM support_evidence ORDER BY sha256"),
    billeteraMovs: await lista("SELECT buyer_phone, kind, amount_cents FROM wallet_movements ORDER BY buyer_phone, kind"),
    chatMensajes: await lista("SELECT channel, sender_role, body FROM order_chat_messages ORDER BY created_at, id"),
    fechasEspeciales: await lista("SELECT branch_id, special_date::text, closed, label FROM branch_special_dates ORDER BY branch_id, special_date"),
    eventosEstadoSede: await lista("SELECT branch_id, kind, extra_minutes, reason FROM branch_status_events ORDER BY created_at, id"),
  };
}

async function copiarImagenes(catalogo, fuente, destino) {
  const imagenes = new Set([...catalogo.comercios.map(c => c.cover_image), ...catalogo.carta.map(p => p.image)].filter(Boolean));
  const hashes = {};
  for (const ruta of [...imagenes].sort()) {
    if (ruta.startsWith('/media/carta/')) {
      const fila = catalogo.fotosSubidas.find(f => '/media/carta/' + f.id === ruta);
      assert.ok(fila, 'La foto del plato debe estar incluida en la base.');
      assert.equal(fila.huella_leida, fila.huella);
      continue;
    }
    assert.match(ruta, /^\/imagenes\/(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png|webp|avif)$/i);
    const original = join(fuente, ruta.slice(1));
    const copia = join(destino, ruta.slice(1));
    await mkdir(dirname(copia), { recursive: true });
    await copyFile(original, copia);
    hashes[ruta] = huella(await readFile(copia));
    assert.equal(hashes[ruta], huella(await readFile(original)));
  }
  return hashes;
}

async function ensayo() {
  const carpeta = join(raiz, ".ayp-local", "respaldos-de-ensayo");
  await mkdir(carpeta, { recursive: true });
  const evidencia = await mkdtemp(join(carpeta, new Date().toISOString().replace(/[:.]/g, "-") + "-"));
  const archivo = join(evidencia, "ensayo.dump");
  const origen = await baseTemporal();
  let destino;
  try {
    destino = await baseTemporal();
    const a = datosPostgres(origen);
    const b = datosPostgres(destino);
    assert.notEqual(a.nombre, b.nombre);
    for (const [base, nombre] of [[origen, a.nombre], [destino, b.nombre]]) {
      const { rows } = await base.pool.query("SELECT current_database() AS nombre, (SELECT count(*)::integer FROM merchants) AS comercios");
      assert.equal(rows[0].nombre, nombre);
      assert.equal(rows[0].comercios, 0);
    }
    const muestra = await sembrar(origen);
    const antes = await controles(origen, muestra);
    const inicio = performance.now();
    await ejecutar("pg_dump", [...a.argumentos, "--format=custom", "--file", archivo], { env: a.env, windowsHide: true });
    const imagenes = await copiarImagenes(antes, carpetaPublica, join(evidencia, "copia"));
    const mapaCopia = join(evidencia, "copia-mapa");
    await cp(resolve("datos/mapa"), mapaCopia, { recursive: true });
    const copiaMs = Math.round(performance.now() - inicio);

    const arranque = performance.now();
    // El helper temporal ya creó las tablas vacías. Se reemplazan únicamente dentro de su base nueva.
    await ejecutar("pg_restore", [...b.argumentos, "--clean", "--if-exists", "--single-transaction", "--exit-on-error", "--no-owner", "--no-acl", archivo], { env: b.env, windowsHide: true });
    const postgresMs = Math.round(performance.now() - arranque);
    const despues = await controles(destino, muestra);
    assert.deepEqual(despues, antes);
    const recuperadas = await copiarImagenes(despues, join(evidencia, "copia"), join(evidencia, "restaurado"));
    assert.deepEqual(recuperadas, imagenes);
    const mapaRestaurado = join(evidencia, "restaurado-mapa");
    await cp(mapaCopia, mapaRestaurado, { recursive: true });
    const shaGrafo = huella(await readFile(join(mapaRestaurado, "grafo.json")));
    const shaIndice = huella(await readFile(join(mapaRestaurado, "indice.json")));
    assert.equal(shaGrafo, huella(await readFile(resolve("datos/mapa/grafo.json"))));
    assert.equal(shaIndice, huella(await readFile(resolve("datos/mapa/indice.json"))));
    const informe = {
      fechaUTC: new Date().toISOString(), referenciaFicticia: muestra.pedido.reference, estado: despues.pedido.estado,
      comercios: despues.comercios.length, sedes: despues.sedes.length, productos: despues.carta.length, cuentas: despues.permisos.length,
      totalCentimos: despues.pedido.totalCentimos, comisionCentimos: despues.pedido.comisionCentimos,
      eventosComprobados: despues.pedido.historial.length, imagenes: recuperadas, fotoPublicada: despues.fotoPublicada,
      reparto: {referencia:muestra.entrega.reference, dia:muestra.dia, corte:muestra.corte, eventos:despues.trazas.length,
        distribucionCentimos:despues.distribucion, motivo:despues.cerrado.lineas[0].motivo,
        sha256Corte:huella(JSON.stringify(despues.cerrado)), sha256Eventos:huella(JSON.stringify(despues.trazas))},
      caja: {referencia:muestra.refCaja, concepto:despues.movimiento.concepto, ingresoCentimos:despues.caja.cajaPlataforma.ingresosRegistradosCentimos,
        sha256Movimiento:huella(JSON.stringify(despues.movimiento))},
      mapa: { grafoSha256: shaGrafo, indiceSha256: shaIndice },
      aislamiento: "Dueño B recibe 404 por el pedido de A y su consulta de liquidaciones devuelve cero cortes. Cocina A recibe 403 al administrar la carta o consultar la liquidación.",
      dumpBytes: (await stat(archivo)).size, copiaMs, postgresMs, recuperarYVerificarMs: Math.round(performance.now() - arranque),
    };
    await writeFile(join(evidencia, "resultado.json"), JSON.stringify(informe, null, 2) + "\n");
    console.log(JSON.stringify({ ...informe, evidencia }, null, 2));
  } finally {
    delete globalThis.aypPool;
    try { if (destino) await destino.close(); }
    finally { await origen.close(); }
  }
}

await ensayo();
