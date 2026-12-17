import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-027");
mkdirSync(evidencia, { recursive: true });

test("027 · Envíos: solicitud con croquis, aliado acepta, recoge con ubicación en vivo y entrega; /admin liquida", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // El remitente marca recojo y entrega en el croquis y ve el precio provisional por distancia.
    const p = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await p.goto(new URL("/", base).href);
    await p.getByRole("link", { name: "Envíos, encargos punto a punto" }).click();
    await p.getByRole("heading", { name: "Envíos", exact: true }).waitFor();
    await p.getByRole("note").filter({ hasText: "Tarifa provisional" }).waitFor();
    // Alternativa sin puntero: barrios de recojo y entrega dan precio sin tocar el croquis.
    await p.getByLabel("Barrio de recojo").selectOption("Belén");
    await p.getByLabel("Barrio de entrega").selectOption("San Juan Bautista");
    await p.getByTestId("total-envio").waitFor();
    await p.getByLabel("Barrio de entrega").selectOption("");
    await p.getByTestId("total-envio").waitFor({ state: "detached" });
    await p.getByRole("button", { name: /^Recojo/ }).click();
    const croquis = p.getByRole("region", { name: /Mapa de Huamanga/ });
    const caja = await croquis.boundingBox();
    await p.mouse.click(caja.x + caja.width * .5, caja.y + caja.height * .45);
    await p.mouse.click(caja.x + caja.width * .7, caja.y + caja.height * .75);
    await p.getByTestId("total-envio").waitFor();
    await p.getByLabel("Dirección de recojo").fill("Jr. Ficticio 100");
    await p.getByLabel("Dirección de entrega").fill("Av. Ensayo 200");
    await p.getByLabel("Descripción").fill("Llaves y un libro");
    await p.getByRole("radio", { name: /Mediano/ }).check();
    await p.getByLabel("Declaro que el paquete no contiene artículos prohibidos", { exact: false }).check();
    await p.getByLabel("Tu nombre").fill("Remitente Ficticio");
    await p.getByLabel("Tu teléfono").fill("966000111");
    await p.getByLabel("Quién recibe").fill("Destinatario Ficticio");
    await p.getByLabel("Teléfono de quien recibe").fill("966000222");
    await p.screenshot({ path: join(evidencia, "027-envios-solicitud.png"), fullPage: true });
    await p.getByRole("button", { name: /^Pedir repartidor · S\/ / }).click();
    await p.waitForURL(/\/envios\/seguimiento\/[0-9a-f]{64}$/);
    await p.getByTestId("estado-envio").filter({ hasText: "Buscando repartidor" }).waitFor();
    const ref = (await p.getByTestId("referencia-envio").innerText()).trim();
    assert.match(ref, /^QF-E[A-F0-9]{10}$/);

    // El aliado acepta, recoge (cobra) y comparte su ubicación.
    const ctxAliado = await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE",
      permissions: ["geolocation"], geolocation: { latitude: -13.165, longitude: -74.218 } });
    const a = vigilar(await ctxAliado.newPage());
    await a.goto(new URL("/aliado", base).href);
    await a.getByLabel("Usuario", { exact: true }).fill("operador.local");
    await a.getByLabel("Contraseña", { exact: true }).fill("AliadoLocal-002!");
    await a.getByRole("button", { name: "Ingresar", exact: true }).click();
    const tarjeta = a.getByRole("article", { name: "Envío " + ref });
    await tarjeta.getByRole("button", { name: "Aceptar envío" }).click();
    await tarjeta.getByText("966000111").waitFor();
    await tarjeta.getByRole("button", { name: "Registrar recojo y cobro" }).click();
    await tarjeta.getByRole("checkbox").check();
    await tarjeta.getByRole("button", { name: "Confirmar" }).click();
    await tarjeta.getByText("recogido", { exact: true }).waitFor();
    await tarjeta.getByRole("button", { name: "Compartir mi ubicación" }).click();
    await tarjeta.getByRole("status").filter({ hasText: "Ubicación enviada" }).waitFor();
    await a.screenshot({ path: join(evidencia, "027-envios-aliado.png"), fullPage: true });

    await p.reload();
    await p.getByTestId("estado-envio").filter({ hasText: "Paquete en camino" }).waitFor();
    await p.getByTestId("repartidor-en-vivo").filter({ hasText: "de la entrega" }).waitFor();
    await p.screenshot({ path: join(evidencia, "027-envios-seguimiento.png"), fullPage: true });

    await tarjeta.getByRole("button", { name: "Dejar de compartir ubicación" }).click();
    await tarjeta.getByRole("button", { name: "Registrar entrega" }).click();
    await tarjeta.getByRole("checkbox").check();
    await tarjeta.getByRole("button", { name: "Confirmar" }).click();
    await a.getByText("Envío actualizado.").waitFor();
    await p.reload();
    await p.getByTestId("estado-envio").filter({ hasText: "Entregado" }).waitFor();

    // /admin muestra las tarifas como provisionales y liquida con el aliado.
    const adm = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 1280, height: 900 }, locale: "es-PE" })).newPage());
    await adm.goto(new URL("/admin", base).href);
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar", exact: true }).click();
    await adm.getByRole("button", { name: "Envíos", exact: true }).click();
    await adm.getByRole("note").filter({ hasText: "Tarifas PROVISIONALES" }).waitFor();
    await adm.getByRole("button", { name: "Liquidar aliado-demo" }).click();
    await adm.getByText("Liquidación de Envíos con aliado-demo registrada.").waitFor();
    await adm.getByText("No hay envíos entregados por liquidar.").waitFor();
    await adm.screenshot({ path: join(evidencia, "027-envios-admin.png"), fullPage: true });
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
