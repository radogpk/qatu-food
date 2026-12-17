import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, resumeCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { obtenerComercio } = await import("../../src/catalogo/catalogo.ts");
const { getPool } = await import("../../src/lib/db.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
resolver.deregister();

let base;
let duenoA, encargadoA, cocinaA, duenoB;

async function llamarGestion(url, method = "GET", cookie = "", datos) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (datos) headers.set("content-type", "application/json");
  const request = new NextRequest("http://localhost/api/v1/gestion/" + url, {
    method, headers, body: datos ? JSON.stringify(datos) : undefined,
  });
  const respuesta = await gestion[method](request, { params: Promise.resolve({ ruta: url.split("?")[0].split("/") }) });
  return { status: respuesta.status, body: await respuesta.json(), respuesta };
}

async function login(usuario) {
  const { respuesta, status } = await llamarGestion("sesion", "POST", "", { login: usuario, password: "SoloLocal-001!" });
  assert.equal(status, 200);
  return respuesta.headers.get("set-cookie").split(";")[0];
}

const gruposBase = () => [
  {
    id: "tamano",
    nombre: "Tamaño",
    min: 1,
    max: 1,
    opciones: [
      { id: "regular", nombre: "Regular", deltaCentimos: 0, disponible: true },
      { id: "grande", nombre: "Grande", deltaCentimos: 400, disponible: true },
    ],
  },
  {
    id: "adicionales",
    nombre: "Adicionales",
    min: 0,
    max: 2,
    opciones: [
      { id: "salsa", nombre: "Salsa", deltaCentimos: 100, disponible: true },
      { id: "queso", nombre: "Queso", deltaCentimos: 200, disponible: true },
    ],
  },
];

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  [duenoA, encargadoA, cocinaA, duenoB] = await Promise.all(["dueno.a", "encargado.a", "cocina.a", "dueno.b"].map(login));
});

after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("008 AC-01 · configuración de grupos con límites, concurrencia, idempotencia y permisos", async () => {
  // Cocina no puede gestionar productos ni grupos; B no toca sede A.
  assert.equal((await llamarGestion("productos", "POST", cocinaA, {
    nombre: "Hamburguesa", precioCentimos: 1800, disponible: true, imagen: null, intento: randomUUID(), gruposOpciones: gruposBase(),
  })).status, 403);
  assert.equal((await llamarGestion("productos/A-P01", "PATCH", duenoB, {
    gruposOpciones: gruposBase(), versionEsperada: 1,
  })).status, 404);

  // Reglas de límites y recargos inválidos.
  const baseInvalida = { nombre: "Hamburguesa", precioCentimos: 1800, disponible: true, imagen: null };
  assert.equal((await llamarGestion("productos", "POST", encargadoA, {
    ...baseInvalida, intento: randomUUID(),
    gruposOpciones: [{ nombre: "Tamaño", min: 2, max: 1, opciones: [{ nombre: "A", deltaCentimos: 0, disponible: true }, { nombre: "B", deltaCentimos: 100, disponible: true }] }],
  })).status, 400);
  assert.equal((await llamarGestion("productos", "POST", encargadoA, {
    ...baseInvalida, intento: randomUUID(),
    gruposOpciones: [{ nombre: "Tamaño", min: 1, max: 1, opciones: [{ nombre: "Regular", deltaCentimos: -100, disponible: true }] }],
  })).status, 400);
  assert.equal((await llamarGestion("productos", "POST", encargadoA, {
    ...baseInvalida, intento: randomUUID(),
    gruposOpciones: [{ nombre: "Tamaño", min: 1, max: 3, opciones: [{ nombre: "Regular", deltaCentimos: 0, disponible: true }] }],
  })).status, 400);
  assert.equal((await llamarGestion("productos", "POST", encargadoA, {
    ...baseInvalida, intento: randomUUID(),
    gruposOpciones: [{ nombre: "Tamaño", min: 1, max: 1, opciones: [{ nombre: "Regular", deltaCentimos: 0, disponible: false }] }],
  })).status, 400);

  // Alta válida idempotente y control optimista de versiones.
  const alta = {
    nombre: "Pizza artesanal", precioCentimos: 2200, disponible: true, imagen: null,
    intento: randomUUID(), gruposOpciones: gruposBase(),
  };
  const [primera, repetida] = await Promise.all([
    llamarGestion("productos", "POST", encargadoA, alta),
    llamarGestion("productos", "POST", duenoA, alta),
  ]);
  assert.equal(primera.status, 200);
  assert.deepEqual(repetida.body, primera.body);
  assert.equal(primera.body.version, 1);
  assert.equal(primera.body.gruposOpciones.length, 2);

  const conflictoIntento = await llamarGestion("productos", "POST", duenoA, {
    ...alta, gruposOpciones: [{ nombre: "Solo tamaño", min: 1, max: 1, opciones: [{ nombre: "Único", deltaCentimos: 0, disponible: true }] }],
  });
  assert.equal(conflictoIntento.status, 409);

  const carrera = await Promise.all([
    llamarGestion(`productos/${primera.body.id}`, "PATCH", encargadoA, { precioCentimos: 2300, versionEsperada: 1 }),
    llamarGestion(`productos/${primera.body.id}`, "PATCH", duenoA, { precioCentimos: 2400, versionEsperada: 1 }),
  ]);
  assert.deepEqual(carrera.map(r => r.status).sort(), [200, 409]);

  // No permite reactivar producto si su grupo obligatorio no tiene opciones disponibles.
  const grupoSinStock = [{ id: "tamano", nombre: "Tamaño", min: 1, max: 1, opciones: [{ id: "regular", nombre: "Regular", deltaCentimos: 0, disponible: false }] }];
  const pausado = await llamarGestion(`productos/${primera.body.id}`, "PATCH", encargadoA, {
    disponible: false, gruposOpciones: grupoSinStock, versionEsperada: 2,
  });
  assert.equal(pausado.status, 200);
  assert.equal((await llamarGestion(`productos/${primera.body.id}`, "PATCH", encargadoA, {
    disponible: true, versionEsperada: 3,
  })).status, 400);

  // Deja el catálogo de B aislado y sin contaminación.
  assert.deepEqual((await obtenerComercio("pizzeria", "B1")).productos.map(p => p.optionGroups), [[], []]);
});

