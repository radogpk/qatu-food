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

test("033 · tiempos, programados, modo ocupado, vitrina alta demanda, admin sedes + axe + 0 externas + capturas", { timeout: 180_000 }, async () => {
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
    const ctx = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const page = await ctx.newPage();
    vigilar(page);

    // 1. Carrito con "Programar" + axe 412/360 + captura 033-carrito-programar.png
    await page.goto(new URL("/vitrina/polleria", base).toString(), { waitUntil: "networkidle" });
    await page.locator("button:has-text('Agregar')").first().click();
    await page.locator("[data-testid='modo-tiempo-programar']").waitFor({ state: "visible" });
    await page.locator("[data-testid='modo-tiempo-programar']").check();
    await page.locator("[data-testid='select-franja-programada']").waitFor({ state: "visible" });
    await auditarAxe(page, "carrito-programar 412px");
    await page.screenshot({ path: join(modosDir, "033-carrito-programar.png"), fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "carrito-programar 360px");
    await page.setViewportSize({ width: 412, height: 915 });

    // Confirmar pedido programado + auditar seguimiento
    await page.locator("[data-testid='revisar-carrito']").click();
    await page.locator("[data-testid='confirmar-pedido']").waitFor({ state: "visible" });
    await page.fill("input[name='nombre']", "Elena Programada");
    await page.fill("input[name='contacto']", "988554433");
    await page.locator("[data-testid='confirmar-pedido']").click();
    await page.waitForURL(/\/seguimiento\//);
    await page.locator("[data-testid='programado-para']").waitFor({ state: "visible" });
    await auditarAxe(page, "seguimiento-programado 412px");

    // 2. Local entra a /gestion -> Tiempos, activa +20 min, ve programado + axe + capturas
    const ctxLoc = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const pLoc = await ctxLoc.newPage();
    vigilar(pLoc);
    await pLoc.goto(new URL("/gestion", base).toString(), { waitUntil: "networkidle" });
    await pLoc.fill("input[name='login']", "dueno.a");
    await pLoc.fill("input[name='password']", "SoloLocal-001!");
    await pLoc.click("button:has-text('Ingresar')");
    await pLoc.locator("nav button:has-text('Tiempos')").waitFor({ state: "visible" });
    await pLoc.click("nav button:has-text('Tiempos')");
    await pLoc.locator("[data-testid='gestion-tiempos']").waitFor({ state: "visible" });
    await pLoc.locator("[data-testid='ocupado-20']").click();
    await pLoc.waitForFunction(() => document.querySelector("[data-testid='gestion-tiempos']")?.textContent?.includes("+20 min"));
    await auditarAxe(pLoc, "gestion-tiempos 412px");
    await pLoc.screenshot({ path: join(modosDir, "033-local-ocupado.png"), fullPage: true });
    await pLoc.locator("[data-testid='lista-programados-gestion']").scrollIntoViewIfNeeded();
    await pLoc.screenshot({ path: join(modosDir, "033-local-programados.png"), fullPage: true });

    // 3. Vitrina muestra "Alta demanda" tras activar modo ocupado + captura
    await page.goto(new URL("/", base).toString(), { waitUntil: "networkidle" });
    await page.locator("[data-testid='alta-demanda-polleria']").first().waitFor({ state: "visible" });
    await page.screenshot({ path: join(modosDir, "033-vitrina-alta-demanda.png"), fullPage: true });

    // 4. Admin -> Tiempos + captura
    const ctxAdm = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const pAdm = await ctxAdm.newPage();
    vigilar(pAdm);
    await pAdm.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await pAdm.fill("input[name='login']", "admin.ayp");
    await pAdm.fill("input[name='password']", "AdminLocal-003!");
    await pAdm.click("button:has-text('Ingresar')");
    await pAdm.locator("nav button:has-text('Tiempos')").waitFor({ state: "visible" });
    await pAdm.click("nav button:has-text('Tiempos')");
    await pAdm.locator("[data-testid='admin-tiempos']").waitFor({ state: "visible" });
    await pAdm.screenshot({ path: join(modosDir, "033-admin-sedes.png"), fullPage: true });

    assert.deepEqual(externas, [], `Peticiones externas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores consola/página: ${errores.join("; ")}`);

    await ctx.close();
    await ctxLoc.close();
    await ctxAdm.close();
  } finally {
    await navegador.close();
  }
});
