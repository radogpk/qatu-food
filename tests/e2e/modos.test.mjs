import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { abrirNavegador, abrirPerfilDeInstalacion } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") throw new Error("Ejecuta en el entorno de pruebas aislado.");
const motor = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const reglas = ["color-contrast", "button-name", "label", "link-name", "image-alt", "aria-required-attr", "aria-allowed-attr", "aria-valid-attr-value"];
async function axe(p) {
  await p.addScriptTag({ path: motor });
  return p.evaluate(async r => (await window.axe.run(document, { runOnly: { type: "rule", values: r } })).violations
    .map(v => ({ id: v.id, elementos: v.nodes.map(n => n.target).slice(0, 4) })), reglas);
}

test("028 · /demo entra a cada modo; repartidor, restaurante y administración en teléfono, accesibles", { timeout: 240_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const informe = [];
  const telefono = async (opc = {}) => {
    const p = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE", ...opc })).newPage();
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    return p;
  };
  const revisar = async (p, nombre) => informe.push({ pantalla: nombre, infracciones: await axe(p) });
  try {
    // /demo: recorrido guiado y entrada con un clic al repartidor (cuentas ficticias de la semilla).
    const r = await telefono();
    await r.goto(new URL("/demo", base).href);
    await r.getByRole("heading", { name: "Recorrido guiado de un pedido" }).waitFor();
    assert.equal(await r.getByRole("region", { name: "Recorrido guiado de un pedido" }).getByRole("listitem").count(), 7);
    await revisar(r, "/demo");
    await r.getByRole("button", { name: "Entrar como despacho del operador (Qatu Food Repartidor)" }).click();
    await r.waitForURL(/\/aliado$/);
    const disponible = r.getByRole("switch", { name: "Disponible para viajes" });
    await disponible.waitFor();
    if (await disponible.getAttribute("aria-checked") === "false") await disponible.click();
    await r.getByRole("region", { name: "Tu turno de hoy" }).getByText("Ganado hoy").waitFor();

    // El cliente pide delivery a la sede del aliado.
    const c = await telefono();
    await c.goto(new URL("/vitrina/polleria", base).href);
    await c.getByTestId("agregar-A-P02").click();
    await c.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const franjas = await (await c.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const ensayo = franjas.opciones.find(o => o.franja === "Ensayo local" && o.disponibles > 0);
    assert.ok(ensayo, "Hay franja de ensayo con cupo.");
    await c.getByLabel("Día de entrega").selectOption(ensayo.fecha);
    await c.getByLabel("Franja de entrega").selectOption("Ensayo local");
    await c.getByLabel("Dirección de entrega").fill("Jr. Ficticio 028");
    await c.getByTestId("revisar-carrito").click();
    await c.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await c.getByLabel("Contacto", { exact: true }).fill("966000028");
    await c.getByTestId("confirmar-pedido").click();
    const ref = (await c.getByTestId("referencia-pedido").innerText()).trim();

    // Viaje entrante con lo que gana y cuenta regresiva orientativa.
    await r.getByRole("button", { name: "Actualizar turno" }).click();
    const oferta = r.getByRole("article", { name: "Viaje entrante " + ref });
    await oferta.getByRole("timer").waitFor();
    assert.match(await oferta.getByRole("timer").getAttribute("aria-label"), /^Responde en \d+ segundos$/);
    await oferta.getByText(/Ganas S\/ \d/).waitFor();
    await revisar(r, "/aliado · viaje entrante");
    await oferta.getByRole("button", { name: "Aceptar viaje", exact: true }).click();
    const viaje = r.getByRole("article", { name: "Viaje " + ref });
    await viaje.getByRole("list", { name: "Avance del viaje" }).waitFor();
    assert.equal(await viaje.locator("[aria-current=step]").innerText().then(t => t.includes("Aceptado")), true);

    // Fuera de turno: la sede deja de ofrecer delivery; el viaje aceptado sigue.
    await disponible.click();
    await r.getByText("Saliste de turno", { exact: false }).waitFor();
    assert.equal((await (await c.request.get("/api/v1/despacho/opciones?sede=A1")).json()).opciones.length, 0);
    await viaje.waitFor();
    await disponible.click();
    await r.getByText("Estás disponible", { exact: false }).waitFor();

    // Restaurante: tablero por carriles, pausa rápida y aceptación.
    const g = await telefono();
    await g.goto(new URL("/gestion", base).href);
    await g.getByLabel("Usuario", { exact: true }).fill("encargado.a");
    await g.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await g.getByRole("button", { name: "Ingresar", exact: true }).click();
    await g.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    const nuevos = g.getByRole("region", { name: "Nuevos" });
    const tarjeta = nuevos.getByRole("article", { name: "Pedido " + ref });
    await tarjeta.waitFor();
    await tarjeta.getByText("Delivery", { exact: true }).waitFor();
    await g.locator("dl[aria-label='Turno de hoy']").getByText("Ventas de hoy").waitFor();
    await g.getByRole("button", { name: "Pausar pedidos" }).click();
    await g.getByRole("status").filter({ hasText: "Pedidos en pausa" }).waitFor();
    assert.equal((await (await g.request.get("/api/v1/gestion/atencion")).json()).pedidosPausados, true);
    await g.getByRole("button", { name: "Reanudar pedidos" }).click();
    await g.getByRole("status").filter({ hasText: "Recibiendo pedidos" }).waitFor();
    await revisar(g, "/gestion · tablero");
    await tarjeta.getByRole("button", { name: "Aceptar pedido", exact: true }).click();
    await g.getByRole("region", { name: "En cocina" }).getByRole("article", { name: "Pedido " + ref }).waitFor();
    await g.getByRole("button", { name: /^Listos/ }).click();
    assert.equal(await g.getByRole("article", { name: "Pedido " + ref }).count(), 0);

    // Administración: abre en el resumen del día con indicadores y la semana.
    const a = await telefono();
    await a.goto(new URL("/admin", base).href);
    await a.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await a.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await a.getByRole("button", { name: "Ingresar", exact: true }).click();
    await a.getByRole("heading", { name: "Resumen de hoy" }).waitFor();
    await a.getByRole("list", { name: "Ventas por día" }).waitFor();
    assert.equal(await a.getByRole("list", { name: "Ventas por día" }).getByRole("listitem").count(), 7);
    await a.getByText(/\d+ de \d+ en turno/).waitFor();
    await revisar(a, "/admin · resumen");
    await a.getByRole("button", { name: "Ver reparto" }).click();
    await a.getByRole("heading", { name: "Reparto por distancia" }).waitFor();

    if (process.env.QATU_EVIDENCIA_DIR) {
      await writeFile(join(process.env.QATU_EVIDENCIA_DIR, "accesibilidad-modos.json"), JSON.stringify(informe, null, 2));
      await r.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "028-repartidor.png") });
      await g.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "028-socios.png") });
    }
    assert.deepEqual(informe.filter(i => i.infracciones.length), [], "Consultar accesibilidad-modos.json.");
    assert.deepEqual(errores, []);
  } finally { await navegador.close(); }
});

