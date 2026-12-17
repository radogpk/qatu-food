import assert from "node:assert/strict";
import test from "node:test";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}

const esperadas = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=(self), payment=(), usb=()",
};

test("025 · AC-01 páginas y API llevan las cabeceras de seguridad y no anuncian el servidor", async () => {
  for (const ruta of ["/", "/tienda/polleria", "/vitrina/polleria", "/gestion", "/admin", "/api/v1/ciudades"]) {
    const r = await fetch(new URL(ruta, base), { redirect: "manual" });
    assert.ok(r.status < 500, `${ruta} respondió ${r.status}`);
    for (const [nombre, valor] of Object.entries(esperadas)) assert.equal(r.headers.get(nombre), valor, `${ruta} · ${nombre}`);
    assert.equal(r.headers.get("x-powered-by"), null, `${ruta} · x-powered-by`);
  }
});
