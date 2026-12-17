import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { comprobar, leerEntorno } from "../../scripts/comprobar-publicacion.mjs";
import {
  conPeticionActiva,
  contarPeticionesActivas,
  ejecutarSecuenciaApagado,
  estaApagando,
  marcarApagando,
  reiniciarEstadoApagadoParaPruebas,
} from "../../src/lib/apagado.ts";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { sembrarEnsayoPublico } from "../../scripts/sembrar-ensayo-publico.mjs";
import { cerrarEnsayoPublico } from "../../scripts/cerrar-ensayo-publico.mjs";

test("040 A1 · apagado ordenado marca apagando y espera peticiones activas antes de cerrar pool", async () => {
  reiniciarEstadoApagadoParaPruebas();
  try {
    assert.equal(estaApagando(), false);
    marcarApagando();
    assert.equal(estaApagando(), true);

    reiniciarEstadoApagadoParaPruebas();
    let peticionTermino = false;
    let poolCerrado = false;

    const peticion = conPeticionActiva(async () => {
      assert.equal(contarPeticionesActivas(), 1);
      await new Promise(r => setTimeout(r, 120));
      peticionTermino = true;
    }, "req-apagado-1");

    await new Promise(r => setTimeout(r, 20));
    await ejecutarSecuenciaApagado(
      async () => {
        assert.equal(peticionTermino, true, "el pool no debe cerrarse antes de terminar la petición activa");
        poolCerrado = true;
      },
      { drenajeMs: 30, maxCicloMs: 500, maxActivasMs: 2000 },
    );
    await peticion;
    assert.equal(poolCerrado, true);
    assert.equal(contarPeticionesActivas(), 0);
  } finally {
    reiniciarEstadoApagadoParaPruebas();
  }
});

test("040 A2 · 30 compras simultáneas en sede capacity_active=4 sin deadlock y 1 solo evento pausa_saturacion + fallo en evaluador no aborta pedido", async () => {
  const base = await baseTemporal();
  try {
    const client = await base.pool.connect();
    try {
      for (const m of await demoMerchants()) await importMerchants(client, [m], true);
    } finally {
      client.release();
    }

    const { rows: [info] } = await base.pool.query(
      `SELECT b.id AS branch_id, b.direct_entry_token AS tok, p.id AS prod_id
         FROM branches b JOIN products p ON p.branch_id=b.id
        WHERE b.id='A1' AND p.available LIMIT 1`,
    );
    assert.ok(info);

    await base.pool.query(
      "UPDATE branches SET capacity_active=4, orders_paused=false, pause_kind=NULL, pause_reason='', auto_busy_extra_minutes=0 WHERE id='A1'",
    );
    await base.pool.query("DELETE FROM branch_status_events WHERE branch_id='A1'");

    // 30 compras simultáneas: algunas confirman antes de la pausa (umbral 150% = 6) y el resto recibe 409 SEDE_PAUSADA, sin deadlock ni statement_timeout
    const compras = await Promise.all(
      Array.from({ length: 30 }, async (_, idx) => {
        try {
          const c = await openCart(base.pool, { branchId: info.branch_id, entryToken: info.tok });
          const r = await reviewCart(base.pool, {
            cartToken: c.cartToken,
            items: [{ productId: info.prod_id, quantity: 1 }],
            medioPago: "efectivo",
          });
          const ped = await confirmOrder(base.pool, {
            cartToken: c.cartToken,
            revision: r.revision,
            intento: `sat30-${idx}`,
            nombre: `Sat ${idx}`,
            contacto: "987600" + String(idx).padStart(3, "0"),
            aceptaTerminos: true,
          });
          return { ok: true, ref: ped.reference };
        } catch (err) {
          if (err && typeof err === "object" && "code" in err && err.code === "SEDE_PAUSADA") {
            return { ok: false, code: "SEDE_PAUSADA" };
          }
          throw err;
        }
      }),
    );
    assert.equal(compras.length, 30);
    const confirmadas = compras.filter(c => c.ok);
    assert.ok(confirmadas.length >= 6, `se esperaban >= 6 confirmadas antes de pausar, hubo ${confirmadas.length}`);
    assert.equal(new Set(confirmadas.map(c => c.ref)).size, confirmadas.length);

    const { rows: [b] } = await base.pool.query(
      "SELECT orders_paused, pause_kind FROM branches WHERE id='A1'",
    );
    assert.equal(b.orders_paused, true);
    assert.equal(b.pause_kind, "saturacion");

    const { rows: eventos } = await base.pool.query(
      "SELECT kind FROM branch_status_events WHERE branch_id='A1' AND kind='pausa_saturacion'",
    );
    assert.equal(eventos.length, 1, "solo debe haber un evento pausa_saturacion");

    // Forzar error en evaluación de saturación: el pedido igual se crea y se encola reintento
    await base.pool.query("UPDATE branches SET orders_paused=false, pause_kind=NULL, pause_reason='' WHERE id='A1'");
    const cErr = await openCart(base.pool, { branchId: info.branch_id, entryToken: info.tok });
    const rErr = await reviewCart(base.pool, {
      cartToken: cErr.cartToken,
      items: [{ productId: info.prod_id, quantity: 1 }],
      medioPago: "efectivo",
    });
    const pedOk = await confirmOrder(
      base.pool,
      {
        cartToken: cErr.cartToken,
        revision: rErr.revision,
        intento: "sat-err-1",
        nombre: "Sat Error",
        contacto: "987600999",
        aceptaTerminos: true,
      },
      undefined,
      {
        evaluarSaturacion: async () => {
          throw new Error("statement_timeout simulado");
        },
      },
    );
    assert.ok(pedOk.reference);
    const { rows: jobsSat } = await base.pool.query(
      "SELECT kind FROM jobs WHERE kind='evaluar_saturacion'",
    );
    assert.equal(jobsSat.length >= 1, true);
  } finally {
    await base.close();
  }
});

