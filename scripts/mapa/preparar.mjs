import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ENTRADA = "datos/mapa/huamanga-osm.json";
const SALIDA_GRAFO = "datos/mapa/grafo.json";
const SALIDA_INDICE = "datos/mapa/indice.json";
const SALIDA_TESELAS = "datos/mapa/teselas";
const SALIDA_MANIFIESTO = "datos/mapa/manifiesto.json";

const BBOX = { sur: -13.20, oeste: -74.26, norte: -13.12, este: -74.17 };
const ZOOMS = [13, 14, 15, 16, 17];

const VELOCIDAD_KMH = {
  motorway: 40, motorway_link: 35, trunk: 38, trunk_link: 32,
  primary: 35, primary_link: 30, secondary: 30, secondary_link: 25,
  tertiary: 25, tertiary_link: 22, unclassified: 20, residential: 20,
  road: 20, living_street: 15, service: 15, track: 12,
};
const EXCLUIDOS = new Set([
  "footway", "steps", "path", "pedestrian", "cycleway", "bridleway",
  "corridor", "proposed", "construction", "raceway", "platform",
]);

function haversineM(a, b) {
  const rad = g => g * Math.PI / 180;
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function r6(n) { return Math.round(n * 1e6) / 1e6; }
function normalizar(s) { return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim(); }
function escaparXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Proyección Web Mercator (EPSG:3857) en coordenadas de tesela
function lonAX(lon, z) { return ((lon + 180) / 360) * (1 << z); }
function latAY(lat, z) {
  const r = lat * Math.PI / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * (1 << z);
}
function teselaABbox(z, x, y) {
  const n = 1 << z;
  const oeste = (x / n) * 360 - 180;
  const este = ((x + 1) / n) * 360 - 180;
  const latN = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180 / Math.PI;
  const latS = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180 / Math.PI;
  return { sur: latS, oeste, norte: latN, este };
}

console.log("Leyendo", ENTRADA, "...");
const crudo = await readFile(ENTRADA);
const shaEntrada = createHash("sha256").update(crudo).digest("hex");
const osm = JSON.parse(crudo.toString("utf8"));

const nodosOsm = new Map();
const vias = [];
const puntosNombrados = [];

for (const el of osm.elements) {
  if (el.type === "node") {
    nodosOsm.set(el.id, [r6(el.lat), r6(el.lon)]);
    if (el.tags?.name) puntosNombrados.push(el);
  } else if (el.type === "way" && Array.isArray(el.nodes) && el.nodes.length >= 2) {
    vias.push(el);
  }
}

// ── 1. Grafo de calles transitables en motocicleta ──────────────────────────────────────────────
const viasMoto = [];
const conteoNodos = new Map();

for (const w of vias) {
  const hw = w.tags?.highway;
  if (!hw || EXCLUIDOS.has(hw) || !(hw in VELOCIDAD_KMH)) continue;
  const pts = w.nodes.map(id => nodosOsm.get(id)).filter(Boolean);
  if (pts.length < 2) continue;
  viasMoto.push(w);
  for (let i = 0; i < w.nodes.length; i++) {
    const id = w.nodes[i];
    if (!nodosOsm.has(id)) continue;
    // Extremos siempre cuentan como vértices de intersección para no fusionar más allá del fin de vía
    const inc = (i === 0 || i === w.nodes.length - 1) ? 2 : 1;
    conteoNodos.set(id, (conteoNodos.get(id) ?? 0) + inc);
  }
}

// Construir segmentos compactados entre intersecciones/extremos
const verticesId = new Map(); // osmNodeId -> idx
const verticesCoord = [];     // [lat, lng]
const aristasBrutas = [];     // { u, v, distM, tiempoS, dir: 0(ambos)|1(u->v)|-1(v->u), geom }

function idxVertice(osmId) {
  let idx = verticesId.get(osmId);
  if (idx === undefined) {
    idx = verticesCoord.length;
    verticesId.set(osmId, idx);
    verticesCoord.push(nodosOsm.get(osmId));
  }
  return idx;
}

for (const w of viasMoto) {
  const hw = w.tags.highway;
  const velMs = (VELOCIDAD_KMH[hw] ?? 20) / 3.6;
  const oneway = w.tags.oneway;
  const esRoundabout = w.tags.junction === "roundabout";
  let dir = 0;
  if (oneway === "yes" || oneway === "1" || oneway === "true" || hw === "motorway" || esRoundabout) dir = 1;
  else if (oneway === "-1" || oneway === "reverse") dir = -1;

  const ids = w.nodes.filter(id => nodosOsm.has(id));
  if (ids.length < 2) continue;

  let inicio = 0;
  for (let i = 1; i < ids.length; i++) {
    const esCorte = i === ids.length - 1 || (conteoNodos.get(ids[i]) ?? 0) > 1;
    if (!esCorte) continue;
    const tramoIds = ids.slice(inicio, i + 1);
    const geom = tramoIds.map(id => nodosOsm.get(id));
    let distM = 0;
    for (let k = 1; k < geom.length; k++) distM += haversineM(geom[k - 1], geom[k]);
    if (distM > 0.1) {
      const u = idxVertice(tramoIds[0]);
      const v = idxVertice(tramoIds[tramoIds.length - 1]);
      aristasBrutas.push({ u, v, distM: Math.round(distM * 10) / 10, tiempoS: Math.round((distM / velMs) * 10) / 10, dir, geom });
    }
    inicio = i;
  }
}

// Conservar solo la componente conexa principal (débilmente conexa) para evitar islas desconectadas
const adjNoDir = Array.from({ length: verticesCoord.length }, () => []);
for (const a of aristasBrutas) {
  adjNoDir[a.u].push(a.v);
  adjNoDir[a.v].push(a.u);
}
const visitado = new Uint8Array(verticesCoord.length);
let mejorComp = [];
for (let i = 0; i < verticesCoord.length; i++) {
  if (visitado[i]) continue;
  const cola = [i];
  visitado[i] = 1;
  for (let q = 0; q < cola.length; q++) {
    for (const nb of adjNoDir[cola[q]]) {
      if (!visitado[nb]) { visitado[nb] = 1; cola.push(nb); }
    }
  }
  if (cola.length > mejorComp.length) mejorComp = cola;
}
const enComp = new Set(mejorComp);
const nuevoIdx = new Map();
const nodosFinal = [];
const compOrdenada = [...mejorComp].sort((a, b) => a - b);
for (const viejo of compOrdenada) {
  nuevoIdx.set(viejo, nodosFinal.length);
  nodosFinal.push(verticesCoord[viejo]);
}
const aristasFinal = [];
for (const a of aristasBrutas) {
  if (!enComp.has(a.u) || !enComp.has(a.v)) continue;
  aristasFinal.push([nuevoIdx.get(a.u), nuevoIdx.get(a.v), a.distM, a.tiempoS, a.dir, a.geom]);
}

const grafoJson = JSON.stringify({
  version: 1,
  bbox: BBOX,
  nodos: nodosFinal,
  aristas: aristasFinal,
});
await writeFile(SALIDA_GRAFO, grafoJson, "utf8");
const shaGrafo = createHash("sha256").update(grafoJson).digest("hex");
console.log(`Grafo generado: ${nodosFinal.length} nodos, ${aristasFinal.length} aristas (${(grafoJson.length / 1024 / 1024).toFixed(2)} MB)`);

// ── 2. Índice de búsqueda local (calles, plazas, mercados, iglesias, universidades) ─────────────
const indiceMap = new Map();
function agregarIndice(nombre, tipo, lat, lng, alias = "") {
  const limpio = String(nombre).trim();
  if (limpio.length < 2) return;
  const clave = `${normalizar(limpio)}|${tipo}`;
  if (indiceMap.has(clave)) return;
  indiceMap.set(clave, {
    n: limpio,
    ...(alias ? { a: alias } : {}),
    t: tipo,
    lat: r6(lat),
    lng: r6(lng),
  });
}

function tipoElemento(tags) {
  if (tags.highway) return "calle";
  if (tags.amenity === "marketplace" || /mercado/i.test(tags.name ?? "")) return "mercado";
  if (tags.amenity === "university" || tags.amenity === "college" || /universidad/i.test(tags.name ?? "")) return "universidad";
  if (tags.amenity === "place_of_worship" || /iglesia|catedral|templo/i.test(tags.name ?? "")) return "iglesia";
  if (tags.leisure === "park" || tags.place === "square" || /plaza|parque|alameda/i.test(tags.name ?? "")) return "plaza";
  if (tags.amenity === "hospital" || tags.amenity === "clinic") return "salud";
  if (tags.place) return "sector";
  return "referencia";
}

for (const el of puntosNombrados) {
  if (el.lat == null || el.lon == null) continue;
  agregarIndice(el.tags.name, tipoElemento(el.tags), el.lat, el.lon);
}
for (const w of vias) {
  if (!w.tags?.name) continue;
  const pts = w.nodes.map(id => nodosOsm.get(id)).filter(Boolean);
  if (!pts.length) continue;
  const mid = pts[Math.floor(pts.length / 2)];
  agregarIndice(w.tags.name, tipoElemento(w.tags), mid[0], mid[1]);
}

// Referencias canónicas de Huamanga (aseguran resultados exactos por nombre popular local)
const REFERENCIAS_HUAMANGA = [
  ["Plaza de Armas de Ayacucho", "plaza", -13.1604, -74.2257, "Plaza Mayor Parque Sucre Centro"],
  ["Mercado Santa Clara", "mercado", -13.1636, -74.2248, "Mercado Central Santa Clara"],
  ["Universidad Nacional San Cristóbal de Huamanga", "universidad", -13.1608, -74.2259, "UNSCH Universidad San Cristobal"],
  ["Mercado Nery García Zárate", "mercado", -13.1538, -74.2225, "Mercado Nery Garcia"],
  ["Mercado Magdalena", "mercado", -13.1525, -74.2266, "Magdalena"],
  ["Terminal Terrestre Libertadores de América", "referencia", -13.1494, -74.2128, "Terminal Terrestre"],
  ["Aeropuerto Coronel FAP Alfredo Mendívil Duarte", "referencia", -13.1548, -74.2044, "Aeropuerto"],
  ["Hospital Regional de Ayacucho", "salud", -13.1516, -74.2143, "Hospital Mariscal Llerena"],
];
for (const [n, t, lat, lng, a] of REFERENCIAS_HUAMANGA) agregarIndice(n, t, lat, lng, a);

const indiceLista = [...indiceMap.values()].sort((a, b) => a.n.localeCompare(b.n, "es"));
const indiceJson = JSON.stringify(indiceLista);
await writeFile(SALIDA_INDICE, indiceJson, "utf8");
const shaIndice = createHash("sha256").update(indiceJson).digest("hex");
console.log(`Índice generado: ${indiceLista.length} lugares (${(indiceJson.length / 1024).toFixed(1)} KB)`);

// ── 3. Teselas raster locales (SVG -> PNG con sharp) ────────────────────────────────────────────
// Preparar capas vectoriales ligeras con su bbox para filtrado rápido por tesela
const areasVerdes = [];
const aguas = [];
const callesDibujo = [];
const etiquetas = [];

for (const w of vias) {
  const tags = w.tags ?? {};
  const pts = w.nodes.map(id => nodosOsm.get(id)).filter(Boolean);
  if (pts.length < 2) continue;
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const [la, ln] of pts) {
    if (la < minLat) minLat = la; if (la > maxLat) maxLat = la;
    if (ln < minLng) minLng = ln; if (ln > maxLng) maxLng = ln;
  }
  const box = { minLat, maxLat, minLng, maxLng };
  if (tags.leisure === "park" || tags.leisure === "pitch" || tags.landuse === "grass" || tags.landuse === "recreation_ground") {
    areasVerdes.push({ pts, box });
  } else if (tags.waterway || tags.natural === "water") {
    aguas.push({ pts, cerrada: tags.natural === "water", box });
  } else if (tags.highway) {
    const hw = tags.highway;
    let nivel = 4;
    if (hw === "motorway" || hw === "trunk" || hw === "primary" || hw === "primary_link") nivel = 1;
    else if (hw === "secondary" || hw === "secondary_link") nivel = 2;
    else if (hw === "tertiary" || hw === "tertiary_link") nivel = 3;
    else if (EXCLUIDOS.has(hw)) nivel = 5;
    callesDibujo.push({ pts, nivel, box });
    if (tags.name && nivel <= 4) {
      const mid = pts[Math.floor(pts.length / 2)];
      etiquetas.push({ lat: mid[0], lng: mid[1], nombre: tags.name, nivel });
    }
  }
}