test("008 AC-02, AC-03 y AC-04 · múltiples variantes del mismo plato, validación en servidor, inmutabilidad y cocina", async () => {
  const creado = await llamarGestion("productos", "POST", encargadoA, {
    nombre: "Combo brasa configurable", precioCentimos: 2000, disponible: true, imagen: null,
    intento: randomUUID(), gruposOpciones: gruposBase(),
  });
  assert.equal(creado.status, 200);
  const plato = creado.body;

  const catalogo = await obtenerComercio("polleria", "A1");
  const publicado = catalogo.productos.find(p => p.id === plato.id);
  assert.equal(publicado.optionGroups.length, 2);
  assert.equal(catalogo.productos.find(p => p.id === "A-P01").optionGroups.length, 0);

  const tokens = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const carrito = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });

  // Falta selección obligatoria.
  await assert.rejects(
    reviewCart(base.pool, { cartToken: carrito.cartToken, items: [{ productId: plato.id, quantity: 1, options: [] }] }),
    { code: "OPCIONES_INVALIDAS", status: 400 },
  );
  // Repetir opción dentro del grupo o exceder máximo.
  await assert.rejects(
    reviewCart(base.pool, {
      cartToken: carrito.cartToken,
      items: [{
        productId: plato.id, quantity: 1,
        options: [
          { grupoId: "tamano", opcionIds: ["regular"] },
          { grupoId: "adicionales", opcionIds: ["salsa", "salsa"] },
        ],
      }],
    }),
    { code: "OPCIONES_INVALIDAS", status: 400 },
  );

  // Dos variantes distintas del mismo plato + un producto simple sin opciones.
  const rev = await reviewCart(base.pool, {
    cartToken: carrito.cartToken,
    items: [
      { productId: plato.id, quantity: 1, options: [{ grupoId: "tamano", opcionIds: ["regular"] }] },
      {
        productId: plato.id, quantity: 2,
        options: [
          { grupoId: "tamano", opcionIds: ["grande"] },
          { grupoId: "adicionales", opcionIds: ["queso"] },
        ],
      },
      { productId: "A-P01", quantity: 1 },
    ],
  });
  assert.equal(rev.items.length, 3);
  assert.equal(rev.items[0].unitCents, 2000);
  assert.equal(rev.items[0].name, "Combo brasa configurable (Tamaño: Regular)");
  assert.equal(rev.items[1].unitCents, 2600);
  assert.equal(rev.items[1].name, "Combo brasa configurable (Tamaño: Grande · Adicionales: Queso)");
  assert.equal(rev.items[2].unitCents, 4000);
  // 2000 + 2*2600 + 4000 = 11200
  assert.equal(rev.totalCents, 11200);

  // Continuar en vitrina conserva todas las líneas y origen directo.
  const reanudado = await resumeCart(base.pool, carrito.cartToken);
  assert.equal(reanudado.origin, "directo");
  assert.equal(reanudado.items.length, 3);
  assert.deepEqual(reanudado.items[1].options, [
    { grupoId: "adicionales", opcionIds: ["queso"] },
    { grupoId: "tamano", opcionIds: ["grande"] },
  ]);

  const intentoConfirm = randomUUID();
  const confirmado = await confirmOrder(base.pool, {
    cartToken: carrito.cartToken, revision: rev.revision, intento: intentoConfirm,
    nombre: "Rosa Paredes", contacto: "966000111",
  });
  assert.equal(confirmado.totalCents, 11200);

  // Segundo carrito abierto antes de cambios en recargo/stock.
  const carritoAbierto = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const revAbierta1 = await reviewCart(base.pool, {
    cartToken: carritoAbierto.cartToken,
    items: [{
      productId: plato.id, quantity: 1,
      options: [
        { grupoId: "tamano", opcionIds: ["grande"] },
        { grupoId: "adicionales", opcionIds: ["queso"] },
      ],
    }],
  });

  // Cambio de recargo bloquea carrito abierto con PRECIO_CAMBIO, pero conserva pedido ya confirmado.
  const edicionPrecio = await llamarGestion(`productos/${plato.id}`, "PATCH", encargadoA, {
    versionEsperada: plato.version,
    gruposOpciones: [
      { id: "tamano", nombre: "Tamaño", min: 1, max: 1, opciones: [{ id: "regular", nombre: "Regular", deltaCentimos: 0, disponible: true }, { id: "grande", nombre: "Grande", deltaCentimos: 700, disponible: true }] },
      gruposBase()[1],
    ],
  });
  assert.equal(edicionPrecio.status, 200);

  await assert.rejects(
    confirmOrder(base.pool, {
      cartToken: carritoAbierto.cartToken, revision: revAbierta1.revision, intento: randomUUID(),
      nombre: "Segundo", contacto: "966000222",
    }),
    err => err.code === "PRECIO_CAMBIO" && err.status === 409 && err.detail.items[0].unitCents === 2900,
  );

  const revAbierta2 = await reviewCart(base.pool, {
    cartToken: carritoAbierto.cartToken,
    items: [{
      productId: plato.id, quantity: 1,
      options: [
        { grupoId: "tamano", opcionIds: ["grande"] },
        { grupoId: "adicionales", opcionIds: ["queso"] },
      ],
    }],
  });

  // Deshabilitar la opción elegida bloquea la confirmación con AGOTADO.
  const edicionAgotada = await llamarGestion(`productos/${plato.id}`, "PATCH", encargadoA, {
    versionEsperada: edicionPrecio.body.version,
    gruposOpciones: [
      edicionPrecio.body.gruposOpciones[0],
      {
        id: "adicionales", nombre: "Adicionales", min: 0, max: 2,
        opciones: [
          { id: "salsa", nombre: "Salsa", deltaCentimos: 100, disponible: true },
          { id: "queso", nombre: "Queso", deltaCentimos: 200, disponible: false },
        ],
      },
    ],
  });
  assert.equal(edicionAgotada.status, 200);

  await assert.rejects(
    confirmOrder(base.pool, {
      cartToken: carritoAbierto.cartToken, revision: revAbierta2.revision, intento: randomUUID(),
      nombre: "Segundo", contacto: "966000222",
    }),
    { code: "AGOTADO", status: 409 },
  );

  // El primer pedido confirmado y su reintento conservan sus importes, nombres y detalle congelado.
  const reintentoConfirm = await confirmOrder(base.pool, {
    cartToken: carrito.cartToken, revision: rev.revision, intento: intentoConfirm,
    nombre: "Rosa Paredes", contacto: "966000111",
  });
  assert.equal(reintentoConfirm.totalCents, 11200);
  const seguimiento = await trackOrder(base.pool, confirmado.trackingToken);
  assert.equal(seguimiento.totalCents, 11200);
  assert.equal(seguimiento.items.length, 3);
  const grandeConfirmada = seguimiento.items.find(i => i.unitCents === 2600);
  assert.equal(grandeConfirmada.name, "Combo brasa configurable (Tamaño: Grande · Adicionales: Queso)");
  assert.equal(grandeConfirmada.selectedOptions.length, 2);

  // Cocina ve los nombres con variantes para preparar sin datos financieros; encargado ve todo.
  const vistaCocina = await llamarGestion(`pedidos/${confirmado.reference}`, "GET", cocinaA);
  assert.equal(vistaCocina.status, 200);
  assert.deepEqual(Object.keys(vistaCocina.body).sort(), ["estado", "estadoReparto", "fecha", "modo", "productos", "referencia", "sede"]);
  assert.ok(vistaCocina.body.productos.some(p => p.nombre === "Combo brasa configurable (Tamaño: Grande · Adicionales: Queso)" && p.cantidad === 2));

  const vistaEncargado = await llamarGestion(`pedidos/${confirmado.reference}`, "GET", encargadoA);
  assert.equal(vistaEncargado.status, 200);
  assert.equal(vistaEncargado.body.totalCentimos, 11200);
  assert.equal(vistaEncargado.body.origen, "directo");
});