test("040 A3 & B1 · regla de pool, modos piloto mínimo y plantilla .env.produccion.plantilla con ENSAYO", async () => {
  const baseEnv = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://qatu_prod:ClaveSeguraProd123@postgres:5432/qatu_food?sslmode=require",
    QATU_URL_PUBLICA: "https://qatufood.pe",
    QATU_PROVEEDOR_COMPROBANTES: "manual",
    QATU_PROVEEDOR_PAGOS: "ninguno",
    QATU_PROVEEDOR_PUSH: "ninguno",
    QATU_INGRESO_COMPRADOR: "apagado",
    QATU_PASARELA_SECRETO: "secreto-pasarela-muy-largo-y-seguro-32chars",
    QATU_CLAVE_DOCUMENTOS: "clave-documentos-muy-larga-y-distinta-32chars",
    QATU_METRICAS_TOKEN: "token-metricas-16c",
    QATU_PROXIES_CONFIABLES: "1",
    QATU_INSTANCIAS: "2",
    QATU_DB_POOL_MAX: "20",
    QATU_PG_MAX_CONNECTIONS: "100",
    QATU_RUC: "20123456789",
    QATU_RAZON_SOCIAL: "Qatu Food SAC",
    QATU_DOMICILIO: "Jr. 28 de Julio 100, Huamanga",
    QATU_CORREO_ATENCION: "contacto@qatufood.pe",
  };
  assert.equal(comprobar(baseEnv).lista, true);

  // Pool que excede max_connections - 10
  const poolExceso = comprobar({ ...baseEnv, QATU_DB_POOL_MAX: "45" });
  assert.equal(poolExceso.lista, false);
  assert.ok(poolExceso.bloqueos.some(b => b.variable === "QATU_DB_POOL_MAX"));

  // Sigue bloqueando simulado
  const sim = comprobar({ ...baseEnv, QATU_PROVEEDOR_PAGOS: "simulado" });
  assert.equal(sim.lista, false);
  assert.ok(sim.bloqueos.some(b => b.variable === "QATU_PROVEEDOR_PAGOS"));

  // AC-08: .env.produccion.plantilla llenada con valores ficticios marcados ENSAYO
  const plantilla = leerEntorno(readFileSync(".env.produccion.plantilla", "utf8"));
  const conEnsayo = {
    ...plantilla,
    QATU_URL_PUBLICA: "https://localhost",
    POSTGRES_PASSWORD: "ClavePostgresEnsayo2026",
    DATABASE_URL: "postgres://qatu_prod:ClavePostgresEnsayo2026@postgres:5432/qatu_food?sslmode=require",
    QATU_PASARELA_SECRETO: "secreto-pasarela-ENSAYO-local-32-caracteres",
    QATU_CLAVE_DOCUMENTOS: "clave-documentos-ENSAYO-local-32-caracteres",
    QATU_METRICAS_TOKEN: "token-ENSAYO-metricas-16",
    QATU_RAZON_SOCIAL: "Qatu Food ENSAYO SAC",
    QATU_DOMICILIO: "Av. Mariscal Cáceres 100 ENSAYO",
    QATU_CORREO_ATENCION: "ensayo@ejemplo.pe",
  };
  const resEnsayo = comprobar(conEnsayo);
  assert.equal(resEnsayo.lista, false);
  const varsBloqueadas = new Set(resEnsayo.bloqueos.map(b => b.variable));
  assert.deepEqual(
    [...varsBloqueadas].sort(),
    ["QATU_CLAVE_DOCUMENTOS", "QATU_CORREO_ATENCION", "QATU_DOMICILIO", "QATU_METRICAS_TOKEN", "QATU_PASARELA_SECRETO", "QATU_RAZON_SOCIAL", "QATU_URL_PUBLICA"].sort(),
  );

  // C.2: comprobar() bloquea es_prueba cuando QATU_ENSAYO_PUBLICO está apagado y permite cuando está encendido
  const conPruebaApagado = comprobar(baseEnv, { comerciosPrueba: 1, repartidoresPrueba: 0 });
  assert.equal(conPruebaApagado.lista, false);
  assert.ok(conPruebaApagado.bloqueos.some(b => b.variable === "QATU_ENSAYO_PUBLICO"));
  const conPruebaActivo = comprobar({ ...baseEnv, QATU_ENSAYO_PUBLICO: "1" }, { comerciosPrueba: 8, repartidoresPrueba: 3 });
  assert.equal(conPruebaActivo.lista, true);
});

