import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { abrirNavegador } from "./navegador.mjs";

const base = process.env.QATU_PRUEBAS_URL;
let navegador;

before(async () => {
  assert.ok(base && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname), "Configurar QATU_PRUEBAS_URL con el servidor local de la base de pruebas.");
  navegador = await abrirNavegador();
});
after(async () => navegador?.close());

async function comprador(t, movil = false) {
  const contexto = await navegador.newContext({ baseURL: base, locale: "es-PE", viewport: movil ? { width: 360, height: 800 } : { width: 1280, height: 900 } });
  t.after(() => contexto.close());
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(15000);
  return pagina;
}

async function personal(t, login = "encargado.a") {
  const ctx = await navegador.newContext({ baseURL: base });
  t.after(() => ctx.close());
  const respuesta = await ctx.request.post("/api/v1/gestion/sesion", { data: { login, password: "SoloLocal-001!" } });
  assert.equal(respuesta.status(), 200);
  return ctx.request;
}

async function json(respuesta, codigo = 200) {
  assert.equal(respuesta.status(), codigo, await respuesta.text());
  return respuesta.json();
}

async function agregar(pagina, id) {
  await pagina.getByTestId(`agregar-${id}`).click();
  await pagina.getByTestId("revisar-carrito").waitFor();
}

