import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["localhost", "127.0.0.1"].includes(base.hostname) || base.port === "3000")
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");

test("006 · alta con respuesta perdida, dos cartas, cambios de precio y archivo con un pedido previo", { timeout: 180000 }, async () => {
  const browser = await abrirNavegador();
  const nombre = "Papas con ají de ensayo";
  const nuevo = "Papas con salsa de la casa";
  async function abrir(ruta) {
    const p = await browser.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    await p.goto(ruta);
    return p;
  }
  function ficha(p, plato) {
    return p.getByRole("article").filter({ has: p.getByRole("heading", { name: plato, exact: true }) });
  }
  async function gestion(login) {
    const p = await abrir("/gestion");
    await p.getByLabel("Usuario", { exact: true }).fill(login);
    await p.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    return p;
  }
  async function verCarta(p) {
    await p.getByRole("button", { name: "Carta", exact: true }).click();
    await p.getByRole("heading", { name: "Carta de la sede" }).waitFor();
  }
  try {
    const panel = await gestion("encargado.a");
    await verCarta(panel);
    await panel.getByRole("button", { name: "Agregar producto" }).click();
    let form = panel.getByRole("form", { name: "Nuevo producto" });
    await form.getByLabel("Nombre en la carta").fill(nombre);
    await form.getByLabel("Precio en soles").fill("12,50");
    await form.getByLabel("Foto del producto").selectOption("/imagenes/papas.jpg");
    // La plataforma confirma el alta y pierde la respuesta antes de que la reciba el panel.
    let intento;
    let fila;
    await panel.route("**/api/v1/gestion/productos", async route => {
      if (route.request().method() !== "POST") return route.continue();
      const cuerpo = route.request().postDataJSON();
      if (intento) {
        assert.deepEqual(cuerpo, intento);
        return route.continue();
      }
      intento = cuerpo;
      const recibida = await route.fetch();
      assert.equal(recibida.status(), 200, await recibida.text());
      fila = await recibida.json();
      await route.abort("failed");
    });
    await form.getByRole("button", { name: "Publicar producto" }).click();
    await form.getByRole("button", { name: "Reintentar publicación" }).waitFor();
    await panel.getByRole("main").getByRole("alert").filter({ hasNotText: /Nuevo pedido|Pedido por preparar/ }).waitFor();
    await panel.reload();
    await verCarta(panel);
    form = panel.getByRole("form", { name: "Nuevo producto" });
    await form.getByRole("button", { name: "Reintentar publicación" }).click();
    await panel.getByText("Producto publicado en la web y la vitrina.", { exact: true }).waitFor();
    assert.equal(await ficha(panel, nombre).count(), 1);
    assert.equal(typeof fila.id, "string");
    const propia = await abrir("/tienda/polleria");
    const comun = await abrir("/vitrina/polleria");
    for (const p of [propia, comun]) {
      assert.equal(await ficha(p, nombre).getByRole("img").getAttribute("src"), "/imagenes/papas.jpg");
      await ficha(p, nombre).getByText("S/ 12.50", { exact: true }).waitFor();
      await p.getByTestId("agregar-" + fila.id).click();
    }
    await propia.getByTestId("revisar-carrito").click();
    await propia.getByLabel("Nombre", { exact: true }).fill("Compradora de ensayo");
    await propia.getByLabel("Contacto", { exact: true }).fill("000000000");
    await propia.getByTestId("confirmar-pedido").click();
    await propia.getByTestId("referencia-pedido").waitFor();

    await ficha(panel, nombre).getByRole("button", { name: "Editar producto" }).click();
    form = panel.getByRole("form", { name: "Editar producto", exact: true });
    await form.getByLabel("Nombre en la carta").fill(nuevo);
    await form.getByLabel("Precio en soles").fill("14");
    const respuestaFoto = panel.waitForResponse(r => r.url().endsWith("/gestion/fotos") && r.request().method() === "POST");
    await form.getByLabel("Subir foto propia").setInputFiles(path.resolve("public/imagenes/papas.jpg"));
    const foto = await respuestaFoto;
    assert.equal(foto.status(), 200, await foto.text());
    const imagen = (await foto.json()).ruta;
    await panel.waitForFunction(ruta => document.querySelector('form[aria-label="Editar producto"] select')?.value === ruta, imagen);
    await form.getByRole("button", { name: "Publicar cambios" }).click();
    await ficha(panel, nuevo).waitFor();
    const evidencia = process.env.QATU_EVIDENCIA_DIR ?? ".ayp-local/evidencia-006";
    await mkdir(evidencia, { recursive: true });
    await panel.getByRole("region", { name: "Carta de la sede" }).screenshot({ path: path.join(evidencia, "006-carta-en-gestion.png") });
    assert.equal(await panel.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await comun.reload();
    assert.equal(await ficha(comun, nuevo).getByRole("img").getAttribute("src"), imagen);
    await ficha(comun, nuevo).getByText("S/ 14.00", { exact: true }).waitFor();
    await ficha(panel, nuevo).getByRole("button", { name: "Marcar agotado" }).click();
    await ficha(panel, nuevo).getByText("Agotado", { exact: true }).waitFor();
    await ficha(panel, nuevo).getByRole("button", { name: "Archivar producto" }).click();
    await panel.getByText("Producto archivado.", { exact: true }).waitFor();
    await comun.getByTestId("revisar-carrito").click();
    await comun.getByRole("main").getByRole("alert").waitFor();
    assert.equal(await comun.getByRole("button", { name: "Aumentar cantidad de " + nombre }).isDisabled(), true);
    await comun.getByRole("button", { name: "Reducir cantidad de " + nombre }).click();
    await comun.getByText("Agrega un plato de esta carta para preparar tu pedido.", { exact: true }).waitFor();
    await comun.reload();
    assert.equal(await ficha(comun, nuevo).count(), 0);
    const otra = await abrir("/tienda/pizzeria");
    assert.equal(await ficha(otra, nuevo).count(), 0);
    await propia.reload();
    await propia.getByText("1 × " + nombre, { exact: true }).waitFor();
    assert.equal(await propia.locator(".ayp-total dd").innerText(), "S/ 12.50");
    await panel.getByRole("button", { name: "Archivados", exact: true }).click();
    await ficha(panel, nuevo).getByRole("button", { name: "Reactivar producto" }).click();
    await panel.getByText("Producto reactivado en la carta.", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "En carta", exact: true }).click();
    await ficha(panel, nuevo).getByText("Agotado", { exact: true }).waitFor();
    await ficha(panel, nuevo).getByRole("button", { name: "Marcar disponible" }).click();
    await ficha(panel, nuevo).getByText("Disponible", { exact: true }).waitFor();
    await comun.reload();
    assert.equal(await comun.getByTestId("agregar-" + fila.id).isEnabled(), true);
    const otraSede = await gestion("dueno.b");
    await verCarta(otraSede);
    await ficha(otraSede, "Pizza clásica").waitFor();
    assert.equal(await ficha(otraSede, nuevo).count(), 0);
    const cocina = await gestion("cocina.a");
    assert.equal(await cocina.getByRole("button", { name: "Carta", exact: true }).count(), 0);
  } finally { await browser.close(); }
});
