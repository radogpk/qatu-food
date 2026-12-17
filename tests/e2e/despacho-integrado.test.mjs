import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") throw new Error("Ejecuta en el entorno de pruebas aislado.");

test("002 · compra desde QR y vitrina, respuesta perdida, preparación y entrega por el aliado", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const capturas = process.env.QATU_EVIDENCIA_DIR ?? ".ayp-local/evidencia-002";
  await mkdir(capturas, { recursive: true });
  async function abrir(ruta) {
    const p = await navegador.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    const r = await p.goto(ruta);
    assert.ok(r?.ok(), ruta + " devolvió " + r?.status() + " · " + (await p.locator("body").innerText()).slice(0, 300));
    return p;
  }
  async function comprar(origen) {
    const p = await abrir(origen === "directo" ? "/r/polleria?sede=A1" : "/");
    if (origen === "marketplace") await p.getByTestId("comercio-polleria").click();
    await p.getByTestId("agregar-A-P01").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const cobertura = await (await p.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const franja = cobertura.opciones.find(o => o.zona === "Centro" && o.franja === "Ensayo local" && o.disponibles > 0);
    assert.ok(franja);
    await p.getByLabel("Zona de entrega").selectOption("Centro");
    await p.getByLabel("Día de entrega").selectOption(franja.fecha);
    await p.getByLabel("Franja de entrega").selectOption(franja.franja);
    await p.getByLabel("Dirección de entrega").fill("Calle de ensayo 234");
    await p.getByRole("button", { name: "Cotizar envío" }).click();
    const carrito = p.locator("#carrito");
    await carrito.getByText("S/ 49.00", { exact: true }).waitFor();
    assert.ok(await carrito.getByText("S/ 9.00", { exact: true }).isVisible());
    await p.getByLabel("Nombre", { exact: true }).fill("Persona de ensayo");
    await p.getByLabel("Contacto", { exact: true }).fill("999000000");
    if (origen === "directo") {
      await p.screenshot({ path: join(capturas, "002-cotizacion-en-tienda.png") });
      await p.route("**/api/v1/pedidos", async ruta => {
        const enviado = await ruta.fetch();
        assert.ok(enviado.ok(), await enviado.text());
        await ruta.abort("failed");
      }, { times: 1 });
      await p.getByTestId("confirmar-pedido").click();
      await p.getByRole("button", { name: "Reintentar confirmación" }).waitFor();
      await p.reload();
      await p.getByRole("button", { name: "Reintentar confirmación" }).waitFor();
      assert.equal(await p.getByLabel("Dirección de entrega").inputValue(), "Calle de ensayo 234");
      assert.ok(await carrito.getByText("S/ 49.00", { exact: true }).isVisible());
    }
    await p.getByTestId("confirmar-pedido").click();
    const ref = await p.getByTestId("referencia-pedido").innerText();
    await p.getByRole("heading", { name: "Entrega a domicilio" }).waitFor();
    assert.ok(await p.getByText("S/ 49.00", { exact: true }).isVisible());
    return { p, ref, origen };
  }
  async function ingresar(ruta, usuario, clave) {
    const p = await abrir(ruta);
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill(clave);
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    return p;
  }
  const fila = (p, ref) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: ref, exact: true }) });
  async function transicion(p, ref, boton, via) {
    const [r] = await Promise.all([
      p.waitForResponse(r => r.url().includes(via + ref) && r.request().method() === "POST"),
      fila(p, ref).getByRole("button", { name: boton, exact: true }).click(),
    ]);
    assert.equal(r.status(), 200, await r.text());
  }
  try {
    const directo = await comprar("directo");
    const vitrina = await comprar("marketplace");
    const aliado = await ingresar("/aliado", "operador.local", "AliadoLocal-002!");
    await aliado.getByRole("heading", { name: "Viajes del operador" }).waitFor();
    const turno = await (await aliado.request.get("/api/v1/operador/viajes")).json();
    assert.equal(turno.viajes.length, 2);
    for (const { ref, origen } of [directo, vitrina]) {
      const v = turno.viajes.find(v => v.referencia === ref);
      assert.equal(v.origen, origen);
      assert.equal(v.totalCentimos, 4900);
      assert.equal(v.direccion, null);
    }
    await transicion(aliado, directo.ref, "Aceptar viaje", "/api/v1/operador/viajes/");
    await fila(aliado, directo.ref).getByText("Calle de ensayo 234", {exact:false}).waitFor();
    const encargado = await ingresar("/gestion", "encargado.a", "SoloLocal-001!");
    await fila(encargado, directo.ref).getByText("Entrega a domicilio", {exact:true}).waitFor();
    for (const estado of ["Aceptar pedido", "Empezar preparación", "Marcar listo"])
      await transicion(encargado, directo.ref, estado, "/api/v1/gestion/pedidos/");
    assert.equal(await fila(encargado, directo.ref).getByRole("button", {name:"Registrar pago y recojo"}).count(), 0);
    await aliado.getByRole("button", {name:"Actualizar turno"}).click();
    await transicion(aliado, directo.ref, "Registrar retiro", "/api/v1/operador/viajes/");
    await directo.p.getByRole("button", {name:"Actualizar estado"}).click();
    await directo.p.getByTestId("estado-reparto").filter({ hasText: "En camino" }).waitFor();
    await fila(aliado, directo.ref).getByRole("button", {name:"Registrar entrega",exact:true}).click();
    await fila(aliado, directo.ref).getByRole("checkbox").check();
    await transicion(aliado, directo.ref, "Confirmar entrega", "/api/v1/operador/viajes/");
    await directo.p.getByRole("button", {name:"Actualizar estado"}).click();
    await directo.p.getByTestId("estado-pedido").filter({hasText:"Entregado"}).waitFor();
    await directo.p.screenshot({ path: join(capturas, "002-seguimiento-entregado.png") });
    await fila(aliado, vitrina.ref).getByRole("button", {name:"Rechazar viaje",exact:true}).click();
    await fila(aliado, vitrina.ref).getByLabel("Motivo").fill("Motorizado de ensayo indispuesto");
    await transicion(aliado, vitrina.ref, "Confirmar rechazo", "/api/v1/operador/viajes/");
    await vitrina.p.getByRole("button", {name:"Actualizar estado"}).click();
    await vitrina.p.getByTestId("estado-reparto").filter({hasText:"Reparto rechazado"}).waitFor();
    assert.ok(await vitrina.p.getByText("Sin cobro", {exact:true}).isVisible());
    const caja = await (await encargado.request.get("/api/v1/gestion/resumen")).json();
    assert.equal(caja.pagadoLocalCentimos, 0);
  } finally { await navegador.close(); }
});

