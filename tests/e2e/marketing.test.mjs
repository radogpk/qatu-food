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

test("034 · carrusel accesible, promo carrito, cuenta Invita y gana, local y admin marketing + axe + capturas", { timeout: 180_000 }, async () => {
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
    // 1. Admin Marketing: login, crear banner y promo cofinanciada + axe + captura 034-admin-marketing.png
    const ctxAdmin = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const pageAdmin = await ctxAdmin.newPage();
    vigilar(pageAdmin);
    await pageAdmin.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await pageAdmin.fill('input[name="login"]', "admin.ayp");
    await pageAdmin.fill('input[name="password"]', "AdminLocal-003!");
    await pageAdmin.click('button:has-text("Ingresar")');
    await pageAdmin.waitForSelector('button:has-text("Marketing")');
    await pageAdmin.click('button:has-text("Marketing")');
    await pageAdmin.waitForSelector('[data-testid="admin-marketing"]');

    // Crear banner en Admin si no hay
    await pageAdmin.fill('[data-testid="admin-marketing"] input[placeholder*="Almuerzos"]', "Almuerzos 034 en Huamanga");
    await pageAdmin.fill('[data-testid="admin-marketing"] input[placeholder*="Descripción"]', "Banner promocional de almuerzos en Huamanga");
    await pageAdmin.click('[data-testid="admin-marketing"] button:has-text("Agregar banner")');
    await pageAdmin.locator('[data-testid="admin-marketing"] li:has-text("Almuerzos 034 en Huamanga")').waitFor({ state: "visible" });

    await auditarAxe(pageAdmin, "admin marketing 412");
    await pageAdmin.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(pageAdmin, "admin marketing 360");
    await pageAdmin.setViewportSize({ width: 412, height: 915 });
    await pageAdmin.screenshot({ path: join(modosDir, "034-admin-marketing.png"), fullPage: true });
    await ctxAdmin.close();

    // 2. Local Marketing (/gestion): login, crear promo del local + captura 034-local-promociones.png
    const ctxLocal = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const pageLocal = await ctxLocal.newPage();
    vigilar(pageLocal);
    await pageLocal.goto(new URL("/gestion", base).toString(), { waitUntil: "networkidle" });
    await pageLocal.fill('input[name="login"]', "dueno.a");
    await pageLocal.fill('input[name="password"]', "SoloLocal-001!");
    await pageLocal.click('button:has-text("Ingresar")');
    await pageLocal.waitForSelector('button:has-text("Marketing")');
    await pageLocal.click('button:has-text("Marketing")');
    await pageLocal.waitForSelector('[data-testid="gestion-marketing"]');
    await pageLocal.fill('[data-testid="gestion-marketing"] input[placeholder*="2x1"]', "2x1 Clásico E2E");
    await pageLocal.click('[data-testid="gestion-marketing"] button:has-text("Crear promoción")');
    await pageLocal.waitForTimeout(400);
    await pageLocal.screenshot({ path: join(modosDir, "034-local-promociones.png"), fullPage: true });
    await ctxLocal.close();

    // 3. Portada con carrusel accesible + axe 412/360 + captura 034-portada-carrusel.png
    const ctx = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    vigilar(page);
    await page.goto(new URL("/", base).toString(), { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="portada-carrusel"]');
    // Probar botón de pausar carrusel accesible
    const btnPausar = page.locator('[data-testid="portada-carrusel"] button[aria-label*="carrusel"]');
    await btnPausar.click();
    assert.equal(await btnPausar.getAttribute("aria-pressed"), "true");

    await auditarAxe(page, "portada carrusel 412");
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "portada carrusel 360");
    await page.setViewportSize({ width: 412, height: 915 });
    await page.screenshot({ path: join(modosDir, "034-portada-carrusel.png") });

    // 4. Carrito con promo + axe 412/360 + captura 034-carrito-promo.png
    await page.goto(new URL("/vitrina/polleria", base).toString(), { waitUntil: "networkidle" });
    const addBtn = page.locator("button:has-text('Agregar')").first();
    await addBtn.click();
    await addBtn.click().catch(() => {});
    await page.locator('[data-testid="revisar-carrito"]').click();
    await page.waitForSelector('[data-testid="descuento-promo"]');

    await auditarAxe(page, "carrito promo 412");
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "carrito promo 360");
    await page.setViewportSize({ width: 412, height: 915 });
    await page.screenshot({ path: join(modosDir, "034-carrito-promo.png"), fullPage: true });

    // 5. /cuenta (Invita y gana, saldo promocional, novedades) + axe 412/360 + captura 034-cuenta-invita.png
    await page.goto(new URL("/cuenta", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input[inputMode="tel"]', "987654321");
    await page.click('button:has-text("Recibir código")');
    await page.waitForSelector('input[name="codigo"]');
    // Leer código de correo/sms simulado en DB vía admin o usar endpoint; más fácil: abrir admin sms
    const ctxSms = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const pSms = await ctxSms.newPage();
    await pSms.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await pSms.fill('input[name="login"]', "admin.ayp");
    await pSms.fill('input[name="password"]', "AdminLocal-003!");
    await pSms.click('button:has-text("Ingresar")');
    await pSms.waitForSelector('button:has-text("Resumen")');
    const smsRes = await pSms.evaluate(async () => {
      const r = await fetch("/api/v1/admin/sms", { cache: "no-store" });
      return r.json();
    });
    await ctxSms.close();
    const ultimoSms = (smsRes.mensajes ?? smsRes.sms ?? [])[0];
    const matchCod = String(ultimoSms?.cuerpo ?? ultimoSms?.texto ?? "").match(/\b(\d{6})\b/);
    assert.ok(matchCod, "Debe existir código OTP simulado en admin/sms");
    await page.fill('input[name="codigo"]', matchCod[1]);
    await page.click('button:has-text("Ingresar")');
    await page.waitForSelector('[data-testid="cuenta-invita"]');

    await auditarAxe(page, "cuenta invita 412");
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "cuenta invita 360");
    await page.setViewportSize({ width: 412, height: 915 });
    await page.screenshot({ path: join(modosDir, "034-cuenta-invita.png"), fullPage: true });
    await ctx.close();

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola/página: ${errores.join("; ")}`);
  } finally {
    await navegador.close();
  }
});
