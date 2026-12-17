// 026 · Portada de app de reparto en la web: verticales, cocinas, búsqueda agrupada, orden y filtros.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";
const MARCA = JSON.parse(readFileSync(new URL("../../marca.json", import.meta.url), "utf8"));

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-026");
mkdirSync(evidencia, { recursive: true });

test("026 · el comprador explora por vertical y cocina, busca un plato y abre el local", { timeout: 120_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  try {
    const p = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE" })).newPage();
    p.on("pageerror", e => errores.push(e.message));
    await p.goto("/");
    // Nombre visible desde marca.json en la cabecera y el título.
    await p.getByRole("link", { name: `${MARCA.nombre}, inicio` }).waitFor();
    assert.ok((await p.title()).includes(MARCA.nombre));
    // Verticales con su cantidad y Envíos (027) como enlace a su formulario.
    const verticales = p.getByRole("navigation", { name: "Categorías de comercio" });
    await verticales.getByRole("button", { name: "Restaurantes, 2 locales" }).waitFor();
    assert.equal(await verticales.getByRole("link", { name: "Envíos, encargos punto a punto" }).getAttribute("href"), "/envios");
    await verticales.getByRole("button", { name: "Farmacia, 0 locales" }).click();
    await p.getByRole("heading", { name: "Farmacia", exact: true }).waitFor();
    await p.getByRole("note").filter({ hasText: "venta libre" }).waitFor();
    await p.getByText("No hay locales con esos filtros.").waitFor();
    await p.getByRole("button", { name: "Ver todos" }).click();
    // Cocinas: Pollo a la brasa deja solo la pollería.
    await p.getByRole("group", { name: "Tipos de comida" }).getByRole("button", { name: "Pollo a la brasa" }).click();
    await p.getByTestId("comercio-polleria").waitFor();
    assert.equal(await p.getByTestId("comercio-pizzeria").count(), 0);
    await p.getByRole("button", { name: "Inicio" }).click();
    // Orden y filtros: con Yape o Plin quedan los locales que lo aceptan.
    await p.getByRole("combobox", { name: "Ordenar por" }).selectOption("calificados");
    await p.getByRole("group", { name: "Filtros" }).getByRole("button", { name: "Abierto ahora" }).click();
    assert.equal(await p.getByRole("group", { name: "Filtros" }).getByRole("button", { name: "Abierto ahora" }).getAttribute("aria-pressed"), "true");
    // Modalidad y barrio se recuerdan.
    await p.getByRole("button", { name: "Recojo" }).click();
    await p.getByRole("combobox", { name: "Barrio de entrega" }).selectOption("Santa Ana");
    await p.reload();
    assert.equal(await p.getByRole("button", { name: "Recojo" }).getAttribute("aria-pressed"), "true");
    assert.equal(await p.getByRole("combobox", { name: "Barrio de entrega" }).inputValue(), "Santa Ana");
    await p.screenshot({ path: resolve(evidencia, "portada-412.png") });
    // Búsqueda global agrupada; el texto con comodines se trata como texto.
    const buscador = p.getByRole("searchbox", { name: "Buscar locales, platos y productos" });
    await buscador.fill("combo");
    await p.getByRole("heading", { name: "Platos", exact: true }).waitFor();
    await p.getByRole("link", { name: /Combo familiar/ }).waitFor();
    await p.screenshot({ path: resolve(evidencia, "buscar-412.png"), fullPage: true });
    await buscador.fill("%_");
    await p.getByRole("heading", { name: /Sin resultados/ }).waitFor();
    await buscador.fill("combo");
    await p.getByRole("link", { name: /Combo familiar/ }).click();
    await p.getByRole("heading", { name: "Pollería Prueba", exact: true }).waitFor();
    await p.getByRole("list", { name: "Servicio" }).waitFor();
    assert.deepEqual(errores, []);
  } finally { await navegador.close(); }
});