async function confirmar(pagina) {
  await pagina.getByTestId("revisar-carrito").click();
  await pagina.getByLabel("Nombre", { exact: true }).fill("Compra de prueba");
  await pagina.getByLabel("Contacto", { exact: true }).fill("900000000");
  await pagina.getByRole("button", { name: "Confirmar pedido", exact: true }).click();
  await pagina.waitForURL(/\/seguimiento\//);
  await pagina.getByTestId("referencia-pedido").waitFor();
  assert.equal(await pagina.getByTestId("estado-pedido").innerText(), "Recibido");
  return (await pagina.getByTestId("referencia-pedido").innerText()).trim();
}

async function evidencia(pagina, archivo, elemento) {
  const carpeta = process.env.QATU_EVIDENCIA_DIR;
  if (!carpeta) return;
  await mkdir(carpeta, { recursive: true });
  const destino = path.join(carpeta, archivo + ".jpg");
  if (elemento) await elemento.screenshot({ path: destino, type: "jpeg", quality: 68 });
  else await pagina.screenshot({ path: destino, type: "jpeg", quality: 68, fullPage: true });
}

async function contraste(elemento, minimo) {
  const ratio = await elemento.evaluate(nodo => {
    const canales = color => color.match(/[\d.]+/g).slice(0, 3).map(Number);
    const luminancia = color => {
      const luz = canales(color).map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return luz[0] * 0.2126 + luz[1] * 0.7152 + luz[2] * 0.0722;
    };
    let fondo;
    for (let padre = nodo; padre; padre = padre.parentElement) {
      const color = getComputedStyle(padre).backgroundColor;
      if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") { fondo = color; break; }
    }
    const a = luminancia(getComputedStyle(nodo).color);
    const b = luminancia(fondo || "rgb(255, 255, 255)");
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  assert.ok(ratio >= minimo, `Contraste medido ${ratio.toFixed(2)} < ${minimo}.`);
  return ratio.toFixed(2);
}

test("AC-01 y AC-02 · dos webs y una vitrina consumen la carta publicada, con el QR directo de la sede", async t => {
  const p = await comprador(t);
  const empleado = await personal(t);
  await p.goto("/");
  await p.getByRole("group", { name: "Tipos de comida" }).getByRole("button", { name: "Pizza", exact: true }).click(); // 026 · cocinas
  assert.equal(await p.getByTestId("comercio-polleria").count(), 0);
  await p.getByTestId("comercio-pizzeria").click();
  await p.getByRole("heading", { name: "Pizzería Prueba", exact: true }).waitFor();
  assert.equal(await p.locator("[data-producto]").count(), 2);
  await p.goto("/tienda/pizzeria");
  await p.getByRole("heading", { name: "Nuestras pizzas" }).waitFor();
  assert.equal(await p.getByTestId("pagina-comercio").getAttribute("data-design"), "pizzeria-v1");
  const qr = await p.request.get("/api/v1/comercios/polleria/qr");
  assert.equal(qr.status(), 200);
  assert.equal(qr.headers()["content-type"], "image/png");
  await p.goto("/r/polleria");
  await p.waitForURL(/\/tienda\/polleria$/);
  await p.getByRole("heading", { name: "Acompañamientos" }).waitFor();
  assert.equal(await p.getByTestId("pagina-comercio").getAttribute("data-design"), "polleria-v1");

  const previo = (await json(await empleado.get("/api/v1/gestion/productos"))).find(x => x.id === "A-P02");
  assert.ok(previo);
  try {
    await json(await empleado.patch("/api/v1/gestion/productos/A-P02", { data: { precioCentimos: 900 } }));
    for (const ruta of ["/tienda/polleria", "/vitrina/polleria"]) {
      await p.goto(ruta);
      await p.locator('[data-producto="A-P02"]').getByText("S/ 9.00", { exact: true }).waitFor();
    }
    await p.goto("/tienda/pizzeria");
    await p.locator('[data-producto="B-P01"]').getByText("S/ 32.00", { exact: true }).waitFor();
  } finally {
    await json(await empleado.patch("/api/v1/gestion/productos/A-P02", { data: { precioCentimos: previo.precioCentimos } }));
  }
});

test("AC-03 y AC-04 · compra directa y continuación de un QR en la vitrina conservan el origen", async t => {
  const empleado = await personal(t);
  for (const continuar of [false, true]) {
    const p = await comprador(t);
    const qr = new URL("/r/polleria", base);
    if (continuar) qr.hostname = "polleria.test";
    await p.goto(qr.toString());
    await agregar(p, "A-P01");
    if (continuar) {
      await p.getByRole("button", { name: "Continuar en la vitrina común" }).click();
      await p.waitForURL(/\/vitrina\/polleria/);
      await p.getByText("Tu carrito está listo para continuar.", { exact: true }).waitFor();
      assert.equal(new URL(p.url()).hash, "");
      assert.equal(new URL(p.url()).hostname, "vitrina.test");
    }
    const carrito = p.getByRole("complementary");
    await carrito.getByText("Calle Prueba 100", { exact: true }).waitFor();
    assert.match(await carrito.innerText(), /S\/ 0\.00/);
    assert.match(await carrito.innerText(), /Pago al recojo/);
    const ref = await confirmar(p);
    const pedido = await json(await empleado.get(`/api/v1/gestion/pedidos/${ref}`));
    assert.equal(pedido.origen, "directo");
    assert.equal(pedido.totalCentimos, 4000);
    assert.equal(pedido.pago, "pendiente");
    assert.equal(pedido.comisionCentimos, 0);
  }
});

test("AC-11 · se puede conservar el carrito anterior o empezar otro en una segunda sede", async t => {
  const p = await comprador(t);
  await p.goto("/vitrina/polleria");
  await agregar(p, "A-P01");
  await p.goto("/vitrina/pizzeria");
  await p.getByTestId("agregar-B-P01").click();
  await p.getByRole("dialog").getByRole("button", { name: "Conservar mi carrito" }).click();
  await p.waitForURL(url => url.pathname === "/vitrina/polleria" && url.hash === "#carrito");
  await p.getByRole("complementary").getByText("Combo familiar", { exact: true }).waitFor();
  await p.goto("/vitrina/pizzeria");
  await p.getByTestId("agregar-B-P01").click();
  await p.getByRole("dialog").getByRole("button", { name: "Empezar otro" }).click();
  const carrito = p.getByRole("complementary");
  await carrito.getByText("Pizza clásica", { exact: true }).waitFor();
  assert.match(await carrito.innerText(), /Calle Prueba 200/);
  assert.match(await carrito.innerText(), /S\/ 32\.00/);
  assert.doesNotMatch(await carrito.innerText(), /Combo familiar/);
});

test("AC-07 a AC-09 · reaceptar precio, recuperar una confirmación perdida y retirar un agotado", async t => {
  const p = await comprador(t);
  const empleado = await personal(t);
  const recurso = "/api/v1/gestion/productos/A-P01";
  const inicial = (await json(await empleado.get("/api/v1/gestion/productos"))).find(item => item.id === "A-P01");
  const cantidadInicial = (await json(await empleado.get("/api/v1/gestion/pedidos"))).length;
  assert.ok(inicial);
  try {
    await p.goto("/vitrina/polleria");
    await agregar(p, "A-P01");
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", { exact: true }).fill("Compra de prueba");
    await p.getByLabel("Contacto", { exact: true }).fill("900000000");
    await json(await empleado.patch(recurso, { data: { precioCentimos: 4200 } }));
    await p.getByTestId("confirmar-pedido").click();
    const aviso = p.getByRole("main").getByRole("alert");
    await aviso.waitFor();
    assert.match(await aviso.innerText(), /Cambió el precio/);
    await p.getByRole("complementary").locator(".ayp-total").getByText("S/ 42.00", { exact: true }).waitFor();
    assert.equal((await json(await empleado.get("/api/v1/gestion/pedidos"))).length, cantidadInicial);

    await p.getByTestId("revisar-carrito").click();
    let primeraRespuesta;
    let primerIntento;
    await p.route("**/api/v1/pedidos", async ruta => {
      primerIntento = ruta.request().postDataJSON().intento;
      const procesada = await ruta.fetch();
      primeraRespuesta = await procesada.json();
      await ruta.abort("failed");
    }, { times: 1 });
    await p.getByTestId("confirmar-pedido").click();
    await p.getByRole("button", { name: "Reintentar confirmación" }).waitFor();
    assert.ok(primeraRespuesta?.reference);
    await json(await empleado.patch(recurso, { data: { precioCentimos: inicial.precioCentimos } }));
    await p.reload();
    const reintentoPendiente = p.waitForRequest(req => req.url().endsWith("/api/v1/pedidos") && req.method() === "POST");
    await p.getByRole("button", { name: "Reintentar confirmación" }).click();
    assert.equal((await reintentoPendiente).postDataJSON().intento, primerIntento);
    await p.getByTestId("referencia-pedido").waitFor();
    assert.equal(await p.getByTestId("referencia-pedido").innerText(), primeraRespuesta.reference);
    assert.equal((await json(await empleado.get("/api/v1/gestion/pedidos"))).length, cantidadInicial + 1);
    assert.equal((await json(await empleado.get(`/api/v1/gestion/pedidos/${primeraRespuesta.reference}`))).totalCentimos, 4200);

    await p.goto("/tienda/polleria");
    await agregar(p, "A-P01");
    await agregar(p, "A-P02");
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", { exact: true }).fill("Compra de prueba");
    await p.getByLabel("Contacto", { exact: true }).fill("900000000");
    await json(await empleado.patch(recurso, { data: { disponible: false } }));
    await p.getByTestId("confirmar-pedido").click();
    await aviso.waitFor();
    assert.match(await aviso.innerText(), /agotado/i);
    await p.getByRole("button", { name: "Reducir cantidad de Combo familiar" }).click();
    await p.getByRole("complementary").locator(".ayp-total").getByText("S/ 8.00", { exact: true }).waitFor();
    const ajustado = await confirmar(p);
    assert.equal((await json(await empleado.get(`/api/v1/gestion/pedidos/${ajustado}`))).totalCentimos, 800);
  } finally {
    await json(await empleado.patch(recurso, { data: { precioCentimos: inicial.precioCentimos, disponible: inicial.disponible } }));
  }
});

test("AC-12 · publicar y revertir el diseño conserva QR, referencias, importes y la otra web", async t => {
  const p = await comprador(t);
  const dueno = await personal(t, "dueno.a");
  const original = await json(await dueno.get("/api/v1/gestion/configuracion"));
  try {
    await p.goto("/r/polleria");
    await agregar(p, "A-P01");
    const previo = await confirmar(p);
    await json(await dueno.patch("/api/v1/gestion/configuracion", { data: { diseno: "polleria-v2" } }));
    await p.goto("/r/polleria");
    assert.equal(await p.getByTestId("pagina-comercio").getAttribute("data-design"), "polleria-v2");
    assert.equal(await p.getByRole("heading", { name: "Acompañamientos" }).count(), 0);
    await agregar(p, "A-P01");
    const nuevo = await confirmar(p);
    assert.notEqual(nuevo, previo);
    await json(await dueno.patch("/api/v1/gestion/configuracion", { data: { diseno: original.diseno } }));
    await p.goto("/r/polleria");
    await p.getByRole("heading", { name: "Acompañamientos" }).waitFor();
    assert.equal(await p.getByTestId("pagina-comercio").getAttribute("data-design"), "polleria-v1");
    for (const ref of [previo, nuevo]) {
      const pedido = await json(await dueno.get(`/api/v1/gestion/pedidos/${ref}`));
      assert.equal(pedido.referencia, ref); assert.equal(pedido.origen, "directo"); assert.equal(pedido.totalCentimos, 4000);
    }
    await p.goto("/tienda/pizzeria");
    assert.equal(await p.getByTestId("pagina-comercio").getAttribute("data-design"), "pizzeria-v1");
  } finally {
    await json(await dueno.patch("/api/v1/gestion/configuracion", { data: { diseno: original.diseno } }));
  }
});

test("AC-13 · compra a 360 px y texto al 200%, ubicación denegada, controles táctiles y árbol accesible", async t => {
  const p = await comprador(t, true);
  const empleado = await personal(t);
  await p.context().grantPermissions([], { origin: new URL(base).origin });
  await p.goto("/");
  assert.equal(await p.evaluate(async () => (await navigator.permissions.query({ name: "geolocation" })).state), "denied");
  // 026 · Portada de app de reparto: modalidad en grana, verticales, buscador global y tarjetas con foto.
  const boton = p.getByRole("button", { name: "Delivery" });
  assert.equal(await boton.getAttribute("aria-pressed"), "true");
  const contrasteAccion = await contraste(boton, 4.5);
  const contrasteTitulo = await contraste(p.getByRole("heading", { name: "Todos los locales", exact: true }), 4.5);
  // 027 · Siete verticales filtran (botones) y Envíos abre su servicio (enlace).
  const categorias = p.getByRole("navigation", { name: "Categorías de comercio" });
  assert.equal(await categorias.getByRole("button").count(), 7);
  assert.equal(await categorias.getByRole("link", { name: "Envíos, encargos punto a punto" }).getAttribute("href"), "/envios");
  await p.getByRole("searchbox", { name: "Buscar locales, platos y productos" }).waitFor();
  assert.ok(await p.locator(".ayp-local-foto img").first().evaluate(async el => { await el.decode(); return el.naturalWidth > 0; }));
  await evidencia(p, "AC13-vitrina-360");
  await p.getByTestId("comercio-polleria").click();
  await agregar(p, "A-P01");
  await p.getByTestId("revisar-carrito").click();
  await p.getByTestId("confirmar-pedido").waitFor();
  for (const control of [p.getByRole("button", { name: "Reducir cantidad de Combo familiar" }), p.getByRole("button", { name: "Aumentar cantidad de Combo familiar" }), p.getByTestId("confirmar-pedido")]) {
    const medida = await control.boundingBox();
    assert.ok(medida && medida.width >= 48 && medida.height >= 48);
    await contraste(control.locator("svg"), 3);
  }
  const arbol = await p.getByRole("complementary").ariaSnapshot();
  assert.match(arbol, /button "Aumentar cantidad de Combo familiar"/);
  assert.match(arbol, /button "Confirmar pedido"/);
  await evidencia(p, "AC13-carrito-360", p.getByRole("complementary"));
  await p.getByLabel("Nombre", { exact: true }).fill("Cliente de prueba");
  await p.getByLabel("Contacto", { exact: true }).fill("900000000");
  await p.getByTestId("confirmar-pedido").click();
  await p.getByTestId("referencia-pedido").waitFor();
  const ref = (await p.getByTestId("referencia-pedido").innerText()).trim();
  for (const estado of ["confirmado", "en preparación", "listo"]) await json(await empleado.post(`/api/v1/gestion/pedidos/${ref}/estado`, { data: { estado } }));
  await p.getByRole("button", { name: "Actualizar estado" }).click();
  await p.getByText("Listo para recoger", { exact: true }).waitFor();
  assert.equal(await p.getByTestId("estado-pedido").locator("svg").count(), 1);
  const contrasteListo = await contraste(p.getByTestId("estado-pedido"), 4.5);
  assert.match(await p.locator("main").ariaSnapshot(), /Listo para recoger/);

  await p.goto("/tienda/polleria");
  await p.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await agregar(p, "A-P01");
  await p.getByRole("complementary").getByText("Calle Prueba 100", { exact: true }).waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "La compra al 200% debe caber en el ancho disponible.");
  await confirmar(p);

  const producto = (await json(await empleado.get("/api/v1/gestion/productos"))).find(item => item.id === "A-P02");
  assert.ok(producto);
  try {
    await json(await empleado.patch("/api/v1/gestion/productos/A-P02", { data: { disponible: false } }));
    await p.goto("/tienda/polleria");
    const agotado = p.getByTestId("agregar-A-P02");
    assert.equal(await agotado.isDisabled(), true);
    assert.equal(await agotado.innerText(), "Agotado");
    assert.equal(await agotado.locator("svg").count(), 1);
    const contrasteAgotado = await contraste(agotado, 4.5);
    console.log(`AC-13 contraste de texto · acción ${contrasteAccion}:1 · título ${contrasteTitulo}:1 · listo ${contrasteListo}:1 · agotado ${contrasteAgotado}:1`);
  } finally {
    await json(await empleado.patch("/api/v1/gestion/productos/A-P02", { data: { disponible: producto.disponible } }));
  }
});
