import assert from "node:assert/strict";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}

test("008 · configurar variantes en carta, pedir dos variantes del mismo plato, continuar en vitrina y proteger opciones agotadas", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const erroresConsola = [];
  const fallosPagina = [];

  async function abrir(ruta, dominio) {
    const p = await navegador.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    p.on("console", msg => {
      if (msg.type() === "error") erroresConsola.push(`${p.url()}: ${msg.text()}`);
    });
    p.on("pageerror", err => fallosPagina.push(`${p.url()}: ${err.message}`));
    const destino = new URL(ruta, base);
    if (dominio) destino.hostname = dominio;
    await p.goto(destino.href);
    return p;
  }

  async function ingresar(usuario) {
    const p = await abrir("/gestion");
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    return p;
  }

  const ficha = (p, plato) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: plato, exact: true }) });
  const nombrePlato = "Alitas BBQ de ensayo";

  try {
    // 1) Encargado configura plato con variantes obligatorias y adicionales opcionales con recargo, probando reintento idempotente.
    const encargado = await ingresar("encargado.a");
    await encargado.getByRole("button", { name: "Carta", exact: true }).click();
    await encargado.getByRole("heading", { name: "Carta de la sede" }).waitFor();
    await encargado.getByRole("button", { name: "Agregar producto", exact: true }).click();

    let form = encargado.getByRole("form", { name: "Nuevo producto" });
    await form.getByLabel("Nombre en la carta").fill(nombrePlato);
    await form.getByLabel("Precio en soles").fill("20.00");

    await form.getByRole("button", { name: "Agregar grupo", exact: true }).click();
    const g1 = form.getByRole("group", { name: "Grupo 1" });
    await g1.getByLabel("Nombre del grupo").fill("Tamaño");
    await g1.getByLabel("Opción").fill("Regular");
    await g1.getByLabel("Recargo (S/)").fill("0.00");
    await g1.getByRole("button", { name: "Agregar opción", exact: true }).click();
    await g1.getByLabel("Opción").nth(1).fill("Grande");
    await g1.getByLabel("Recargo (S/)").nth(1).fill("4.00");

    await form.getByRole("button", { name: "Agregar grupo", exact: true }).click();
    const g2 = form.getByRole("group", { name: "Grupo 2" });
    await g2.getByLabel("Nombre del grupo").fill("Adicionales");
    await g2.getByLabel("Mínimo").fill("0");
    await g2.getByLabel("Máximo").fill("2");
    await g2.getByLabel("Opción").fill("Salsa");
    await g2.getByLabel("Recargo (S/)").fill("1.00");
    await g2.getByRole("button", { name: "Agregar opción", exact: true }).click();
    await g2.getByLabel("Opción").nth(1).fill("Queso");
    await g2.getByLabel("Recargo (S/)").nth(1).fill("2.00");

    let creado = null;
    await encargado.route("**/api/v1/gestion/productos", async route => {
      if (route.request().method() !== "POST") return route.continue();
      if (creado) return route.continue();
      const resp = await route.fetch();
      assert.equal(resp.status(), 200, await resp.text());
      creado = await resp.json();
      await route.abort("failed");
    });
    await form.getByRole("button", { name: "Publicar producto", exact: true }).click();
    await form.getByRole("button", { name: "Reintentar publicación", exact: true }).waitFor();
    await encargado.reload();
    await encargado.getByRole("button", { name: "Carta", exact: true }).click();
    form = encargado.getByRole("form", { name: "Nuevo producto" });
    await form.getByRole("button", { name: "Reintentar publicación", exact: true }).click();
    await encargado.getByText("Producto publicado en la web y la vitrina.", { exact: true }).waitFor();
    await ficha(encargado, nombrePlato).getByText("S/ 20.00 · 2 grupos", { exact: true }).waitFor();

    // 2) Comprador en tienda propia: 1 clic en plato simple + dos variantes distintas del mismo plato + continúa en vitrina.
    const comprador = await abrir("/r/polleria?sede=A1", "polleria.test");
    await comprador.getByTestId("agregar-A-P02").click();
    await comprador.locator("#carrito").getByText("1", { exact: true }).waitFor();

    await comprador.getByTestId("agregar-" + creado.id).click();
    const dialogo = comprador.getByRole("dialog");
    await dialogo.waitFor();
    await dialogo.getByTestId("confirmar-variantes-" + creado.id).click();
    await dialogo.getByRole("alert").waitFor();
    await dialogo.getByRole("radio", { name: /Regular/ }).check();
    await dialogo.getByTestId("confirmar-variantes-" + creado.id).getByText(/S\/ 20\.00/).waitFor();
    await dialogo.getByTestId("confirmar-variantes-" + creado.id).click();
    await dialogo.waitFor({ state: "detached" }).catch(() => dialogo.waitFor({ state: "hidden" }));

    await comprador.getByTestId("agregar-" + creado.id).click();
    await dialogo.waitFor();
    await dialogo.getByRole("radio", { name: /Grande/ }).check();
    await dialogo.getByRole("checkbox", { name: /Queso/ }).check();
    await dialogo.getByTestId("confirmar-variantes-" + creado.id).getByText(/S\/ 26\.00/).waitFor();
    await dialogo.getByTestId("confirmar-variantes-" + creado.id).click();

    await comprador.locator("#carrito").getByText(`${nombrePlato} (Tamaño: Regular)`, { exact: true }).waitFor();
    await comprador.locator("#carrito").getByText(`${nombrePlato} (Tamaño: Grande · Adicionales: Queso)`, { exact: true }).waitFor();
    assert.equal(await comprador.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    await comprador.getByRole("button", { name: "Continuar en la vitrina común", exact: true }).click();
    await comprador.waitForURL(u => u.hostname === "vitrina.test");
    await comprador.getByText("Tu carrito está listo para continuar.", { exact: true }).waitFor();
    await comprador.locator("#carrito").getByText(`${nombrePlato} (Tamaño: Grande · Adicionales: Queso)`, { exact: true }).waitFor();
    assert.equal(await comprador.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    await comprador.getByTestId("revisar-carrito").click();
    await comprador.getByLabel("Nombre", { exact: true }).fill("Valeria Quispe");
    await comprador.getByLabel("Contacto", { exact: true }).fill("966222333");
    await comprador.getByTestId("confirmar-pedido").click();
    const referencia = await comprador.getByTestId("referencia-pedido").innerText();
    await comprador.getByText(`1 × ${nombrePlato} (Tamaño: Grande · Adicionales: Queso)`, { exact: true }).waitFor();

    // 3) Cocina y encargado ven las variantes congeladas; cocina mantiene su aislamiento financiero.
    const cocina = await ingresar("cocina.a");
    await ficha(cocina, referencia).getByText(`${nombrePlato} (Tamaño: Grande · Adicionales: Queso)`).waitFor();
    assert.equal(await ficha(cocina, referencia).getByText(/S\//).count(), 0);

    await encargado.getByRole("button", { name: "Pedidos", exact: true }).click();
    await ficha(encargado, referencia).getByText(`${nombrePlato} (Tamaño: Regular)`).waitFor();
    await ficha(encargado, referencia).getByText(/Canal directo/).waitFor();

    // 4) Otro carrito abierto recibe AGOTADO si una opción elegida se agota, bloquea su "+" y deja retirarla para confirmar.
    const segundo = await abrir("/tienda/polleria?sede=A1", "polleria.test");
    await segundo.getByTestId("agregar-" + creado.id).click();
    const d2 = segundo.getByRole("dialog");
    await d2.getByRole("radio", { name: /Grande/ }).check();
    await d2.getByRole("checkbox", { name: /Queso/ }).check();
    await d2.getByTestId("confirmar-variantes-" + creado.id).click();
    await segundo.getByTestId("revisar-carrito").click();

    await encargado.getByRole("button", { name: "Carta", exact: true }).click();
    await ficha(encargado, nombrePlato).getByRole("button", { name: "Editar producto", exact: true }).click();
    const edicion = encargado.getByRole("form", { name: "Editar producto" });
    await edicion.getByRole("group", { name: "Grupo 2" }).getByLabel("Disponible").nth(1).uncheck();
    await edicion.getByRole("button", { name: "Publicar cambios", exact: true }).click();
    await encargado.getByText("Cambio publicado en la web y la vitrina.", { exact: true }).waitFor();

    await segundo.getByLabel("Nombre", { exact: true }).fill("Segundo Cliente");
    await segundo.getByLabel("Contacto", { exact: true }).fill("966444555");
    await segundo.getByTestId("confirmar-pedido").click();
    await segundo.getByRole("alert").getByText(/Queso.*agotada/i).waitFor();
    const masAgotado = segundo.getByRole("button", { name: `Aumentar cantidad de ${nombrePlato} (Tamaño: Grande · Adicionales: Queso)` });
    assert.equal(await masAgotado.isDisabled(), true);
    await segundo.getByRole("button", { name: `Reducir cantidad de ${nombrePlato} (Tamaño: Grande · Adicionales: Queso)` }).click();
    await segundo.getByTestId("agregar-A-P01").click();
    await segundo.getByTestId("revisar-carrito").click();
    await segundo.getByTestId("confirmar-pedido").click();
    await segundo.getByTestId("referencia-pedido").waitFor();

    // El seguimiento del primer pedido conserva el precio y texto congelados antes de agotar Queso.
    await comprador.reload();
    await comprador.getByText(`1 × ${nombrePlato} (Tamaño: Grande · Adicionales: Queso)`, { exact: true }).waitFor();
    await comprador.getByText("S/ 26.00", { exact: true }).waitFor();

    // En la carta recargada, Queso ya figura agotado/deshabilitado.
    await segundo.goto(new URL("/tienda/polleria?sede=A1", base).href.replace("127.0.0.1", "polleria.test"));
    await segundo.getByTestId("agregar-" + creado.id).click();
    assert.equal(await segundo.getByRole("dialog").getByRole("checkbox", { name: /Queso/ }).isDisabled(), true);

    assert.deepEqual(erroresConsola.filter(e => !e.includes("Failed to load resource") && !e.includes("net::ERR_FAILED")), []);
    assert.deepEqual(fallosPagina, []);
  } finally {
    await navegador.close();
  }
});
