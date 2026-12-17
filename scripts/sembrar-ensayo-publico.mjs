// 040 C.2 · Siembra 8 comercios inventados y 3 repartidores de prueba por la vía real.
// Uso: node --env-file=.env.local scripts/sembrar-ensayo-publico.mjs [--base-remota]
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import sharp from "sharp";
import { opcionesConexionPg, resolverConexionScript } from "./db.mjs";

const COMERCIOS_INVENTADOS = [
  {
    slug: "brasas-de-quinua-prueba",
    nombre: "Brasas de Quinua (prueba)",
    categoria: "polleria",
    vertical: "restaurantes",
    cocina: "pollo-a-la-brasa",
    direccion: "Jr. 28 de Julio 140, Huamanga",
    lat: -13.1592,
    lng: -74.2241,
    platos: [
      ["1/4 Pollo a la brasa con papas", 1800], ["1/2 Pollo a la brasa", 3400], ["Pollo entero familiar", 6200],
      ["Mostrito clásico", 2000], ["Alitas BBQ 6 und", 1900], ["Salchipapa especial", 1500],
      ["Pechuga a la plancha", 2200], ["Anticucho de corazón", 1800], ["Porción de papas fritas", 800],
      ["Chicha morada 1 L", 900],
    ],
  },
  {
    slug: "caldos-huamanguinos-prueba",
    nombre: "Caldos Huamanguinos (prueba)",
    categoria: "caldos",
    vertical: "restaurantes",
    cocina: "ayacuchana",
    direccion: "Jr. Asamblea 215, Huamanga",
    lat: -13.1581,
    lng: -74.2254,
    platos: [
      ["Caldo de gallina especial", 1600], ["Patasca ayacuchana", 1700], ["Caldo de cabeza", 1500],
      ["Caldo de mote", 1300], ["Mondongo huamanguino", 1800], ["Sopa criolla", 1200],
      ["Aguadito de pollo", 1400], ["Tamal ayacuchano", 600], ["Café pasado", 500],
      ["Emoliente tibio", 450],
    ],
  },
  {
    slug: "horno-wari-prueba",
    nombre: "Horno Wari (prueba)",
    categoria: "pizzeria",
    vertical: "restaurantes",
    cocina: "pizza",
    direccion: "Jr. Grau 310, Huamanga",
    lat: -13.1604,
    lng: -74.2228,
    platos: [
      ["Pizza Americana familiar", 3500], ["Pizza Pepperoni mediana", 2800], ["Pizza Hawaiana mediana", 2900],
      ["Pizza Wari suprema", 3800], ["Lasagna de carne", 2400], ["Fettuccine Alfredo", 2300],
      ["Pan al ajo 6 und", 900], ["Calzone mixto", 2100], ["Ensalada César", 1600],
      ["Limonada frozen", 800],
    ],
  },
  {
    slug: "jugos-retablo-prueba",
    nombre: "Jugos Retablo (prueba)",
    categoria: "jugueria",
    vertical: "restaurantes",
    cocina: "saludable",
    direccion: "Portal Constitución 45, Huamanga",
    lat: -13.1601,
    lng: -74.2256,
    platos: [
      ["Jugo surtido 500 ml", 800], ["Jugo especial con leche", 1000], ["Jugo de fresa con leche", 1100],
      ["Jugo de papaya", 700], ["Extracto verde detox", 1100], ["Sandwich de palta", 700],
      ["Triple clásico", 900], ["Ensalada de frutas", 1200], ["Pan con pollo", 950],
      ["Batido de lúcuma", 1200],
    ],
  },
  {
    slug: "panaderia-mollepata-prueba",
    nombre: "Panadería Mollepata (prueba)",
    categoria: "panaderia",
    vertical: "pasteleria",
    cocina: "postres",
    direccion: "Av. Mariscal Cáceres 420, Huamanga",
    lat: -13.1575,
    lng: -74.2215,
    platos: [
      ["Pan chapla x 6", 500], ["Wawa dulce artesanal", 1200], ["Empanada de carne", 600],
      ["Empanada de queso", 600], ["Torta tres leches porción", 1100], ["Keke de naranja", 800],
      ["Alfajor de maicena x 3", 750], ["Croissant mantequilla", 650], ["Baguette rústico", 550],
      ["Chocolate caliente", 700],
    ],
  },
  {
    slug: "chicharrones-yanama-prueba",
    nombre: "Chicharrones Yanama (prueba)",
    categoria: "chicharroneria",
    vertical: "restaurantes",
    cocina: "ayacuchana",
    direccion: "Jr. Bellido 188, Huamanga",
    lat: -13.1618,
    lng: -74.2248,
    platos: [
      ["Chicharrón de chancho personal", 2400], ["Chicharrón familiar 500 g", 4800], ["Puca picante con chicharrón", 2200],
      ["Cuy chactado entero", 3600], ["Qapchi con papa nativa", 1400], ["Adobo ayacuchano", 2100],
      ["Pan con chicharrón", 1500], ["Camote frito extra", 600], ["Zarza criolla", 400],
      ["Chicha de jora 500 ml", 600],
    ],
  },
  {
    slug: "bodega-chanka-prueba",
    nombre: "Bodega Chanka (prueba)",
    categoria: "minimarket",
    vertical: "bodegas",
    cocina: "saludable",
    direccion: "Jr. Garcilaso 260, Huamanga",
    lat: -13.1566,
    lng: -74.2262,
    platos: [
      ["Agua mineral 2.5 L", 500], ["Gaseosa 1.5 L", 850], ["Arroz superior 1 kg", 520],
      ["Azúcar rubia 1 kg", 480], ["Aceite vegetal 900 ml", 950], ["Leche evaporada tarro", 450],
      ["Huevos x 12", 900], ["Fideos tallarín 500 g", 380], ["Atún en filete", 650],
      ["Galletas integrales pack", 550],
    ],
  },
  {
    slug: "menu-san-cristobal-prueba",
    nombre: "Menú San Cristóbal (prueba)",
    categoria: "menu",
    vertical: "restaurantes",
    cocina: "ayacuchana",
    direccion: "Jr. Callao 155, Huamanga",
    lat: -13.1598,
    lng: -74.2271,
    platos: [
      ["Menú ejecutivo del día", 1300], ["Lomo saltado casero", 1900], ["Arroz con pollo", 1600],
      ["Seco a la norteña", 1700], ["Tallarines rojos con pollo", 1500], ["Ají de gallina", 1700],
      ["Escabeche de pollo", 1600], ["Causa rellena", 1200], ["Arroz chaufa de pollo", 1600],
      ["Refresco de maracuyá 500 ml", 500],
    ],
  },
];

