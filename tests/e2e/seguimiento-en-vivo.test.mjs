import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-017");
mkdirSync(evidencia, { recursive: true });

test("017 · el aliado comparte su ubicación desde el portal y el comprador ve al repartidor en camino", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // Compra con delivery y punto marcado por coordenadas.
    const p = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const franjas = await (await p.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const ensayo = franjas.opciones.find(o => o.franja === "Ensayo local");
    await p.getByLabel("Día de entrega").selectOption(ensayo.fecha);
    await p.getByLabel("Franja de entrega").selectOption("Ensayo local");
    const ubicacion = p.getByRole("group", { name: "Ubicación de entrega" });
    await ubicacion.getByLabel("Latitud").fill("-13.175");
    await ubicacion.getByLabel("Longitud").fill("-74.21");
    await p.getByLabel("Dirección de entrega").fill("Jr. Ficticio 321");
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await p.getByLabel("Contacto", { exact: true }).fill("966000555");
    await p.getByTestId("confirmar-pedido").click();
    const ref = (await p.getByTestId("referencia-pedido").innerText()).trim();

    // El comercio deja el pedido listo.
    const comercio = await navegador.newContext({ baseURL: base.href });
    assert.equal((await comercio.request.post("/api/v1/gestion/sesion", { data: { login: "dueno.a", password: "SoloLocal-001!" }, headers: { origin: base.origin } })).status(), 200);
    for (const estado of ["confirmado", "en preparación", "listo"]) {
      const r = await comercio.request.post(`/api/v1/gestion/pedidos/${ref}/estado`, { data: { estado }, headers: { origin: base.origin } });
      assert.equal(r.status(), 200, await r.text());
    }

    // El aliado acepta, retira y comparte su ubicación (posición simulada por el navegador de prueba).
    const ctxAliado = await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE",
      permissions: ["geolocation"], geolocation: { latitude: -13.168, longitude: -74.216 } });
    const a = vigilar(await ctxAliado.newPage());
    await a.goto(new URL("/aliado", base).href);
    await a.getByLabel("Usuario", { exact: true }).fill("operador.local");
    await a.getByLabel("Contraseña", { exact: true }).fill("AliadoLocal-002!");
    await a.getByRole("button", { name: "Ingresar", exact: true }).click();
    const fila = a.getByRole("article").filter({ has: a.getByRole("heading", { name: ref, exact: true }) });
    await fila.getByRole("button", { name: "Aceptar viaje", exact: true }).click();
    await fila.getByText("Punto marcado por el comprador: -13.17500, -74.21000").waitFor();
    await fila.getByRole("button", { name: "Registrar retiro", exact: true }).click();
    await fila.getByRole("button", { name: "Compartir mi ubicación" }).click();
    await fila.getByRole("status").filter({ hasText: "Ubicación enviada" }).waitFor();
    await a.screenshot({ path: join(evidencia, "017-aliado-comparte.png"), fullPage: true });

    // El comprador ve al repartidor en camino.
    await p.getByRole("button", { name: "Actualizar estado" }).click();
    await p.getByTestId("estado-reparto").filter({ hasText: "En camino" }).waitFor();
    await p.getByTestId("repartidor-en-vivo").filter({ hasText: "de tu dirección" }).waitFor();
    await p.getByRole("region", { name: /Mapa del reparto/ }).waitFor();
    await p.screenshot({ path: join(evidencia, "017-comprador-en-vivo.png"), fullPage: true });

    // Dejar de compartir y entregar: el croquis desaparece.
    await fila.getByRole("button", { name: "Dejar de compartir ubicación" }).click();
    await fila.getByRole("button", { name: "Registrar entrega", exact: true }).click();
    await fila.getByRole("checkbox").check();
    await fila.getByRole("button", { name: "Confirmar entrega", exact: true }).click();
    await a.getByRole("button", { name: "Actualizar turno" }).click();
    await p.getByRole("button", { name: "Actualizar estado" }).click();
    await p.getByTestId("estado-reparto").filter({ hasText: "Entregado" }).waitFor();
    assert.equal(await p.getByTestId("repartidor-en-vivo").count(), 0);
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
