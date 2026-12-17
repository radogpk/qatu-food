import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";
import pg from "pg";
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

test("035 · salud, métricas, cabeceras, errores enmascarados, admin Sistema + cola + axe + capturas", { timeout: 120_000 }, async () => {
  // 1. Sonda /api/v1/salud y /api/v1/salud/lista
  const rSalud = await fetch(new URL("/api/v1/salud", base));
  assert.equal(rSalud.status, 200);
  assert.ok(rSalud.headers.get("x-request-id"), "Debe incluir X-Request-Id");
  const dSalud = await rSalud.json();
  assert.equal(dSalud.estado, "vivo");
  assert.equal(dSalud.ok, true);

  const rLista = await fetch(new URL("/api/v1/salud/lista", base));
  assert.equal(rLista.status, 200);
  const dLista = await rLista.json();
  assert.equal(dLista.estado, "lista");
  assert.equal(dLista.baseDatos, "ok");
  assert.equal(dLista.migracionesAlDia, true);
  assert.equal(dLista.colaSinAtasco, true);

  // 2. /api/v1/metricas requiere token
  const rMetSin = await fetch(new URL("/api/v1/metricas", base));
  assert.equal(rMetSin.status, 401);

  const token = process.env.QATU_METRICAS_TOKEN || "qatu-metricas-prueba-local";
  const rMetCon = await fetch(new URL("/api/v1/metricas", base), {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(rMetCon.status, 200);
  const txtMet = await rMetCon.text();
  assert.match(txtMet, /http_requests_total/);

  // 3. Cabeceras de seguridad en producción (next start)
  const rInicio = await fetch(new URL("/", base));
  assert.equal(rInicio.status, 200);
  const csp = rInicio.headers.get("content-security-policy") || "";
  assert.ok(csp.includes("default-src 'self'"), "CSP presente");
  assert.ok(!csp.includes("unsafe-eval"), "CSP sin unsafe-eval en producción");
  assert.equal(rInicio.headers.get("x-content-type-options"), "nosniff");
  assert.equal(rInicio.headers.get("x-frame-options"), "DENY");
  assert.ok(rInicio.headers.get("referrer-policy"));
  assert.ok(rInicio.headers.get("permissions-policy"));

  // 4. Reporte de error cliente con PII enmascarada
  const rErr = await fetch(new URL("/api/v1/errores", base), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      origen: "web",
      ruta: "/carta/prueba",
      mensaje: "Fallo de prueba para 987654321 y cliente@ejemplo.com",
      estadoHttp: 500,
    }),
  });
  assert.equal(rErr.status, 200);

  // Sembrar 1 trabajo fallido en BD para probar reintento en /admin -> Sistema
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(
      `INSERT INTO jobs(kind, payload, status, attempts, max_attempts, last_error)
       VALUES('aviso_prueba_035', '{"orderId":"ord-prueba"}'::jsonb, 'fallido', 5, 5, 'Timeout de prueba')`,
    );
  } finally {
    await pool.end();
  }

  // 5. Admin Sistema + cola + axe 412 y 360 + capturas 412x915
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
    await page.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input[name="login"]', "admin.ayp");
    await page.fill('input[name="password"]', "AdminLocal-003!");
    await page.click('button:has-text("Ingresar")');
    await page.waitForSelector('button:has-text("Sistema")');
    await page.click('button:has-text("Sistema")');
    await page.waitForSelector('text=Sistema y operación');
    await page.waitForSelector('text=aviso_prueba_035');

    // Verificar que la PII del error fue enmascarada
    const contenido = await page.content();
    assert.ok(!contenido.includes("987654321"), "Teléfono sin enmascarar en errores");
    assert.ok(!contenido.includes("cliente@ejemplo.com"), "Correo sin enmascarar en errores");

    await auditarAxe(page, "admin-sistema-412");
    await page.screenshot({ path: join(modosDir, "035-admin-sistema.png"), fullPage: true });

    // Captura enfocada en la sección de cola fallida
    const secCola = page.locator('section[aria-labelledby="sys-cola-titulo"]');
    await secCola.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(modosDir, "035-admin-cola.png"), fullPage: false });

    // Reintentar trabajo fallido desde la UI
    await page.click('button:has-text("Reintentar")');
    await page.waitForSelector('text=Sin trabajos fallidos.');

    // Revisar axe en 360px
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "admin-sistema-360");

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola: ${errores.join(", ")}`);
  } finally {
    await navegador.close();
  }
});