async function generarImagenPlano(rutaArchivo, titulo, color) {
  const safe = titulo.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/><text x="200" y="155" font-size="24" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#ffffff">${safe.slice(0, 26)}</text></svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(rutaArchivo);
}

export async function sembrarEnsayoPublico(pool) {
  const imgDir = resolve("public/imagenes/ensayo-publico");
  mkdirSync(imgDir, { recursive: true });

  const { rows: [op] } = await pool.query("SELECT id FROM delivery_carriers LIMIT 1");
  let carrierId = op?.id;
  if (!carrierId) {
    carrierId = "ALIADO-PRUEBA";
    await pool.query(
      `INSERT INTO delivery_carriers(id, login, password_hash, active) VALUES($1, 'aliado.prueba', 'prueba-hash-no-login', true) ON CONFLICT DO NOTHING`,
      [carrierId],
    );
    await pool.query(
      `INSERT INTO delivery_rules(carrier_id, zone, slot, cutoff, capacity, fee_cents, carrier_cents) VALUES($1, 'Centro', '12:00-14:00', '14:00', 10, 500, 400) ON CONFLICT DO NOTHING`,
      [carrierId],
    );
  }

  const creados = [];
  for (let i = 0; i < COMERCIOS_INVENTADOS.length; i++) {
    const c = COMERCIOS_INVENTADOS[i];
    const id = `PRUEBA-${i + 1}`;
    const branchId = `PRUEBA-S${i + 1}`;
    const imgRel = `/imagenes/ensayo-publico/${c.slug}.webp`;
    await generarImagenPlano(resolve("public", imgRel.slice(1)), c.nombre, "#9e1c3f");

    await pool.query(
      `INSERT INTO merchants(id, slug, name, domain, design, category, vertical, cuisines, cover_image, published, demo, es_prueba, plan, rate_bps, prep_minutes, min_order_cents)
       VALUES($1, $2, $3, $4, 'claro', $5, $6, $7, $8, true, false, true, 'basico', 1000, 15, 1000)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, published=true, es_prueba=true, cover_image=EXCLUDED.cover_image`,
      [id, c.slug, c.nombre, `${c.slug}.prueba.local`, c.categoria, c.vertical, [c.cocina], imgRel],
    );
    await pool.query(
      `INSERT INTO branches(id, merchant_id, name, address, city, lat, lng, payment_methods, direct_entry_token, market_entry_token)
       VALUES($1, $2, 'Sede Principal', $3, 'huamanga', $4, $5, ARRAY['efectivo','yape','plin'], $6, $7)
       ON CONFLICT (id) DO UPDATE SET address=EXCLUDED.address, lat=EXCLUDED.lat, lng=EXCLUDED.lng`,
      [branchId, id, c.direccion, c.lat, c.lng, randomBytes(16).toString("hex"), randomBytes(16).toString("hex")],
    );
    await pool.query(
      `INSERT INTO delivery_branches(carrier_id, branch_id) VALUES($1, $2) ON CONFLICT DO NOTHING`,
      [carrierId, branchId],
    );

    for (let j = 0; j < c.platos.length; j++) {
      const [nombrePlato, precio] = c.platos[j];
      const prodId = `${branchId}-P${j + 1}`;
      await pool.query(
        `INSERT INTO products(id, branch_id, name, price_cents, available, aisle)
         VALUES($1, $2, $3, $4, true, $5)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, price_cents=EXCLUDED.price_cents, available=true`,
        [prodId, branchId, nombrePlato, precio, c.categoria],
      );
    }
    creados.push(c.slug);
  }

  // 3 repartidores de prueba con documentos generados "MUESTRA"
  const docMuestra = await sharp(
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#eee"/><text x="160" y="105" font-size="32" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#b00">MUESTRA</text></svg>'),
  ).webp({ quality: 80 }).toBuffer();
  writeFileSync(resolve(imgDir, "doc-muestra.webp"), docMuestra);

  const repartidores = ["rep.prueba.1", "rep.prueba.2", "rep.prueba.3"];
  for (let i = 0; i < repartidores.length; i++) {
    const rid = `REP-PRUEBA-${i + 1}`;
    await pool.query(
      `INSERT INTO delivery_riders(id, carrier_id, name, login, password_hash, phone, vehicle, status, docs_status, training_completed, es_prueba)
       VALUES($1, $2, $3, $4, 'prueba-hash-no-login', $5, 'moto', 'activo', 'aprobado', true, true)
       ON CONFLICT (id) DO UPDATE SET status='activo', docs_status='aprobado', training_completed=true, es_prueba=true`,
      [rid, carrierId, `Repartidor Prueba ${i + 1}`, repartidores[i], `99900010${i + 1}`],
    );
  }

  return { comercios: creados.length, repartidores: repartidores.length };
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (esPrincipal) {
  const conn = resolverConexionScript(process.argv.slice(2));
  const pool = new pg.Pool(opcionesConexionPg(conn.url));
  try {
    const res = await sembrarEnsayoPublico(pool);
    console.log(JSON.stringify({ ok: true, ...res }));
  } finally {
    await pool.end();
  }
}
