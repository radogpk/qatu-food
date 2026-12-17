import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-019");
mkdirSync(evidencia, { recursive: true });

test("019 · el dueño ve el reporte del día con los platos más vendidos y descarga el CSV", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // Un pedido recogido hoy.
    const p = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await p.goto(new URL("/tienda/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await p.getByLabel("Contacto", { exact: true }).fill("966000888");
    await p.getByTestId("confirmar-pedido").click();
    const ref = (await p.getByTestId("referencia-pedido").innerText()).trim();
    const comercio = await navegador.newContext({ baseURL: base.href });
    assert.equal((await comercio.request.post("/api/v1/gestion/sesion", { data: { login: "dueno.a", password: "SoloLocal-001!" }, headers: { origin: base.origin } })).status(), 200);
    for (const [estado, extra] of [["confirmado"], ["en preparación"], ["listo"], ["recogido", { cobroConfirmado: true }]]) {
      const r = await comercio.request.post(`/api/v1/gestion/pedidos/${ref}/estado`, { data: { estado, ...extra }, headers: { origin: base.origin } });
      assert.equal(r.status(), 200, await r.text());
    }

    // El dueño abre «Reportes».
    const panel = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 1100, height: 900 }, locale: "es-PE", acceptDownloads: true })).newPage());
    await panel.goto(new URL("/gestion", base).href);
    await panel.getByLabel("Usuario", { exact: true }).fill("dueno.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Reportes" }).click();
    await panel.getByRole("heading", { name: "Reportes de ventas" }).waitFor();
    const pedidos = Number(await panel.getByTestId("reporte-pedidos").innerText());
    assert.ok(pedidos >= 1);
    await panel.getByRole("table", { name: "Platos más vendidos" }).getByRole("rowheader").first().waitFor();
    await panel.screenshot({ path: join(evidencia, "019-reportes.png"), fullPage: true });
    const [descarga] = await Promise.all([panel.waitForEvent("download"), panel.getByRole("link", { name: "Descargar CSV" }).click()]);
    const ruta = join(evidencia, "019-ventas.csv");
    await descarga.saveAs(ruta);
    const csv = readFileSync(ruta, "utf8");
    assert.ok(csv.startsWith("﻿fecha;hora;referencia;"));
    assert.ok(csv.includes(";" + ref + ";"));
    assert.ok(!csv.includes("966000888") && !csv.includes("Compra Ficticia"));
    assert.equal(csv.trim().split("\r\n").length - 1, pedidos);
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
