import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const motorAxe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const modosDir = resolve(".ayp-local/modos");
mkdirSync(modosDir, { recursive: true });

async function auditarAxe(page, nombre) {
  await page.addScriptTag({ path: motorAxe });
  const violaciones = await page.evaluate(async () => {
    const r = await window.axe.run(document);
    return r.violations.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(" ")).join(", ")})`);
  });
  assert.deepEqual(violaciones, [], `axe en ${nombre}: ${violaciones.join("; ")}`);
}

async function hacerPedidoEnVitrina(page, contacto = "988776655") {
  await page.goto(new URL("/vitrina/polleria", base).toString(), { waitUntil: "networkidle" });
  const btnAgregar = page.locator("button:has-text('Agregar')").first();
  await btnAgregar.waitFor({ state: "visible" });
  await btnAgregar.click();
  await page.locator("[data-testid='revisar-carrito']").click();
  await page.locator("[data-testid='confirmar-pedido']").waitFor({ state: "visible" });
  await page.fill("input[name='nombre']", "Rosa E2E");
  await page.fill("input[name='contacto']", contacto);
  await page.locator("[data-testid='confirmar-pedido']").click();
  await page.waitForURL(/\/seguimiento\//);
  const ref = (await page.locator("[data-testid='referencia-pedido']").textContent()).trim();
  const token = new URL(page.url()).pathname.split("/").pop();
  return { ref, token };
}

test("032 · soporte, cancelación previa, saldo Qatu, chat, admin y libro + axe + 0 externas + capturas", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const externas = [];
  const errores = [];

  const vigilar = page => {
    page.on("request", req => {
      const u = req.url();
      if (u.startsWith("data:") || u.startsWith("blob:")) return;
      const host = new URL(u).hostname;
      if (!["127.0.0.1", "localhost"].includes(host)) externas.push(`${page.url()} -> ${u}`);
    });
    page.on("console", m => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(`${page.url()}: ${m.text()}`);
    });
    page.on("pageerror", e => errores.push(`${page.url()}: ${e.message}`));
  };

  try {
    const ctxComprador = await navegador.newContext({ viewport: { width: 412, height: 915 } });
    const page = await ctxComprador.newPage();
    vigilar(page);

    // 1. Cancelación gratuita antes de aceptación
    await hacerPedidoEnVitrina(page, "988776655");
    await page.locator("[data-testid='cancelar-pedido']").waitFor({ state: "visible" });
    await page.locator("[data-testid='cancelar-pedido']").click();
    await page.waitForFunction(() => document.querySelector("[data-testid='estado-pedido']")?.textContent?.includes("Cancelado"));

    // 2. Segundo pedido: chat bloquea teléfono y acepta mensaje válido
    const { ref: ref2, token: token2 } = await hacerPedidoEnVitrina(page, "988776655");
    await page.locator("[data-testid='toggle-chat-comprador_local']").click();
    await page.fill("[data-testid='input-chat-comprador_local']", "Llámame al 966123456");
    await page.locator("[data-testid='enviar-chat-comprador_local']").click();
    await page.locator("[data-testid='chat-comprador_local'] [role='alert']").waitFor({ state: "visible" });

    await page.fill("[data-testid='input-chat-comprador_local']", "Sin ají por favor");
    await page.locator("[data-testid='enviar-chat-comprador_local']").click();
    await page.waitForFunction(() => document.querySelector("[data-testid='lista-chat-comprador_local']")?.textContent?.includes("Sin ají por favor"));

    // 3. Comercio entrega el pedido desde API gestion
    const ctxAdmin = await navegador.newContext({ viewport: { width: 412, height: 915 } });
    const pAdmin = await ctxAdmin.newPage();
    vigilar(pAdmin);
    await pAdmin.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await pAdmin.evaluate(async () => {
      await fetch("/api/v1/admin/sesion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: "admin.ayp", password: "AdminLocal-003!" }),
      });
      await fetch("/api/v1/gestion/sesion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: "encargado.a", password: "SoloLocal-001!" }),
      });
    });
    for (const est of ["confirmado", "en preparación", "listo", "recogido"]) {
      const ok = await pAdmin.evaluate(async ([r, e]) => {
        const res = await fetch(`/api/v1/gestion/pedidos/${encodeURIComponent(r)}/estado`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(e === "recogido" ? { estado: e, cobroConfirmado: true } : { estado: e }),
        });
        return res.ok;
      }, [ref2, est]);
      assert.equal(ok, true, `No pudo pasar pedido a ${est}`);
    }

    // 4. Comprador recarga seguimiento, reporta "falta_producto" con saldo_qatu (auto-resuelto)
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-testid='abrir-soporte']").waitFor({ state: "visible" });
    await page.locator("[data-testid='abrir-soporte']").click();
    await page.selectOption("[data-testid='soporte-motivo']", "falta_producto");
    const chkItem = page.locator("[data-testid='form-soporte'] input[type='checkbox']").first();
    if (await chkItem.count()) await chkItem.check();
    await page.selectOption("[data-testid='soporte-devolucion']", "saldo_qatu");
    await page.locator("[data-testid='enviar-soporte']").click();
    await page.locator("[data-testid='resultado-soporte']").waitFor({ state: "visible" });

    await auditarAxe(page, "seguimiento-soporte 412px");
    await page.screenshot({ path: join(modosDir, "032-seguimiento-soporte.png"), fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "seguimiento-soporte 360px");
    await page.setViewportSize({ width: 412, height: 915 });

    // 5. Ingresa a /cuenta con OTP simulado, verifica Saldo Qatu y captura
    await page.goto(new URL("/cuenta", base).toString(), { waitUntil: "networkidle" });
    await page.fill("input[inputmode='tel']", "988776655");
    await page.click("button:has-text('Recibir código')");
    await page.locator("input[name='codigo']").waitFor({ state: "visible" });
    const codigoOtp = await pAdmin.evaluate(async () => {
      const r = await fetch("/api/v1/admin/sms");
      const d = await r.json();
      const ultimo = (d.mensajes ?? d.correos ?? []).find(c => String(c.destinatario).includes("988776655"));
      const m = String(ultimo?.cuerpo ?? "").match(/\b(\d{6})\b/);
      return m ? m[1] : "";
    });
    assert.ok(codigoOtp.length === 6, "Debe existir OTP simulado para 988776655");
    await page.fill("input[name='codigo']", codigoOtp);
    await page.click("button:has-text('Ingresar')");
    await page.locator("[data-testid='saldo-qatu']").waitFor({ state: "visible" });
    const textoSaldo = await page.locator("[data-testid='saldo-monto']").textContent();
    assert.ok(!textoSaldo.includes("S/ 0.00"), `Saldo debe ser > 0, fue ${textoSaldo}`);
    await auditarAxe(page, "cuenta-saldo 412px");
    await page.screenshot({ path: join(modosDir, "032-cuenta-saldo.png"), fullPage: true });

    // 6. Usa Saldo Qatu en checkout
    await page.goto(new URL("/vitrina/polleria", base).toString(), { waitUntil: "networkidle" });
    await page.locator("button:has-text('Agregar')").first().click();
    await page.locator("[data-testid='usar-saldo']").waitFor({ state: "visible" });
    await page.locator("[data-testid='usar-saldo']").check();
    await page.locator("[data-testid='revisar-carrito']").click();
    await page.locator("[data-testid='descuento-saldo']").waitFor({ state: "visible" });

    // 7. Admin abre bandeja Soporte, audita axe y captura; escala un caso al Libro
    await pAdmin.reload({ waitUntil: "networkidle" });
    await pAdmin.click("nav button:has-text('Soporte')");
    await pAdmin.locator("[data-testid='admin-soporte']").waitFor({ state: "visible" });
    await auditarAxe(pAdmin, "admin-soporte 412px");
    await pAdmin.screenshot({ path: join(modosDir, "032-admin-soporte.png"), fullPage: true });

    const escaladoOk = await pAdmin.evaluate(async () => {
      const r = await fetch("/api/v1/admin/soporte");
      const d = await r.json();
      const caso = d.casos?.[0];
      if (!caso) return false;
      const esc = await fetch(`/api/v1/admin/soporte/${encodeURIComponent(caso.id)}/escalar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          documentoTipo: "DNI",
          documentoNumero: "70223344",
          domicilio: "Jr. Asamblea 220, Huamanga",
          email: "rosa.e2e@example.test",
        }),
      });
      return esc.ok;
    });
    assert.equal(escaladoOk, true, "Admin debe poder escalar caso al Libro");

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola/página: ${errores.join("; ")}`);

    await ctxComprador.close();
    await ctxAdmin.close();
  } finally {
    await navegador.close();
  }
});