// Deduplicar etiquetas cercanas
const etiquetasUnicas = [];
const vistasNombre = new Set();
for (const et of etiquetas) {
  const k = `${et.nombre}|${Math.round(et.lat * 200)}|${Math.round(et.lng * 200)}`;
  if (!vistasNombre.has(k)) { vistasNombre.add(k); etiquetasUnicas.push(et); }
}

await rm(SALIDA_TESELAS, { recursive: true, force: true });
const trabajos = [];
for (const z of ZOOMS) {
  const xMin = Math.floor(lonAX(BBOX.oeste, z));
  const xMax = Math.floor(lonAX(BBOX.este, z));
  const yMin = Math.floor(latAY(BBOX.norte, z));
  const yMax = Math.floor(latAY(BBOX.sur, z));
  for (let x = xMin; x <= xMax; x++) {
    await mkdir(path.join(SALIDA_TESELAS, String(z), String(x)), { recursive: true });
    for (let y = yMin; y <= yMax; y++) {
      trabajos.push({ z, x, y });
    }
  }
}

function intersecta(box, b, pad) {
  return !(box.maxLat < b.sur - pad || box.minLat > b.norte + pad || box.maxLng < b.oeste - pad || box.minLng > b.este + pad);
}

function renderSvgTesela(z, x, y) {
  const b = teselaABbox(z, x, y);
  const pad = (b.norte - b.sur) * 0.2;
  const px = lng => ((lonAX(lng, z) - x) * 256).toFixed(1);
  const py = lat => ((latAY(lat, z) - y) * 256).toFixed(1);

  const partes = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">`,
    `<rect width="256" height="256" fill="#F6F2EB"/>`,
  ];

  for (const a of areasVerdes) {
    if (!intersecta(a.box, b, pad)) continue;
    const d = a.pts.map(([la, ln], i) => `${i === 0 ? "M" : "L"}${px(ln)},${py(la)}`).join("") + "Z";
    partes.push(`<path d="${d}" fill="#DCEAD3" stroke="#C5DAB8" stroke-width="0.6"/>`);
  }
  for (const w of aguas) {
    if (!intersecta(w.box, b, pad)) continue;
    const d = w.pts.map(([la, ln], i) => `${i === 0 ? "M" : "L"}${px(ln)},${py(la)}`).join("") + (w.cerrada ? "Z" : "");
    partes.push(w.cerrada
      ? `<path d="${d}" fill="#BEE0F5"/>`
      : `<path d="${d}" fill="none" stroke="#99CBEB" stroke-width="${z >= 16 ? 4 : 2.5}" stroke-linecap="round"/>`);
  }

  const escala = z >= 17 ? 1.5 : z === 16 ? 1.15 : z === 15 ? 0.9 : 0.7;
  const visibles = callesDibujo.filter(c => intersecta(c.box, b, pad) && (z >= 15 || c.nivel <= 3));
  // Dibujar en orden inverso de jerarquía (menores primero, principales encima)
  visibles.sort((a, c) => c.nivel - a.nivel);

  // Bordes de calles
  for (const c of visibles) {
    if (c.nivel === 5 && z < 16) continue;
    const d = c.pts.map(([la, ln], i) => `${i === 0 ? "M" : "L"}${px(ln)},${py(la)}`).join("");
    if (c.nivel === 5) {
      partes.push(`<path d="${d}" fill="none" stroke="#D5CEC4" stroke-width="${(1.4 * escala).toFixed(1)}" stroke-dasharray="3,2"/>`);
      continue;
    }
    const wBorde = (c.nivel === 1 ? 6.4 : c.nivel === 2 ? 5.2 : c.nivel === 3 ? 4.2 : 3.0) * escala;
    const colBorde = c.nivel === 1 ? "#D79E3B" : c.nivel === 2 ? "#D7B669" : "#D6CEC3";
    partes.push(`<path d="${d}" fill="none" stroke="${colBorde}" stroke-width="${wBorde.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  // Relleno de calles
  for (const c of visibles) {
    if (c.nivel === 5) continue;
    const d = c.pts.map(([la, ln], i) => `${i === 0 ? "M" : "L"}${px(ln)},${py(la)}`).join("");
    const wFill = (c.nivel === 1 ? 4.4 : c.nivel === 2 ? 3.4 : c.nivel === 3 ? 2.6 : 1.7) * escala;
    const colFill = c.nivel === 1 ? "#F9D68A" : c.nivel === 2 ? "#FCE9B4" : "#FFFFFF";
    partes.push(`<path d="${d}" fill="none" stroke="${colFill}" stroke-width="${wFill.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  // Etiquetas de calles y referencias en zooms cercanos
  if (z >= 15) {
    let puestas = 0;
    for (const et of etiquetasUnicas) {
      if (z === 15 && et.nivel > 2) continue;
      if (z === 16 && et.nivel > 3) continue;
      if (et.lat < b.sur || et.lat > b.norte || et.lng < b.oeste || et.lng > b.este) continue;
      const tx = Number(px(et.lng)), ty = Number(py(et.lat));
      if (tx < 24 || tx > 232 || ty < 14 || ty > 246) continue;
      partes.push(`<text x="${tx}" y="${ty}" font-family="sans-serif" font-size="${z >= 17 ? 10 : 9}" font-weight="600" fill="#4B443E" stroke="#F6F2EB" stroke-width="2.5" paint-order="stroke" text-anchor="middle">${escaparXml(et.nombre.slice(0, 26))}</text>`);
      if (++puestas >= 8) break;
    }
  }

  partes.push(`</svg>`);
  return partes.join("");
}

console.log(`Renderizando ${trabajos.length} teselas PNG (z=${ZOOMS.join(",")})...`);
let bytesTeselas = 0;
const hashesTeselas = [];
const LOTE = 24;
for (let i = 0; i < trabajos.length; i += LOTE) {
  const lote = trabajos.slice(i, i + LOTE);
  const res = await Promise.all(lote.map(async ({ z, x, y }) => {
    const svg = renderSvgTesela(z, x, y);
    const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toBuffer();
    const ruta = path.join(SALIDA_TESELAS, String(z), String(x), `${y}.png`);
    await writeFile(ruta, png);
    return { key: `${z}/${x}/${y}`, len: png.length, h: createHash("sha256").update(png).digest("hex") };
  }));
  for (const r of res) {
    bytesTeselas += r.len;
    hashesTeselas.push(`${r.key}:${r.h}`);
  }
}

const shaTeselas = createHash("sha256").update(hashesTeselas.sort().join("\n")).digest("hex");
const manifiesto = {
  version: 1,
  bbox: BBOX,
  zooms: ZOOMS,
  entrada: { archivo: ENTRADA, sha256: shaEntrada },
  salidas: {
    grafo: { archivo: SALIDA_GRAFO, nodos: nodosFinal.length, aristas: aristasFinal.length, sha256: shaGrafo },
    indice: { archivo: SALIDA_INDICE, lugares: indiceLista.length, sha256: shaIndice },
    teselas: { directorio: SALIDA_TESELAS, cantidad: trabajos.length, bytes: bytesTeselas, sha256: shaTeselas },
  },
};
await writeFile(SALIDA_MANIFIESTO, JSON.stringify(manifiesto, null, 2), "utf8");
console.log(`Teselas listas: ${trabajos.length} archivos (${(bytesTeselas / 1024 / 1024).toFixed(2)} MB), sha256=${shaTeselas.slice(0, 16)}...`);
