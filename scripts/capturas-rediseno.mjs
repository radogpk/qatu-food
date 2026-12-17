// Capturas del rediseño: recorre las superficies web sobre la demo local (http://127.0.0.1:3000) y guarda PNG.
// Uso: node scripts/capturas-rediseno.mjs .ayp-local/rediseno/antes
// Solo datos ficticios de la demo; crea un plato con opciones y un pedido de ensayo si hace falta.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { abrirNavegador } from "../tests/e2e/navegador.mjs";

const base = process.env.QATU_BASE ?? "http://127.0.0.1:3000";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error("Solo contra la demo local.");
const destino = resolve(process.argv[2] ?? ".ayp-local/rediseno/captura");
mkdirSync(destino, { recursive: true });
const navegador = await abrirNavegador();
const movil = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "es-PE" };
const escritorio = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: "es-PE" };
const pagina = async (opciones) => (await navegador.newContext({ baseURL: base, ...opciones, reducedMotion: "reduce" })).newPage();
const foto = async (p, nombre, completa = true) => { await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(400);
  await p.screenshot({ path: join(destino, nombre + ".png"), fullPage: completa }); console.log("captura", nombre); };
async function ingresar(p, ruta, usuario, clave) {
  await p.goto(ruta);
  await p.getByLabel("Usuario", { exact: true }).fill(usuario);
  await p.getByLabel("Contraseña", { exact: true }).fill(clave);
  await p.getByRole("button", { name: "Ingresar", exact: true }).click();
}

try {
  // Panel del comercio: asegura un plato con opciones para la carta.
  const panel = await pagina(escritorio);
  await ingresar(panel, "/gestion", "dueno.a", "SoloLocal-001!");
  await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
  const productos = await (await panel.request.get("/api/v1/gestion/productos")).json();
  let conOpciones = productos.find(p => p.nombre === "Cuarto de pollo a la brasa" || p.name === "Cuarto de pollo a la brasa");
  if (!conOpciones) {
    const r = await panel.request.post("/api/v1/gestion/productos", { data: { intento: randomUUID(), nombre: "Cuarto de pollo a la brasa", precioCentimos: 1800, disponible: true, imagen: null,
      gruposOpciones: [{ id: "parte", nombre: "Presa", min: 1, max: 1, opciones: [{ id: "pecho", nombre: "Pecho", deltaCentimos: 0, disponible: true }, { id: "pierna", nombre: "Pierna", deltaCentimos: 0, disponible: true }] },
        { id: "cremas", nombre: "Cremas", min: 0, max: 2, opciones: [{ id: "aji", nombre: "Ají de la casa", deltaCentimos: 0, disponible: true }, { id: "huacatay", nombre: "Huacatay", deltaCentimos: 150, disponible: true }] }] } });
    conOpciones = await r.json();
    if (!r.ok()) throw new Error("No se pudo crear el plato de ensayo: " + JSON.stringify(conOpciones));
  }
  const idOpciones = conOpciones.id;

  // Vitrina.
  const v = await pagina(movil);
  await v.goto("/");
  await foto(v, "01-vitrina-movil");
  const ve = await pagina(escritorio);
  await ve.goto("/");
  await foto(ve, "02-vitrina-escritorio");

  // Webs propias de cada comercio.
  const tp = await pagina(movil);
  await tp.goto("/tienda/polleria");
  await foto(tp, "03-web-polleria-movil");
  const tz = await pagina(movil);
  await tz.goto("/tienda/pizzeria");
  await foto(tz, "04-web-pizzeria-movil");
  const te = await pagina(escritorio);
  await te.goto("/tienda/polleria");
  await foto(te, "05-web-polleria-escritorio");

  // Carta en la vitrina con el configurador de opciones.
  const c = await pagina(movil);
  await c.goto("/vitrina/polleria?sede=A1");
  await foto(c, "06-carta-vitrina-movil");
  await c.getByTestId("agregar-" + idOpciones).click();
  await c.getByRole("dialog").waitFor();
  await foto(c, "07-carta-opciones-movil", false);
  await c.keyboard.press("Escape");

  // Carrito con revisión.
  await c.getByTestId("agregar-A-P01").click();
  await c.getByTestId("agregar-A-P02").click();
  await c.waitForTimeout(500);
  await foto(c, "08-carta-con-carrito-movil", false);
  await c.getByTestId("revisar-carrito").click();
  await c.getByTestId("confirmar-pedido").waitFor();
  await c.locator("#carrito").scrollIntoViewIfNeeded();
  await foto(c, "09-carrito-revision-movil");

  // Seguimiento de un pedido en preparación.
  await c.getByLabel("Nombre", { exact: true }).fill("Cliente de ensayo");
  await c.getByLabel("Contacto", { exact: true }).fill("900000123");
  await c.getByTestId("confirmar-pedido").click();
  await c.getByTestId("referencia-pedido").waitFor();
  const ref = (await c.getByTestId("referencia-pedido").innerText()).trim();
  for (const estado of ["confirmado", "en preparación"]) await panel.request.post(`/api/v1/gestion/pedidos/${ref}/estado`, { data: { estado } });
  await c.getByRole("button", { name: "Actualizar estado" }).click();
  await c.getByText("En preparación", { exact: true }).first().waitFor();
  await foto(c, "10-seguimiento-movil");

  // Panel de gestión.
  await panel.reload();
  await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
  await foto(panel, "11-gestion-pedidos-escritorio");
  const nav = panel.getByRole("navigation", { name: "Panel del comercio" });
  await nav.getByRole("button", { name: "Carta" }).click().catch(() => {});
  await foto(panel, "12-gestion-carta-escritorio");
  const gm = await pagina(movil);
  await ingresar(gm, "/gestion", "dueno.a", "SoloLocal-001!");
  await gm.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
  await foto(gm, "13-gestion-pedidos-movil");

  // Aliado, cuenta y administración.
  const al = await pagina(movil);
  await ingresar(al, "/aliado", "operador.local", "AliadoLocal-002!");
  await al.getByRole("heading", { name: "Turno de reparto" }).waitFor();
  await foto(al, "14-aliado-movil");
  const cu = await pagina(movil);
  await cu.goto("/cuenta");
  await foto(cu, "15-cuenta-movil");
  const ad = await pagina(escritorio);
  await ingresar(ad, "/admin", "admin.ayp", "AdminLocal-003!");
  await ad.waitForTimeout(1200);
  await foto(ad, "16-admin-escritorio");
} finally {
  await navegador.close();
}
