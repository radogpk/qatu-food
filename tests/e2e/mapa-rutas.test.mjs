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

test("031 · mapa real OSM local en vitrina, Envíos y admin, búsqueda offline, 0 peticiones externas, axe y capturas", { timeout: 180_000 }, async () => {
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
    // 1. Vitrina / Carrito a 412x915 y 360x800
    const ctx = await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const p = await ctx.newPage();
    vigilar(p);

    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const ubicacion = p.getByRole("group", { name: "Ubicación de entrega" });
    await ubicacion.getByRole("region", { name: /Mapa de Huamanga/ }).waitFor();
    await ubicacion.getByText("© colaboradores de OpenStreetMap").waitFor();

    // Búsqueda local offline en el buscador del mapa
    await ubicacion.getByLabel("Buscar calle o referencia").fill("Plaza de Armas");
    await ubicacion.getByRole("option", { name: /Plaza de Armas/ }).first().click();
    await p.getByTestId("estimado-distancia").filter({ hasText: "Ruta por calles" }).waitFor();

    await p.screenshot({ path: join(modosDir, "031-vitrina-mapa.png"), fullPage: true });
    await auditarAxe(p, "vitrina-412");
    await p.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(p, "vitrina-360");

    // 2. Envíos a 412x915 y 360x800
    await p.setViewportSize({ width: 412, height: 915 });
    await p.goto(new URL("/envios", base).href);
    await p.getByRole("region", { name: /Mapa de Huamanga/ }).waitFor();
    await p.getByText("© colaboradores de OpenStreetMap").waitFor();

    await p.getByLabel("Buscar punto de recojo").fill("Mercado Santa Clara");
    await p.getByRole("option", { name: /Mercado Santa Clara/ }).first().click();
    await p.getByLabel("Buscar punto de entrega").fill("Universidad San Cristóbal");
    await p.getByRole("option", { name: /Universidad Nacional San Cristóbal/ }).first().click();
    await p.getByTestId("distancia-envio").filter({ hasText: "Ruta por calles" }).waitFor();
    await p.getByTestId("total-envio").waitFor();

    await p.screenshot({ path: join(modosDir, "031-envios-mapa.png"), fullPage: true });
    await auditarAxe(p, "envios-412");
    await p.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(p, "envios-360");

    // 3. Admin -> Reparto (editor de zonas sobre mapa real)
    const adm = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE" })).newPage();
    vigilar(adm);
    await adm.goto(new URL("/admin", base).href);
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña").fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar" }).click();
    await adm.getByRole("navigation", { name: "Administración" }).getByRole("button", { name: "Reparto" }).click();
    await adm.getByRole("region", { name: /Mapa para dibujar la zona/ }).first().waitFor();
    await adm.getByText("© colaboradores de OpenStreetMap").first().waitFor();
    await adm.getByRole("button", { name: "Deshacer vértice" }).first().waitFor();
    await adm.screenshot({ path: join(modosDir, "031-admin-zonas-mapa.png"), fullPage: true });
    await auditarAxe(adm, "admin-reparto-412");

    // 4. A3 · Seguimiento con "Llega en ~N min" y portal del repartidor con ruta (412x915)
    await p.setViewportSize({ width: 412, height: 915 });
    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const ub2 = p.getByRole("group", { name: "Ubicación de entrega" });
    await ub2.getByLabel("Buscar calle o referencia").fill("Plaza de Armas");
    await ub2.getByRole("option", { name: /Plaza de Armas/ }).first().click();
    await p.getByLabel("Dirección de entrega").fill("Jr. Lima 120");
    await p.getByRole("radio", { name: "Yape" }).check();
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre").fill("Cliente Mapa");
    await p.getByLabel("Contacto").fill("966000888");
    await p.getByRole("button", { name: "Confirmar pedido" }).click();
    await p.getByTestId("eta-pedido").filter({ hasText: /Llega en ~\d+ min/ }).waitFor();
    await p.screenshot({ path: join(modosDir, "031-seguimiento-eta.png"), fullPage: true });

    const al = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE" })).newPage();
    vigilar(al);
    await al.goto(new URL("/aliado", base).href);
    await al.getByLabel("Usuario", { exact: true }).fill("operador.local");
    await al.getByLabel("Contraseña").fill("AliadoLocal-002!");
    await al.getByRole("button", { name: "Ingresar" }).click();
    await al.getByRole("button", { name: "Aceptar" }).first().click();
    await al.getByTestId("ruta-repartidor").waitFor();
    await al.getByRole("link", { name: "Abrir en navegación del teléfono" }).waitFor();
    await al.screenshot({ path: join(modosDir, "031-repartidor-ruta.png"), fullPage: true });

    // A1 · Validar tope de 25 destinos y 429 LIMITE_EXCEDIDO en /api/v1/mapa/distancias
    const r26 = await fetch(new URL("/api/v1/mapa/distancias", base), {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.201" },
      body: JSON.stringify({ origen: { lat: -13.16, lng: -74.22 }, destinos: Array.from({ length: 26 }, (_, i) => ({ id: "D" + i, lat: -13.16, lng: -74.22 })) }),
    });
    assert.equal(r26.status, 400);
    let r429 = null;
    for (let i = 0; i < 22; i++) {
      r429 = await fetch(new URL("/api/v1/mapa/distancias", base), {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.202", "x-qf-device": "e2e_mapa_rutas_031" },
        body: JSON.stringify({ origen: { lat: -13.16, lng: -74.22 }, destinos: [] }),
      });
      if (r429.status === 429) break;
    }
    assert.equal(r429.status, 429);
    assert.equal((await r429.json()).code, "LIMITE_EXCEDIDO");

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola: ${errores.join("; ")}`);
  } finally {
    await navegador.close();
  }
});