test("028 · «Qatu Food Socios» y «Qatu Food Repartidor» se instalan con nombre, alcance e ícono propios", { timeout: 90_000 }, async () => {
  const contexto = await abrirPerfilDeInstalacion();
  try {
    for (const [ruta, nombre, corto] of [["/gestion", "Qatu Food Socios", "Socios"], ["/aliado", "Qatu Food Repartidor", "Repartidor"]]) {
      const p = await contexto.newPage();
      await p.goto(new URL(ruta, base).href);
      const enlace = await p.locator("link[rel=manifest]").getAttribute("href");
      const ficha = await (await contexto.request.get(new URL(enlace, base).href)).json();
      assert.equal(ficha.name, nombre); assert.equal(ficha.short_name, corto);
      assert.equal(ficha.start_url, ruta); assert.equal(ficha.scope, ruta); assert.equal(ficha.id, ruta);
      for (const icono of ficha.icons) {
        const png = await (await contexto.request.get(new URL(icono.src, base).href)).body();
        assert.equal(png.toString("ascii", 1, 4), "PNG");
        assert.equal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), icono.sizes);
      }
      const cdp = await contexto.newCDPSession(p);
      assert.deepEqual((await cdp.send("Page.getAppManifest")).errors, []);
      await p.close();
    }
    // La demostración no existe sin QATU_DEMO=1 (lo comprueba la integración); aquí, con demo, responde.
    const demo = await contexto.request.get(new URL("/demo", base).href);
    assert.equal(demo.status(), process.env.QATU_DEMO === "1" ? 200 : 404);
  } finally { await contexto.close(); }
});
