import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el entorno aislado de tests/e2e/ejecutar.mjs.");
}

test("007 · configurar medios de pago, comprar con vuelto y Yape, operar en aliado y descargar liquidación", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  async function abrir(ruta, dominio) {
    const p = await navegador.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    const destino = new URL(ruta, base);
    if (dominio) destino.hostname = dominio;
    await p.goto(destino.href);
    return p;
  }
  async function ingresar(ruta, usuario, clave) {
    const p = await abrir(ruta);
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill(clave);
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    return p;
  }
  const tarjeta = (p, ref) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: ref, exact: true }) });

  try {
    const dueno = await ingresar("/gestion", "dueno.a", "SoloLocal-001!");
    await dueno.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await dueno.getByRole("button", { name: "Configuración", exact: true }).click();
    await dueno.getByLabel("Plin", { exact: true }).uncheck();
    await dueno.getByRole("button", { name: "Guardar configuración", exact: true }).click();
    await dueno.getByText("Configuración guardada.", { exact: true }).waitFor();
    await dueno.reload();
    await dueno.getByRole("button", { name: "Configuración", exact: true }).click();
    assert.equal(await dueno.getByLabel("Plin", { exact: true }).isChecked(), false);

    // 1) Compra delivery directa en Efectivo con vuelto que continúa en vitrina.
    const comprador = await abrir("/r/polleria?sede=A1", "polleria.test");
    await comprador.getByTestId("agregar-A-P01").click();
    assert.equal(await comprador.getByRole("radio", { name: "Plin" }).count(), 0);
    await comprador.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const opciones = await (await comprador.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const franja = opciones.opciones.find(o => o.franja === "Ensayo local" && o.disponibles > 0);
    assert.ok(franja);
    await comprador.getByLabel("Zona de entrega").selectOption(franja.zona);
    await comprador.getByLabel("Día de entrega").selectOption(franja.fecha);
    await comprador.getByLabel("Franja de entrega").selectOption(franja.franja);
    await comprador.getByLabel("Dirección de entrega").fill("Av. Mariscal Cáceres 500");
    await comprador.getByRole("radio", { name: "Efectivo" }).check();
    await comprador.getByLabel("¿Con cuánto pagarás? (opcional, S/)").fill("100");
    await comprador.getByRole("button", { name: "Continuar en la vitrina común" }).click();
    await comprador.waitForURL(u => u.hostname === "vitrina.test");
    await comprador.getByText("Tu carrito está listo para continuar.", { exact: true }).waitFor();
    assert.equal(await comprador.getByLabel("¿Con cuánto pagarás? (opcional, S/)").inputValue(), "100.00");
    assert.equal(await comprador.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    await comprador.getByTestId("revisar-carrito").click();
    await comprador.locator("#carrito").getByText("Medio: Efectivo · Paga con S/ 100.00 · Vuelto S/ 51.00", { exact: true }).waitFor();
    await comprador.getByLabel("Nombre", { exact: true }).fill("Cliente Huamanga");
    await comprador.getByLabel("Contacto", { exact: true }).fill("900111222");
    await comprador.getByTestId("confirmar-pedido").click();
    const refDelivery = await comprador.getByTestId("referencia-pedido").innerText();
    await comprador.getByTestId("medio-pago").filter({ hasText: "Medio de pago · Efectivo · Paga con S/ 100.00 · Vuelto S/ 51.00" }).waitFor();

    // 2) Aliado ve el vuelto antes de aceptar (sin dirección), entrega y dueño cierra liquidación.
    const aliado = await ingresar("/aliado", "operador.local", "AliadoLocal-002!");
    await tarjeta(aliado, refDelivery).getByText("Medio de pago · Efectivo · Paga con S/ 100.00 · Vuelto S/ 51.00", { exact: true }).waitFor();
    await tarjeta(aliado, refDelivery).getByRole("button", { name: "Aceptar viaje", exact: true }).click();

    // Cocina no ve datos de pago; encargado sí.
    const cocina = await ingresar("/gestion", "cocina.a", "SoloLocal-001!");
    assert.equal(await tarjeta(cocina, refDelivery).getByText(/Medio de pago/).count(), 0);
    await dueno.getByRole("button", { name: "Pedidos", exact: true }).click();
    await tarjeta(dueno, refDelivery).getByText("Medio de pago · Efectivo · Paga con S/ 100.00 · Vuelto S/ 51.00", { exact: true }).waitFor();
    await tarjeta(dueno, refDelivery).getByRole("button", { name: "Aceptar pedido", exact: true }).click();
    await tarjeta(cocina, refDelivery).getByRole("button", { name: "Empezar preparación", exact: true }).click();
    await tarjeta(cocina, refDelivery).getByRole("button", { name: "Marcar listo", exact: true }).click();

    await aliado.getByRole("button", { name: "Actualizar turno", exact: true }).click();
    await tarjeta(aliado, refDelivery).getByRole("button", { name: "Registrar retiro", exact: true }).click();
    await tarjeta(aliado, refDelivery).getByRole("button", { name: "Registrar entrega", exact: true }).click();
    await tarjeta(aliado, refDelivery).getByRole("checkbox").check();
    await tarjeta(aliado, refDelivery).getByRole("button", { name: "Confirmar entrega", exact: true }).click();

    // 3) Compra de recojo por Yape y verificación en Cierre de recojos.
    const compradorYape = await abrir("/vitrina/polleria");
    await compradorYape.getByTestId("agregar-A-P02").click();
    await compradorYape.getByRole("radio", { name: "Yape" }).check();
    assert.equal(await compradorYape.getByLabel("¿Con cuánto pagarás? (opcional, S/)").count(), 0);
    await compradorYape.getByTestId("revisar-carrito").click();
    await compradorYape.locator("#carrito").getByText("Medio: Yape", { exact: true }).waitFor();
    await compradorYape.getByLabel("Nombre", { exact: true }).fill("Cliente Yape");
    await compradorYape.getByLabel("Contacto", { exact: true }).fill("900333444");
    await compradorYape.getByTestId("confirmar-pedido").click();
    const refYape = await compradorYape.getByTestId("referencia-pedido").innerText();
    await compradorYape.getByTestId("medio-pago").filter({ hasText: "Medio de pago · Yape" }).waitFor();

    await dueno.getByRole("button", { name: "Actualizar", exact: true }).click();
    await tarjeta(dueno, refYape).getByText("Medio de pago · Yape", { exact: true }).waitFor();
    await tarjeta(dueno, refYape).getByRole("button", { name: "Aceptar pedido", exact: true }).click();
    await cocina.getByRole("button", { name: "Actualizar", exact: true }).click();
    await tarjeta(cocina, refYape).getByRole("button", { name: "Empezar preparación", exact: true }).click();
    await tarjeta(cocina, refYape).getByRole("button", { name: "Marcar listo", exact: true }).click();
    await dueno.getByRole("button", { name: "Actualizar", exact: true }).click();
    await tarjeta(dueno, refYape).getByRole("button", { name: "Registrar pago y recojo", exact: true }).click();
    await tarjeta(dueno, refYape).getByRole("checkbox").check();
    await tarjeta(dueno, refYape).getByRole("button", { name: "Confirmar", exact: true }).click();

    await dueno.getByRole("button", { name: "Cierre", exact: true }).click();
    const tarjetaYape = dueno.locator("section div").filter({ has: dueno.getByText("Yape", { exact: true }) }).first();
    await tarjetaYape.getByText("S/ 8.00", { exact: true }).waitFor();
    await tarjetaYape.getByText("1 pedido", { exact: true }).waitFor();

    await dueno.getByRole("link", { name: "Liquidaciones de reparto", exact: true }).click();
    await tarjeta(dueno, refDelivery).getByText("Canal directo · Efectivo · Contraentrega de S/ 49.00", { exact: true }).waitFor();
    await tarjeta(dueno, refDelivery).getByLabel("Importe rendido en soles").fill("49.00");
    await tarjeta(dueno, refDelivery).getByRole("button", { name: "Registrar rendición", exact: true }).click();
    await dueno.getByRole("button", { name: "Cerrar corte de 1 entrega", exact: true }).click();
    await dueno.getByText("Efectivo: S/ 49.00 (1)", { exact: true }).waitFor();
    const [descarga] = await Promise.all([
      dueno.waitForEvent("download"),
      dueno.getByRole("link", { name: "Descargar constancia del corte 1", exact: true }).click(),
    ]);
    const constancia = JSON.parse(await readFile(await descarga.path(), "utf8"));
    assert.equal(constancia.lineas[0].medioPago, "efectivo");
    assert.equal(constancia.totalesPorMedio.efectivo.esperado, 4900);
    assert.equal(constancia.totalesPorMedio.efectivo.cantidad, 1);

    // Restaurar Plin para limpieza.
    await dueno.goto("/gestion");
    await dueno.getByRole("button", { name: "Configuración", exact: true }).click();
    await dueno.getByLabel("Plin", { exact: true }).check();
    await dueno.getByRole("button", { name: "Guardar configuración", exact: true }).click();
    await dueno.getByText("Configuración guardada.", { exact: true }).waitFor();
  } finally {
    await navegador.close();
  }
});
