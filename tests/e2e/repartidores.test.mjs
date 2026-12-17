// 029 · Repartidores con cuenta propia en el teléfono: el despachador da de alta, el repartidor crea su clave, se pone
// disponible y recibe la oferta con el plazo real; el local ve «Sin repartidor» cuando nadie puede; la administración ve el equipo.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { abrirNavegador } from "./navegador.mjs";

function generarTotpLocal(secretoBase32) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secretoBase32.replace(/[^A-Z2-7]/gi, "").toUpperCase()) {
    const idx = alfabeto.indexOf(ch);
    if (idx >= 0) bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const key = Buffer.from(bytes);
  const paso = Math.floor(Date.now() / 30_000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") throw new Error("Ejecuta en el entorno de pruebas aislado.");
const motor = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const reglas = ["color-contrast", "button-name", "label", "link-name", "image-alt", "aria-required-attr", "aria-allowed-attr", "aria-valid-attr-value"];
async function axe(p) {
  await p.addScriptTag({ path: motor });
  return p.evaluate(async r => (await window.axe.run(document, { runOnly: { type: "rule", values: r } })).violations
    .map(v => ({ id: v.id, elementos: v.nodes.map(n => n.target).slice(0, 4) })), reglas);
}

test("029 · alta del repartidor, oferta con plazo, aceptación, alerta sin repartidor y vista de administración", { timeout: 300_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const informe = [];
  const telefono = async () => {
    const p = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 412, height: 915 }, locale: "es-PE" })).newPage();
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    return p;
  };
  const revisar = async (p, nombre) => informe.push({ pantalla: nombre, infracciones: await axe(p) });
  const pedir = async (c, direccion) => {
    await c.goto(new URL("/vitrina/polleria", base).href);
    await c.getByTestId("agregar-A-P02").click();
    await c.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const franjas = await (await c.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const ensayo = franjas.opciones.find(o => o.franja === "Ensayo local" && o.disponibles > 0);
    assert.ok(ensayo, "Hay franja de ensayo con cupo.");
    await c.getByLabel("Día de entrega").selectOption(ensayo.fecha);
    await c.getByLabel("Franja de entrega").selectOption("Ensayo local");
    await c.getByLabel("Dirección de entrega").fill(direccion);
    await c.getByTestId("revisar-carrito").click();
    await c.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await c.getByLabel("Contacto", { exact: true }).fill("966000029");
    await c.getByTestId("confirmar-pedido").click();
    return (await c.getByTestId("referencia-pedido").innerText()).trim();
  };
  try {
    // Despachador: alta de un repartidor ficticio desde el teléfono.
    const d = await telefono();
    await d.goto(new URL("/aliado", base).href);
    await d.getByLabel("Usuario", { exact: true }).fill("operador.local");
    await d.getByLabel("Contraseña", { exact: true }).fill("AliadoLocal-002!");
    await d.getByRole("button", { name: "Ingresar", exact: true }).click();
    await d.getByRole("heading", { name: "Despacho del operador" }).waitFor();
    const equipo = d.getByRole("region", { name: "Repartidores" });
    await equipo.getByRole("button", { name: "Dar de alta un repartidor" }).click();
    const alta = d.getByRole("form", { name: "Alta de repartidor" });
    await alta.getByLabel("Nombre y apellido").fill("Rocío Ficticia");
    await alta.getByLabel("Usuario").fill("rocio.e2e");
    await alta.getByLabel("Celular").fill("966200029");
    await alta.getByLabel("Placa").fill("E2E-029");
    await alta.getByLabel("Número de documento").fill("40002900");
    await alta.getByRole("button", { name: "Crear cuenta" }).click();
    const creada = equipo.getByRole("status").filter({ hasText: "Cuenta creada" });
    await creada.waitFor();
    const temporal = (await creada.locator("code").innerText()).trim();
    assert.match(temporal, /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
    const ficha = equipo.getByRole("listitem", { name: "Repartidor Rocío Ficticia" });
    await ficha.getByText("No disponible").waitFor();
    assert.equal(await d.getByText("40002900").count(), 0, "el documento completo no se muestra");
    await revisar(d, "/aliado · despacho con equipo");

    // Repartidor: entra con la clave temporal, crea la suya y se pone disponible.
    const r = await telefono();
    await r.goto(new URL("/aliado", base).href);
    await r.getByLabel("Usuario", { exact: true }).fill("rocio.e2e");
    await r.getByLabel("Contraseña", { exact: true }).fill(temporal);
    await r.getByRole("button", { name: "Ingresar", exact: true }).click();
    await r.getByRole("heading", { name: "Crea tu clave" }).waitFor();
    await revisar(r, "/aliado · crea tu clave");
    await r.getByLabel("Clave temporal").fill(temporal);
    await r.getByLabel("Clave nueva", { exact: true }).fill("Rocio-Ficticia-029");
    await r.getByLabel("Repite la clave nueva").fill("Rocio-Ficticia-029");
    await r.getByRole("button", { name: "Guardar clave" }).click();
    await r.getByRole("heading", { name: "Turno de reparto" }).waitFor();
    const disponible = r.getByRole("switch", { name: "Disponible para viajes" });
    await disponible.click();
    await r.getByText("Estás disponible: recibirás ofertas.").waitFor();

    // A1 (039): antes de completar requisitos, el portal muestra qué falta y un pedido no genera oferta.
    await r.getByTestId("requisitos-repartidor").waitFor();
    await r.getByTestId("banner-legal-repartidor").waitFor();
    const c = await telefono();
    const refPrev = await pedir(c, "Jr. Ficticio 029 prev");
    await r.waitForTimeout(1500);
    assert.equal(await r.getByRole("article", { name: "Oferta de viaje " + refPrev }).count(), 0, "sin requisitos completos no recibe oferta");
    // Despachador rechaza el viaje previo para no interferir con la prueba de oferta posterior.
    await d.getByRole("button", { name: "Actualizar turno" }).click();
    const resRech = await d.request.post(new URL("/api/v1/operador/viajes/" + refPrev, base).href, {
      data: { estado: "rechazado", intento: randomUUID(), motivo: "Prueba previa" },
    });
    assert.equal(resRech.status(), 200);

    // Sube los 5 documentos desde su portal.
    const imgDoc = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 120, g: 120, b: 120 } } }).png().toBuffer();
    for (const etiqueta of ["DNI", "Licencia", "SOAT", "Tarjeta de propiedad", "Foto de perfil"]) {
      await r.getByLabel("Subir " + etiqueta).setInputFiles({ name: `${etiqueta}.png`, mimeType: "image/png", buffer: imgDoc });
      await r.getByText(`Documento ${etiqueta} subido.`).waitFor();
    }

    // Admin con 2FA aprueba documentos y capacitación.
    const ctxAdm = await navegador.newContext({ baseURL: base.href });
    assert.equal((await ctxAdm.request.post("/api/v1/admin/sesion", { data: { login: "admin.ayp", password: "AdminLocal-003!" } })).status(), 200);
    const resIni2fa = await ctxAdm.request.post("/api/v1/admin/seguridad/2fa", { data: {} });
    assert.equal(resIni2fa.status(), 200);
    const { secreto } = await resIni2fa.json();
    const resConf2fa = await ctxAdm.request.post("/api/v1/admin/seguridad/2fa/confirmar", { data: { codigo: generarTotpLocal(secreto) } });
    assert.equal(resConf2fa.status(), 200);
    const { codigosRecuperacion } = await resConf2fa.json();
    const listaRep = await (await ctxAdm.request.get("/api/v1/admin/repartidores")).json();
    const rocio = listaRep.repartidores.find(x => x.usuario === "rocio.e2e");
    assert.ok(rocio, "rocio.e2e aparece en admin/repartidores");
    assert.equal((await ctxAdm.request.post(`/api/v1/admin/piloto/repartidores/${rocio.id}/revisar`, { data: { decision: "aprobado" } })).status(), 200);
    assert.equal((await ctxAdm.request.post(`/api/v1/admin/piloto/repartidores/${rocio.id}/capacitacion`, { data: { efectivo: true, seguridad: true, trato: true } })).status(), 200);
    await ctxAdm.close();

    // Repartidor acepta términos en su portal y actualiza turno.
    await r.getByRole("button", { name: "Aceptar términos" }).click();
    await r.getByText("Términos para repartidores aceptados.").waitFor();
    await r.getByRole("button", { name: "Actualizar turno" }).click();
    await r.getByTestId("requisitos-repartidor").waitFor({ state: "detached" });

    // Cliente pide: la oferta llega sola, con el plazo del servidor y sin datos del comprador.
    const ref = await pedir(c, "Jr. Ficticio 029");
    const oferta = r.getByRole("article", { name: "Oferta de viaje " + ref });
    await oferta.waitFor({ timeout: 20_000 });
    assert.match(await oferta.getByRole("timer").getAttribute("aria-label"), /^Responde en \d+ segundos$/);
    assert.equal(await oferta.getByText("966000029").count(), 0);
    await revisar(r, "/aliado · oferta al repartidor");
    if (process.env.QATU_EVIDENCIA_DIR) await r.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "029-oferta.png") });
    await oferta.getByRole("button", { name: "Aceptar viaje" }).click();
    await r.getByText("Aceptaste " + ref, { exact: false }).waitFor();
    const viaje = r.getByRole("article", { name: "Viaje " + ref });
    await viaje.waitFor();
    await viaje.getByText("966000029").waitFor();   // al aceptar ya ve el contacto

    // Despacho: el viaje figura con su repartidor y ella «En viaje».
    await d.getByRole("button", { name: "Actualizar turno" }).click();
    await d.getByRole("article", { name: "Viaje " + ref }).getByText("Rocío Ficticia").waitFor();
    await ficha.getByText("En viaje").waitFor({ timeout: 15_000 });

    // Segundo pedido con la única repartidora ocupada: el local ve «Sin repartidor».
    const ref2 = await pedir(c, "Jr. Ficticio 0292");
    const g = await telefono();
    await g.goto(new URL("/gestion", base).href);
    await g.getByLabel("Usuario", { exact: true }).fill("encargado.a");
    await g.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await g.getByRole("button", { name: "Ingresar", exact: true }).click();
    const tarjeta = g.getByRole("article", { name: "Pedido " + ref2 });
    await tarjeta.getByRole("alert").filter({ hasText: "Sin repartidor" }).waitFor();
    await revisar(g, "/gestion · sin repartidor");
    await d.getByRole("button", { name: "Actualizar turno" }).click();
    await d.getByRole("article", { name: "Viaje entrante " + ref2 }).getByText("Sin repartidor").waitFor();
    if (process.env.QATU_EVIDENCIA_DIR) await d.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "029-despacho.png"), fullPage: true });

    // Administración: el equipo con su estado y el alta auditada.
    const a = await telefono();
    await a.goto(new URL("/admin", base).href);
    await a.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await a.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await a.getByLabel("Código 2FA (si está activo)").fill(codigosRecuperacion[0]);
    await a.getByRole("button", { name: "Ingresar", exact: true }).click();
    await a.getByRole("heading", { name: "Resumen de hoy" }).waitFor();
    await a.getByRole("navigation").getByRole("button", { name: "Repartidores", exact: true }).click();
    await a.getByRole("heading", { name: "Repartidores", exact: true }).waitFor();
    await a.getByRole("row", { name: /Rocío Ficticia/ }).waitFor();
    await a.getByRole("alert").filter({ hasText: "sin repartidor" }).waitFor();
    await revisar(a, "/admin · repartidores");
    if (process.env.QATU_EVIDENCIA_DIR) await a.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "029-admin-repartidores.png"), fullPage: true });

    // 030 · El repartidor no cancela pedidos: no tiene «Informar incidencia». Antes del recojo puede soltar el viaje con un
    // motivo; el pedido sigue en pie y vuelve a la asignación. El aviso de ofertas push está en su pantalla (no se activa aquí:
    // suscribirse contactaría al servicio de avisos del navegador, que es externo).
    await r.getByRole("region", { name: "Avisos de ofertas" }).waitFor();
    assert.equal(await viaje.getByRole("button", { name: "Informar incidencia" }).count(), 0);
    await viaje.getByRole("button", { name: "Soltar viaje" }).click();
    const soltar = viaje.getByRole("form", { name: "Soltar " + ref });
    await soltar.getByLabel("Motivo").selectOption("moto_averiada");
    await revisar(r, "/aliado · soltar viaje");
    if (process.env.QATU_EVIDENCIA_DIR) await r.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "030-soltar.png") });
    await soltar.getByRole("button", { name: "Confirmar y soltar" }).click();
    await r.getByRole("article", { name: "Viaje " + ref }).waitFor({ state: "detached" });
    // El pedido no se canceló: en el local sigue en pie, buscando repartidor (Rocío ya no lo recibe).
    await g.reload();
    await g.getByRole("article", { name: "Pedido " + ref }).getByText(/Sin repartidor|Buscando otro repartidor/).first().waitFor();
    // Cierre: el despachador ve el viaje soltado y luego la da de baja con motivo; así las pruebas que siguen en la misma
    // base ven un operador sin equipo, como antes de 029.
    await d.reload();
    await d.getByRole("heading", { name: "Despacho del operador" }).waitFor();
    const fichaFinal = d.getByRole("region", { name: "Repartidores" }).getByRole("listitem", { name: "Repartidor Rocío Ficticia" });
    await fichaFinal.getByRole("group", { name: "Indicadores de Rocío Ficticia" }).or(fichaFinal.getByText("Soltados hoy")).first().waitFor();
    assert.match(await fichaFinal.innerText(), /Soltados hoy\s*1/);
    await d.getByRole("region", { name: "Liquidación del operador" }).or(d.getByRole("heading", { name: /Liquidación del operador/ })).first().waitFor();
    await d.getByRole("button", { name: "Cambiar reglas" }).click();
    await d.getByRole("form", { name: "Cambiar reglas del operador" }).getByLabel("Segundos para responder").waitFor();
    await revisar(d, "/aliado · reglas y liquidación del operador");
    if (process.env.QATU_EVIDENCIA_DIR) await d.screenshot({ path: join(process.env.QATU_EVIDENCIA_DIR, "030-despacho.png"), fullPage: true });
    await d.getByRole("button", { name: "Cancelar" }).last().click();
    await fichaFinal.getByRole("button", { name: "Dar de baja" }).click();
    await fichaFinal.getByLabel("Motivo").fill("Fin de la prueba");
    await fichaFinal.getByRole("button", { name: "Confirmar baja" }).click();
    await d.getByRole("group").filter({ hasText: "De baja (1)" }).or(d.getByText("De baja (1)")).first().waitFor();
    assert.equal(await d.getByText("966200029").count(), 0, "la baja borra el celular");

    if (process.env.QATU_EVIDENCIA_DIR) await writeFile(join(process.env.QATU_EVIDENCIA_DIR, "accesibilidad-repartidores.json"), JSON.stringify(informe, null, 2));
    assert.deepEqual(informe.filter(i => i.infracciones.length), [], "Consultar accesibilidad-repartidores.json.");
    assert.deepEqual(errores, []);
  } finally { await navegador.close(); }
});
