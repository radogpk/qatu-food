import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-018");
mkdirSync(evidencia, { recursive: true });

test("018 · el comprador califica su pedido recogido, el comercio responde y la web muestra la opinión", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // Compra para recojo.
    const p = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await p.getByLabel("Contacto", { exact: true }).fill("966000777");
    await p.getByTestId("confirmar-pedido").click();
    const ref = (await p.getByTestId("referencia-pedido").innerText()).trim();
    assert.equal(await p.getByRole("form", { name: "Califica tu pedido" }).count(), 0, "Antes del cierre no se califica.");

    // El comercio entrega el pedido en el local.
    const comercio = await navegador.newContext({ baseURL: base.href });
    assert.equal((await comercio.request.post("/api/v1/gestion/sesion", { data: { login: "dueno.a", password: "SoloLocal-001!" }, headers: { origin: base.origin } })).status(), 200);
    for (const [estado, extra] of [["confirmado"], ["en preparación"], ["listo"], ["recogido", { cobroConfirmado: true }]]) {
      const r = await comercio.request.post(`/api/v1/gestion/pedidos/${ref}/estado`, { data: { estado, ...extra }, headers: { origin: base.origin } });
      assert.equal(r.status(), 200, await r.text());
    }

    // El comprador califica.
    await p.getByRole("button", { name: "Actualizar estado" }).click();
    const formulario = p.getByRole("form", { name: "Califica tu pedido" });
    await formulario.getByRole("group", { name: "Comida" }).getByLabel("5 estrellas").check();
    await formulario.getByLabel(/Comentario/).fill("Pollo jugoso y papas crocantes");
    await formulario.getByRole("button", { name: "Enviar reseña" }).click();
    await p.getByRole("status").filter({ hasText: "Gracias por tu reseña" }).waitFor();
    await p.screenshot({ path: join(evidencia, "018-comprador-resena.png"), fullPage: true });

    // El dueño responde desde /gestion.
    const panel = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 1100, height: 900 }, locale: "es-PE" })).newPage());
    await panel.goto(new URL("/gestion", base).href);
    await panel.getByLabel("Usuario", { exact: true }).fill("dueno.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Reseñas" }).click();
    const tarjeta = panel.getByRole("article", { name: "Reseña del pedido " + ref });
    await tarjeta.getByText("«Pollo jugoso y papas crocantes»").waitFor();
    await tarjeta.getByRole("button", { name: "Responder" }).click();
    await tarjeta.getByLabel("Respuesta pública").fill("¡Gracias por elegirnos!");
    await tarjeta.getByRole("button", { name: "Publicar respuesta" }).click();
    await panel.getByRole("status").filter({ hasText: "Respuesta publicada" }).waitFor();
    await panel.screenshot({ path: join(evidencia, "018-gestion-resenas.png"), fullPage: true });

    // La web del comercio muestra la opinión con la respuesta.
    const web = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await web.goto(new URL("/tienda/polleria", base).href);
    const opiniones = web.getByRole("region", { name: "Opiniones" });
    await opiniones.getByText("Pollo jugoso y papas crocantes").waitFor();
    await opiniones.getByText("¡Gracias por elegirnos!").waitFor();
    assert.equal(await opiniones.getByText("966000777").count(), 0);
    await opiniones.screenshot({ path: join(evidencia, "018-web-opiniones.png") });
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
