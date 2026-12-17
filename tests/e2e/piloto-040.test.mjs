import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import net from "node:net";
import { resolve } from "node:path";
import { setTimeout as pausa } from "node:timers/promises";
import test from "node:test";
import { baseTemporal } from "../integration/base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { abrirNavegador } from "./navegador.mjs";

const motorAxe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

function generarTotpLocal(secretoBase32) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secretoBase32.replace(/[^A-Z2-7]/gi, "").toUpperCase()) {
    const idx = alfabeto.indexOf(ch);
    if (idx >= 0) bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const key = Buffer.from(bytes);
  const paso = Math.floor(Date.now() / 30_000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

async function auditarAxe(page, nombre) {
  await page.addScriptTag({ path: motorAxe });
  const violaciones = await page.evaluate(async () => {
    const r = await window.axe.run(document);
    return r.violations.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(" ")).join(", ")})`);
  });
  assert.deepEqual(violaciones, [], `axe en ${nombre}: ${violaciones.join("; ")}`);
}

async function puertoLibre() {
  const reserva = net.createServer();
  reserva.listen(0, "127.0.0.1");
  await once(reserva, "listening");
  const puerto = reserva.address().port;
  await new Promise(r => reserva.close(r));
  return puerto;
}

test("040 B1 · modos piloto mínimo (ninguno/manual/apagado) en vitrina, carrito, plan, admin y axe 360/412", { timeout: 120_000 }, async () => {
  const puerto = await puertoLibre();

  const datos = await baseTemporal();
  const baseUrl = `http://127.0.0.1:${puerto}`;
  let servidor;

  try {
    const cliente = await datos.pool.connect();
    let slugTienda = "polleria-a";
    try {
      for (const comercio of await demoMerchants()) await importMerchants(cliente, [comercio], true);
      const { rows: [m] } = await cliente.query("SELECT id, slug FROM merchants ORDER BY id LIMIT 1");
      slugTienda = m.slug;
      const stId = randomUUID();
      const payId = randomUUID();
      const invId = randomUUID();
      await cliente.query(
        "INSERT INTO statements(id, merchant_id, period, plan, fee_cents, accompaniment_cents, commission_cents, marketplace_orders, charges_cents, total_cents, issued_by) VALUES($1, $2, '2026-11', 'basico', 4900, 0, 0, 0, 0, 4900, 'admin')",
        [stId, m.id],
      );
      await cliente.query(
        "INSERT INTO statement_payments(id, statement_id, amount_cents, method, reference, paid_on, created_by) VALUES($1, $2, 2000, 'yape', 'OP-PILOTO', '2026-12-01', 'admin')",
        [payId, stId],
      );
      await cliente.query(
        "INSERT INTO invoices(id, kind, series, number, merchant_id, payment_id, amount_cents, customer_name, provider, state) VALUES($1, 'boleta', 'B001', 99, $2, $3, 2000, 'Pollería Prueba', 'manual', 'pendiente')",
        [invId, m.id, payId],
      );
    } finally {
      cliente.release();
    }

    const entorno = {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: datos.databaseUrl,
      QATU_RELOJ_PRUEBA: "2026-12-13T15:00:00-05:00",
      QATU_PROVEEDOR_PAGOS: "ninguno",
      QATU_PROVEEDOR_COMPROBANTES: "manual",
      QATU_PROVEEDOR_PUSH: "ninguno",
      QATU_INGRESO_COMPRADOR: "apagado",
      QATU_ENSAYO_PUBLICO: "1",
      QATU_CODIGO_INVITACION: "AYACUCHO26",
      QATU_CLAVE_DOCUMENTOS: process.env.QATU_CLAVE_DOCUMENTOS || "clave-documentos-pruebas-locales-32chars",
    };

    servidor = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(puerto)], {
      env: entorno,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let ok = false;
    for (let i = 0; i < 60 && servidor.exitCode === null; i++) {
      try { ok = (await fetch(`${baseUrl}/api/v1/salud`, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
      if (ok) break;
      await pausa(300);
    }
    assert.equal(ok, true, "servidor piloto mínimo debe iniciar");

    const browser = await abrirNavegador();
    const contexto = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const page = await contexto.newPage();
    const externas = [];
    const erroresConsola = [];
    page.on("request", req => {
      const u = req.url();
      if (!u.startsWith(baseUrl) && !u.startsWith("data:") && !u.startsWith("blob:")) externas.push(u);
    });
    page.on("console", msg => {
      if (msg.type() === "error" && !msg.text().startsWith("Failed to load resource:")) erroresConsola.push(msg.text());
    });
    page.on("pageerror", err => erroresConsola.push(err.message));

    try {
      // 1. Portada sin "Mi cuenta" / "Ingresar" y con franja de ensayo público
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await page.getByText("Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan").waitFor();
      assert.equal(await page.locator('a[href="/cuenta"]').count(), 0);
      await auditarAxe(page, "portada-piloto-412");
      await page.setViewportSize({ width: 360, height: 800 });
      await auditarAxe(page, "portada-piloto-360");
      await page.setViewportSize({ width: 412, height: 915 });

      // 2. /cuenta sin formulario de ingreso ni Invita y gana + API devuelve 403 INGRESO_APAGADO
      const rCod = await fetch(`${baseUrl}/api/v1/cuenta/codigo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ telefono: "966111222" }),
      });
      assert.equal(rCod.status, 403);
      assert.equal((await rCod.json()).code, "INGRESO_APAGADO");

      await page.goto(`${baseUrl}/cuenta`, { waitUntil: "networkidle" });
      await page.getByText(/ingreso con código.*desactivado/i).waitFor();
      assert.equal(await page.getByRole("button", { name: "Recibir código" }).count(), 0);
      assert.equal(await page.getByText("Invita y gana").count(), 0);

      // 3. Carrito sin referido ni saldo, y con código de invitación exigido en ensayo público
      await page.goto(`${baseUrl}/tienda/${encodeURIComponent(slugTienda)}`, { waitUntil: "networkidle" });
      await page.getByText("Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan").waitFor();
      await page.getByRole("button", { name: /Agregar/i }).first().click();
      assert.equal(await page.getByText("Código de referido (opcional)").count(), 0);
      assert.equal(await page.getByTestId("usar-saldo").count(), 0);
      await page.getByTestId("revisar-carrito").click();
      await page.getByLabel("Nombre").fill("Cliente Ensayo");
      await page.getByLabel("Contacto").fill("988123456");
      await page.getByLabel("Código de invitación").fill("INCORRECTO");
      await page.getByTestId("acepta-terminos").check();
      await page.getByTestId("confirmar-pedido").click();
      await page.getByText(/código de invitación válido/i).waitFor();
      await page.getByLabel("Código de invitación").fill("AYACUCHO26");
      await page.getByTestId("confirmar-pedido").click();
      await page.waitForURL(/\/seguimiento\//);
      await page.getByText("Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan").waitFor();

      // 4. Gestión Plan sin botón "Pagar ... en línea"
      await page.goto(`${baseUrl}/gestion`, { waitUntil: "networkidle" });
      await page.locator('input[name="login"]').fill("dueno.a");
      await page.locator('input[name="password"]').fill("SoloLocal-001!");
      await page.getByRole("button", { name: "Ingresar" }).click();
      await page.getByRole("button", { name: "Plan" }).click();
      await page.getByRole("heading", { name: "Plan y mensualidad" }).waitFor();
      assert.equal(await page.getByRole("button", { name: /Pagar .* en línea/i }).count(), 0);

      // 5. Admin Mensualidades con comprobante manual
      const ctxAdmin = await browser.newContext({ viewport: { width: 412, height: 915 } });
      const pageAdmin = await ctxAdmin.newPage();
      await pageAdmin.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
      await pageAdmin.locator('input[name="login"]').fill("admin.ayp");
      await pageAdmin.locator('input[name="password"]').fill("AdminLocal-003!");
      await pageAdmin.getByRole("button", { name: "Ingresar" }).click();
      await pageAdmin.getByRole("button", { name: "Mensualidades" }).click();
      await pageAdmin.getByLabel("N.º comprobante SUNAT").first().fill("E001-000456");
      await pageAdmin.getByRole("button", { name: "Guardar comprobante" }).first().click();
      await pageAdmin.getByText("E001-000456").waitFor();
      await auditarAxe(pageAdmin, "admin-mensualidades-manual-412");
      await pageAdmin.setViewportSize({ width: 360, height: 800 });
      await auditarAxe(pageAdmin, "admin-mensualidades-manual-360");
      await ctxAdmin.close();

      assert.deepEqual(externas, [], `sin peticiones externas: ${externas.join(", ")}`);
      assert.deepEqual(erroresConsola, [], `sin errores consola: ${erroresConsola.join(", ")}`);
    } finally {
      await browser.close();
    }
  } finally {
    if (servidor && servidor.exitCode === null) {
      servidor.kill("SIGTERM");
      await Promise.race([once(servidor, "exit"), pausa(3000)]);
    }
    await datos.close();
  }
});

test("040 D3 · límite de código de invitación cuenta solo fallos (15 válidos pasan, 11 malos dan 429)", async () => {
  const datos = await baseTemporal();
  const puerto = await puertoLibre();
  const baseUrl = `http://127.0.0.1:${puerto}`;
  let servidor = null;

  try {
    await importMerchants(datos.pool, await demoMerchants());
    await datos.pool.query("UPDATE merchants SET published = true");
    const { rows: [m] } = await datos.pool.query(
      `SELECT b.id AS branch_id, b.direct_entry_token AS tok, p.id AS prod_id
         FROM branches b JOIN products p ON p.branch_id = b.id
        LIMIT 1`,
    );
    await datos.pool.query("UPDATE branches SET capacity_active = 50 WHERE id = $1", [m.branch_id]);

    const entorno = {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: datos.databaseUrl,
      QATU_RELOJ_PRUEBA: "2026-12-13T15:00:00-05:00",
      QATU_PROVEEDOR_PAGOS: "ninguno",
      QATU_PROVEEDOR_COMPROBANTES: "manual",
      QATU_PROVEEDOR_PUSH: "ninguno",
      QATU_INGRESO_COMPRADOR: "apagado",
      QATU_ENSAYO_PUBLICO: "1",
      QATU_CODIGO_INVITACION: "AYACUCHO26",
      QATU_PROXIES_CONFIABLES: "1",
      SIN_LIMITE: "0",
      QATU_CLAVE_DOCUMENTOS: process.env.QATU_CLAVE_DOCUMENTOS || "clave-documentos-pruebas-locales-32chars",
    };

    servidor = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(puerto)], {
      env: entorno,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let ok = false;
    for (let i = 0; i < 60 && servidor.exitCode === null; i++) {
      try { ok = (await fetch(`${baseUrl}/api/v1/salud`, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
      if (ok) break;
      await pausa(300);
    }
    assert.equal(ok, true, "servidor D3 debe iniciar");

    // 1. 15 pedidos válidos seguidos desde la misma IP y mismo dispositivo pasan sin 429
    let cookieDev = "";
    for (let i = 0; i < 15; i += 1) {
      const c = await openCart(datos.pool, { branchId: m.branch_id, entryToken: m.tok });
      const r = await reviewCart(datos.pool, { cartToken: c.cartToken, items: [{ productId: m.prod_id, quantity: 1 }], medioPago: "efectivo" });
      const res = await fetch(`${baseUrl}/api/v1/pedidos`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.55",
          ...(cookieDev ? { cookie: cookieDev } : {}),
        },
        body: JSON.stringify({
          cartToken: c.cartToken,
          revision: r.revision,
          intento: `d3-ok-${i}`,
          nombre: `Tester ${i}`,
          contacto: "988111222",
          aceptaTerminos: true,
          codigoInvitacion: "AYACUCHO26",
        }),
      });
      if (!cookieDev) {
        const setCookie = res.headers.get("set-cookie") ?? "";
        const match = /qf_dev=[^;]+/.exec(setCookie);
        if (match) cookieDev = match[0];
      }
      assert.equal(res.status, 200, `pedido válido ${i + 1}/15 debió ser 200 y dio ${res.status}`);
    }

    // 2. 10 códigos malos dan 403 y el 11.º da 429
    let cookieMalo = "";
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/pedidos`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.77",
          ...(cookieMalo ? { cookie: cookieMalo } : {}),
        },
        body: JSON.stringify({ codigoInvitacion: "INCORRECTO" }),
      });
      if (!cookieMalo) {
        const setCookie = res.headers.get("set-cookie") ?? "";
        const match = /qf_dev=[^;]+/.exec(setCookie);
        if (match) cookieMalo = match[0];
      }
      assert.equal(res.status, 403, `código malo ${i + 1}/10 debió ser 403 y dio ${res.status}`);
    }
    const res11 = await fetch(`${baseUrl}/api/v1/pedidos`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.77",
        ...(cookieMalo ? { cookie: cookieMalo } : {}),
      },
      body: JSON.stringify({ codigoInvitacion: "INCORRECTO" }),
    });
    assert.equal(res11.status, 429, `código malo 11/11 debió ser 429 y dio ${res11.status}`);
    const body11 = await res11.json();
    assert.equal(body11.code, "LIMITE_CODIGO_INVITACION");
  } finally {
    if (servidor && servidor.exitCode === null) {
      servidor.kill("SIGTERM");
      await Promise.race([once(servidor, "exit"), pausa(3000)]);
    }
    await datos.close();
  }
});