test("002 · una cotización del QR continúa en la vitrina y se puede cambiar por recojo", { timeout: 90_000 }, async () => {
  const navegador = await abrirNavegador();
  try {
    const p = await navegador.newPage({ viewport: { width: 360, height: 800 }, locale: "es-PE" });
    const entrada = new URL("/r/pizzeria?sede=B1", base);
    entrada.hostname = "pizzeria.test";
    await p.goto(entrada.href);
    await p.getByTestId("agregar-B-P01").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    await p.getByLabel("Dirección de entrega").fill("Pasaje de ensayo 16");
    await p.getByRole("button", {name:"Continuar en la vitrina común"}).click();
    await p.waitForURL(u => u.hostname === "vitrina.test");
    await p.getByText("Tu carrito está listo para continuar.", {exact:true}).waitFor();
    assert.equal(await p.getByLabel("Dirección de entrega").inputValue(), "Pasaje de ensayo 16");
    const actual = await p.evaluate(() => JSON.parse(sessionStorage.getItem("ayp.huamanga.carrito.v1")));
    assert.equal(actual.origin, "directo");
    await p.getByRole("radio", {name:"Recojo en el local"}).check();
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre", {exact:true}).fill("Cliente de ensayo");
    await p.getByLabel("Contacto", {exact:true}).fill("999000000");
    assert.ok(await p.locator("#carrito").getByText("S/ 0.00", {exact:true}).isVisible());
    await p.getByTestId("confirmar-pedido").click();
    await p.getByTestId("referencia-pedido").waitFor();
    assert.ok(await p.getByText("S/ 32.00", {exact:true}).last().isVisible());
    assert.ok(await p.getByText("Pago al recojo", {exact:true}).isVisible());
  } finally { await navegador.close(); }
});
