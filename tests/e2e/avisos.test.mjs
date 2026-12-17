import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}

const evidencia = resolve(".ayp-local/evidencia-011");
mkdirSync(evidencia, { recursive: true });

// Sustituye Notification y cuenta los tonos de Web Audio en la página: la prueba no muestra
// notificaciones del sistema ni reproduce sonido, pero registra lo que la app pidió.
function espiarAvisos() {
  window.__notificaciones = [];
  window.__tonos = 0;
  class NotificacionDeEnsayo {
    static permission = "default";
    static async requestPermission() { NotificacionDeEnsayo.permission = "granted"; return "granted"; }
    constructor(titulo, opciones) { window.__notificaciones.push({ titulo, cuerpo: opciones?.body ?? "" }); }
    close() {}
  }
  Object.defineProperty(window, "Notification", { value: NotificacionDeEnsayo, configurable: true, writable: true });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    createOscillator() { window.__tonos += 1; return super.createOscillator(); }
  };
}

const json = async (ruta, datos) => {
  const r = await fetch(new URL(ruta, base), datos === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos),
  });
  const cuerpo = await r.json();
  assert.equal(r.status, 200, JSON.stringify(cuerpo));
  return cuerpo;
};

test("011 · avisos sin recargar en gestión, cocina, aliado y seguimiento; WhatsApp solo como enlace manual", { timeout: 240_000 }, async () => {
  const navegador = await abrirNavegador();
  const erroresConsola = [];
  const fallosPagina = [];

  async function abrir(ruta) {
    const contexto = await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    await contexto.addInitScript(espiarAvisos);
    const p = await contexto.newPage();
    p.on("console", msg => { if (msg.type() === "error") erroresConsola.push(`${p.url()}: ${msg.text()}`); });
    p.on("pageerror", err => fallosPagina.push(`${p.url()}: ${err.message}`));
    await p.goto(new URL(ruta, base).href);
    return p;
  }
  async function ingresar(ruta, usuario, clave) {
    const p = await abrir(ruta);
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill(clave);
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    return p;
  }
  const notificaciones = p => p.evaluate(() => window.__notificaciones);
  const titulo = p => p.evaluate(() => document.title);
  const tarjeta = (p, ref) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: ref, exact: true }) });

  try {
    const encargado = await ingresar("/gestion", "encargado.a", "SoloLocal-001!");
    await encargado.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await encargado.getByRole("button", { name: "Activar notificaciones", exact: true }).click();
    await encargado.getByRole("button", { name: "Notificaciones activadas", exact: true }).waitFor();
    assert.equal(await encargado.getByRole("button", { name: "Sonido activado", exact: true }).getAttribute("aria-pressed"), "true");

    const cocina = await ingresar("/gestion", "cocina.a", "SoloLocal-001!");
    await cocina.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await cocina.getByRole("button", { name: "Activar notificaciones", exact: true }).click();

    const aliado = await ingresar("/aliado", "operador.local", "AliadoLocal-002!");
    await aliado.getByRole("heading", { name: "Despacho del operador" }).waitFor();
    await aliado.getByRole("button", { name: "Activar notificaciones", exact: true }).click();
    await aliado.getByText("Nada por aceptar", { exact: true }).waitFor();
    const tituloAliado = await titulo(aliado);
    assert.doesNotMatch(tituloAliado, /^\(\d+\)/);

    // El comprador confirma un delivery en otra ventana (contrato HTTP de la vitrina).
    const { branchId, entryToken } = await json("/api/v1/comercios/polleria/entrada?sede=A1");
    const { opciones } = await json("/api/v1/despacho/opciones?sede=A1");
    const franja = opciones.find(o => o.franja === "Ensayo local" && o.disponibles > 0) ?? opciones.find(o => o.disponibles > 0);
    assert.ok(franja);
    const carrito = await json("/api/v1/carritos", { branchId, entryToken });
    const revision = await json("/api/v1/carritos/revisar", {
      cartToken: carrito.cartToken, items: [{ productId: "A-P01", quantity: 2 }],
      entrega: { zona: franja.zona, fecha: franja.fecha, franja: franja.franja, direccion: "Jr. Avisos 123" },
    });
    const pedido = await json("/api/v1/pedidos", {
      cartToken: carrito.cartToken, revision: revision.revision, intento: randomUUID(), nombre: "Rosa Quispe", contacto: "966555111",
    });
    const ref = pedido.reference;

    const seguimiento = await abrir("/seguimiento/" + pedido.trackingToken);
    await seguimiento.getByTestId("referencia-pedido").filter({ hasText: ref }).waitFor();
    await seguimiento.getByText("Esta página se actualiza sola mientras tu pedido avanza.").waitFor();
    await seguimiento.getByRole("button", { name: "Avisarme en este dispositivo", exact: true }).click();
    await seguimiento.getByText("Te avisaremos en este dispositivo cuando cambie el estado.").waitFor();

    // AC-02 · Gestión: aviso visible, título con contador, sonido y notificación sin montos, sin recargar.
    const alerta = encargado.getByRole("alert").filter({ hasText: "Nuevo pedido" });
    await alerta.filter({ hasText: ref }).waitFor({ timeout: 30_000 });
    assert.match(await titulo(encargado), /^\(1\) /);
    await encargado.getByText("1 por aceptar", { exact: true }).waitFor();
    const avisoGestion = (await notificaciones(encargado)).find(n => n.cuerpo.includes(ref));
    assert.ok(avisoGestion, "Se pidió una notificación con la referencia.");
    assert.equal(avisoGestion.titulo, "Nuevo pedido");
    assert.doesNotMatch(avisoGestion.titulo + avisoGestion.cuerpo, /S\/|Rosa|966555111|Avisos 123/);
    assert.ok(await encargado.evaluate(() => window.__tonos) >= 2, "Sonó el aviso (dos tonos).");
    await encargado.screenshot({ path: join(evidencia, "011-aviso-gestion.png") });
    assert.equal(await encargado.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    // AC-03 · Aliado: viaje nuevo por aceptar, sin dirección ni contacto en el aviso.
    await aliado.getByRole("alert").filter({ hasText: "Nuevo viaje por aceptar" }).filter({ hasText: ref }).waitFor({ timeout: 30_000 });
    assert.match(await titulo(aliado), /^\(1\) /);
    await aliado.screenshot({ path: join(evidencia, "011-aviso-aliado.png") });
    const avisoAliado = (await notificaciones(aliado)).find(n => n.cuerpo.includes(ref));
    assert.ok(avisoAliado);
    assert.doesNotMatch(avisoAliado.cuerpo, /Avisos 123|Rosa|966555111/);

    // AC-05 · Enlace manual de WhatsApp en la tarjeta de gestión; no se abre.
    await encargado.getByRole("button", { name: "Ver pedidos", exact: true }).click();
    const whatsapp = tarjeta(encargado, ref).getByRole("link", { name: /Avisar por WhatsApp/ });
    const enlace = new URL(await whatsapp.getAttribute("href"));
    assert.equal(enlace.origin + enlace.pathname, "https://wa.me/51966555111");
    assert.match(enlace.searchParams.get("text"), new RegExp(`Hola Rosa, .*Pollería Prueba.*${ref}`));
    assert.equal(await whatsapp.getAttribute("target"), "_blank");
    await tarjeta(encargado, ref).screenshot({ path: join(evidencia, "011-enlace-whatsapp.png") });

    // El comercio acepta: desaparece el contador de gestión y cocina recibe «por preparar».
    await tarjeta(encargado, ref).getByRole("button", { name: "Aceptar pedido", exact: true }).click();
    await encargado.getByText("Pedido actualizado.", { exact: true }).waitFor();
    await encargado.getByText("Nada por aceptar", { exact: true }).waitFor();
    assert.doesNotMatch(await titulo(encargado), /^\(\d+\)/);
    assert.equal(await encargado.getByRole("alert").filter({ hasText: ref }).count(), 0);

    await cocina.getByRole("alert").filter({ hasText: "Pedido por preparar" }).filter({ hasText: ref }).waitFor({ timeout: 30_000 });
    assert.match(await titulo(cocina), /^\(1\) /);
    const avisoCocina = (await notificaciones(cocina)).find(n => n.cuerpo.includes(ref));
    assert.ok(avisoCocina);
    assert.equal(avisoCocina.titulo, "Pedido por preparar");
    assert.doesNotMatch(avisoCocina.cuerpo, /S\/|Rosa|966555111/);
    await cocina.getByRole("button", { name: "Ver pedidos", exact: true }).click();
    await tarjeta(cocina, ref).waitFor();
    assert.equal(await tarjeta(cocina, ref).getByRole("link", { name: /WhatsApp/ }).count(), 0, "Cocina no ve el enlace de WhatsApp.");

    // AC-04 · Seguimiento: el estado cambia solo, se anuncia y se notifica.
    await seguimiento.getByTestId("aviso-cambio").filter({ hasText: `Tu pedido ${ref} ahora está: Confirmado.` }).waitFor({ timeout: 30_000 });
    await seguimiento.getByTestId("estado-pedido").filter({ hasText: "Confirmado" }).waitFor();
    const avisoComprador = (await notificaciones(seguimiento)).find(n => n.titulo === `Tu pedido ${ref}`);
    assert.ok(avisoComprador);
    assert.equal(avisoComprador.cuerpo, "Confirmado");
    await seguimiento.screenshot({ path: join(evidencia, "011-seguimiento.png"), fullPage: true });

    // El aliado acepta el viaje y su contador desaparece.
    await tarjeta(aliado, ref).getByRole("button", { name: "Aceptar viaje", exact: true }).click();
    await aliado.getByText("Nada por aceptar", { exact: true }).waitFor();
    assert.doesNotMatch(await titulo(aliado), /^\(\d+\)/);

    // El trabajador de avisos se sirve como JavaScript desde el origen local.
    const sw = await fetch(new URL("/avisos-sw.js", base));
    assert.equal(sw.status, 200);
    assert.match(await sw.text(), /notificationclick/);

    assert.deepEqual(erroresConsola.filter(e => !e.includes("Failed to load resource")), []);
    assert.deepEqual(fallosPagina, []);
  } finally {
    await navegador.close();
  }
});