test("040 C.2 · sembrar-ensayo-publico y cerrar-ensayo-publico limpian pedidos y lista de espera", async () => {
  const base = await baseTemporal();
  const prevEnsayo = process.env.QATU_ENSAYO_PUBLICO;
  process.env.QATU_ENSAYO_PUBLICO = "1";
  try {
    const sembrado = await sembrarEnsayoPublico(base.pool);
    assert.equal(sembrado.comercios, 8);
    assert.equal(sembrado.repartidores, 3);

    const { rows: [m] } = await base.pool.query(
      `SELECT b.id AS branch_id, b.direct_entry_token AS tok, p.id AS prod_id
         FROM branches b JOIN merchants m ON m.id=b.merchant_id JOIN products p ON p.branch_id=b.id
        WHERE m.es_prueba=true LIMIT 1`,
    );
    const c = await openCart(base.pool, { branchId: m.branch_id, entryToken: m.tok });
    const r = await reviewCart(base.pool, { cartToken: c.cartToken, items: [{ productId: m.prod_id, quantity: 1 }], medioPago: "efectivo" });
    const ped = await confirmOrder(base.pool, {
      cartToken: c.cartToken, revision: r.revision, intento: "c2-ensayo-1", nombre: "Invitado Prueba", contacto: "988777666", aceptaTerminos: true,
    });
    assert.ok(ped.reference);

    await base.pool.query("INSERT INTO pilot_waitlist(contact, address, note) VALUES('988000111', 'Jr. Prueba 123', 'demo')");
    const { rows: [antes] } = await base.pool.query("SELECT count(*)::int AS n FROM orders WHERE es_prueba=true");
    assert.equal(antes.n, 1);

    const cierre = await cerrarEnsayoPublico(base.pool);
    assert.equal(cierre.pedidosBorrados, 1);
    assert.ok(cierre.esperaBorrada >= 1);

    const { rows: [despO] } = await base.pool.query("SELECT count(*)::int AS n FROM orders WHERE es_prueba=true");
    const { rows: [despW] } = await base.pool.query("SELECT count(*)::int AS n FROM pilot_waitlist");
    assert.equal(despO.n, 0);
    assert.equal(despW.n, 0);
  } finally {
    if (prevEnsayo === undefined) delete process.env.QATU_ENSAYO_PUBLICO; else process.env.QATU_ENSAYO_PUBLICO = prevEnsayo;
    await base.close();
  }
});

test("040 D1 · comprobar-publicacion CLI consulta la base real y bloquea es_prueba o base inaccesible", async () => {
  const base = await baseTemporal();
  const dir = mkdtempSync(join(tmpdir(), "qatu-d1-"));
  const envPath = join(dir, "prod.env");
  try {
    await sembrarEnsayoPublico(base.pool);
    writeFileSync(
      envPath,
      [
        "NODE_ENV=production",
        `DATABASE_URL=${base.url}&sslmode=require`,
        "QATU_PASARELA_MODO=desactivado",
        "QATU_PROVEEDOR_COMPROBANTES=manual",
        "QATU_PROVEEDOR_PAGOS=ninguno",
        "QATU_PROVEEDOR_PUSH=ninguno",
        "QATU_DOMINIO=qatufood.pe",
        "QATU_URL_PUBLICA=https://qatufood.pe",
        "QATU_RAZON_SOCIAL=Qatu Food Ayacucho SAC",
        "QATU_RUC=20601234567",
        "QATU_DOMICILIO=Jr. 28 de Julio 100, Huamanga",
        "QATU_CORREO_ATENCION=hola@qatufood.pe",
        "QATU_PASARELA_SECRETO=secreto-prod-largo-1234567890123456",
        "QATU_CLAVE_DOCUMENTOS=clave-docs-prod-larga-1234567890123456",
        "QATU_PROXIES_CONFIABLES=1",
        "QATU_METRICAS_TOKEN=token-metricas-prod-1234567890",
        "QATU_ENSAYO_PUBLICO=0",
      ].join("\n"),
      "utf8",
    );

    let falloPrueba = null;
    try {
      execFileSync(process.execPath, ["scripts/comprobar-publicacion.mjs", "--env", envPath, "--base", base.url, "--json"], {
        encoding: "utf8",
      });
    } catch (e) {
      falloPrueba = JSON.parse(String(e.stdout));
    }
    assert.ok(falloPrueba, "CLI debe fallar con exit 1 cuando hay es_prueba=true");
    assert.equal(falloPrueba.lista, false);
    assert.ok(falloPrueba.bloqueos.some(b => b.variable === "QATU_ENSAYO_PUBLICO"));

    let falloInaccesible = null;
    try {
      execFileSync(
        process.execPath,
        ["scripts/comprobar-publicacion.mjs", "--env", envPath, "--base", "postgres://qatu:bad@127.0.0.1:59999/no_existe", "--json"],
        { encoding: "utf8" },
      );
    } catch (e) {
      falloInaccesible = JSON.parse(String(e.stdout));
    }
    assert.ok(falloInaccesible, "CLI debe bloquear si no puede consultar la base");
    assert.equal(falloInaccesible.lista, false);
    assert.ok(
      falloInaccesible.bloqueos.some(b => b.variable === "QATU_ENSAYO_PUBLICO" && b.motivo.includes("no se pudo verificar datos de prueba")),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await base.close();
  }
});

test("040 D2 · cerrar-ensayo-publico respalda antes y deja 0 coincidencias de datos personales en toda la BD", async () => {
  const base = await baseTemporal();
  const prevEnsayo = process.env.QATU_ENSAYO_PUBLICO;
  process.env.QATU_ENSAYO_PUBLICO = "1";
  const celEnsayo = "988777666";
  const nombreEnsayo = "Invitado Prueba D2";
  try {
    await sembrarEnsayoPublico(base.pool);
    const { rows: [m] } = await base.pool.query(
      `SELECT b.id AS branch_id, b.direct_entry_token AS tok, p.id AS prod_id
         FROM branches b JOIN merchants m ON m.id=b.merchant_id JOIN products p ON p.branch_id=b.id
        WHERE m.es_prueba=true LIMIT 1`,
    );
    const c = await openCart(base.pool, { branchId: m.branch_id, entryToken: m.tok });
    const r = await reviewCart(base.pool, { cartToken: c.cartToken, items: [{ productId: m.prod_id, quantity: 1 }], medioPago: "efectivo" });
    const ped = await confirmOrder(base.pool, {
      cartToken: c.cartToken, revision: r.revision, intento: "d2-ensayo-1", nombre: nombreEnsayo, contacto: celEnsayo, aceptaTerminos: true,
    });
    const { rows: [ord] } = await base.pool.query("SELECT id FROM orders WHERE reference=$1", [ped.reference]);

    // Sembrar datos personales ligados en cuentas, sesiones, saldos, referidos, sellos, soporte, avisos y rate_limits
    const buyerId = randomUUID();
    await base.pool.query(
      "INSERT INTO buyers(id, phone, name) VALUES($1, $2, $3)",
      [buyerId, celEnsayo, nombreEnsayo],
    );
    await base.pool.query("INSERT INTO buyer_sessions(token_hash, buyer_id, expires_at) VALUES('tok-d2', $1, now() + interval '1 day')", [buyerId]);
    await base.pool.query("INSERT INTO buyer_addresses(id, buyer_id, label, address) VALUES($1, $2, 'Casa', 'Jr. Prueba 999')", [randomUUID(), buyerId]);
    await base.pool.query("INSERT INTO buyer_codes(phone, code_hash, expires_at) VALUES($1, 'hash-d2', now() + interval '10 min')", [celEnsayo]);
    await base.pool.query("INSERT INTO legal_acceptances(id, actor_type, actor_ref, doc_slug, version) VALUES($1, 'comprador', $2, 'terminos', '1.0')", [randomUUID(), celEnsayo]);
    await base.pool.query("INSERT INTO wallet_movements(id, buyer_phone, kind, amount_cents, order_id, created_by) VALUES($1, $2, 'abono_soporte', 500, $3, 'sistema')", [randomUUID(), celEnsayo, ord.id]);
    await base.pool.query("INSERT INTO marketing_referral_codes(buyer_phone, code) VALUES($1, 'REFD2')", [celEnsayo]);
    await base.pool.query("INSERT INTO marketing_stamp_cards(id, branch_id, buyer_phone, stamps) VALUES($1, $2, $3, 2)", [randomUUID(), m.branch_id, celEnsayo]);
    await base.pool.query(
      "INSERT INTO support_cases(id, reference, target_type, order_id, branch_id, buyer_name, buyer_contact, buyer_phone, reason, description) VALUES($1, 'SUP-D2', 'pedido', $2, $3, $4, $5, $5, 'otro', 'caso d2')",
      [randomUUID(), ord.id, m.branch_id, nombreEnsayo, celEnsayo],
    );
    await base.pool.query("INSERT INTO sms_simulado(destinatario, cuerpo) VALUES($1, 'Tu codigo D2')", [celEnsayo]);
    await base.pool.query("INSERT INTO correo_simulado(destinatario, asunto, cuerpo, referencia) VALUES($1, 'Asunto D2', 'Cuerpo', $2)", [celEnsayo, ped.reference]);
    await base.pool.query("INSERT INTO pilot_waitlist(contact, address, note) VALUES($1, 'Jr. Espera D2', $2)", [celEnsayo, nombreEnsayo]);
    await base.pool.query("INSERT INTO rate_limits(key, count, expires_at) VALUES('codigo-invitacion:fail:ip:10.0.0.1', 3, now() + interval '10 min')");

    const cierre = await cerrarEnsayoPublico(base.pool);
    assert.ok(cierre.respaldo?.bytes > 0, "Debe ejecutar respaldo previo antes de borrar");
    assert.equal(cierre.pedidosBorrados, 1);
    assert.ok(Array.isArray(cierre.tablas) && cierre.tablas.every(t => t.existe === true));

    // Buscar ambos valores en TODAS las tablas con columnas de texto/json
    const { rows: cols } = await base.pool.query(`
      SELECT table_name, column_name
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND data_type IN ('text', 'character varying', 'jsonb', 'json')
       ORDER BY table_name, ordinal_position
    `);
    const coincidencias = [];
    for (const cCol of cols) {
      const sql = `SELECT count(*)::int AS n FROM "${cCol.table_name}" WHERE "${cCol.column_name}"::text ILIKE $1 OR "${cCol.column_name}"::text ILIKE $2`;
      const { rows: [hit] } = await base.pool.query(sql, [`%${celEnsayo}%`, `%${nombreEnsayo}%`]);
      if (hit.n > 0) coincidencias.push(`${cCol.table_name}.${cCol.column_name}=${hit.n}`);
    }
    assert.deepEqual(coincidencias, [], `Quedaron datos personales del ensayo: ${coincidencias.join(", ")}`);
  } finally {
    if (prevEnsayo === undefined) delete process.env.QATU_ENSAYO_PUBLICO; else process.env.QATU_ENSAYO_PUBLICO = prevEnsayo;
    await base.close();
  }
});
