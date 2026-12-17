import { readFileSync } from "node:fs";
import path from "node:path";
import { FACTOR_RECORRIDO, recorridoM, type Punto } from "../lib/geo.ts";

export interface RutaCalculada {
  distanciaM: number;
  duracionS: number;
  duracionMin: number;
  polilinea: [number, number][];
  respaldo: boolean;
}

export interface LugarIndice {
  nombre: string;
  tipo: string;
  lat: number;
  lng: number;
}

type AristaCompacta = [number, number, number, number, number, [number, number][]];
type GrafoArchivo = {
  version: number;
  bbox: { sur: number; oeste: number; norte: number; este: number };
  nodos: [number, number][];
  aristas: AristaCompacta[];
};
type EntradaIndice = { n: string; a?: string; t: string; lat: number; lng: number };

type Adyacente = { hacia: number; distM: number; tiempoS: number; aristaIdx: number; invertida: boolean };
type CeldaItem = { aristaIdx: number; u: number; v: number; distM: number; tiempoS: number; dir: number; geom: [number, number][] };
type Proyeccion = { distM: number; punto: [number, number]; frac: number; item: CeldaItem };

const VELOCIDAD_MAX_MS = 40 / 3.6;
const VELOCIDAD_RESPALDO_MS = 20 / 3.6;
const PASO_GRILLA = 0.004;
const MAX_CACHE = 2000;
const DISTANCIA_MAX_AJUSTE_M = 1500;

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

let grafoCargado: {
  bbox: GrafoArchivo["bbox"];
  nodos: [number, number][];
  aristas: AristaCompacta[];
  adj: Adyacente[][];
  grilla: Map<string, CeldaItem[]>;
} | null = null;

let indiceCargado: (EntradaIndice & { norm: string })[] | null = null;

function cargarGrafo() {
  if (grafoCargado) return grafoCargado;
  const ruta = path.resolve(process.cwd(), "datos/mapa/grafo.json");
  const datos = JSON.parse(readFileSync(ruta, "utf8")) as GrafoArchivo;
  const adj: Adyacente[][] = Array.from({ length: datos.nodos.length }, () => []);
  const grilla = new Map<string, CeldaItem[]>();

  for (let i = 0; i < datos.aristas.length; i++) {
    const [u, v, distM, tiempoS, dir, geom] = datos.aristas[i];
    if (dir === 0 || dir === 1) adj[u].push({ hacia: v, distM, tiempoS, aristaIdx: i, invertida: false });
    if (dir === 0 || dir === -1) adj[v].push({ hacia: u, distM, tiempoS, aristaIdx: i, invertida: true });

    const item: CeldaItem = { aristaIdx: i, u, v, distM, tiempoS, dir, geom };
    const vistas = new Set<string>();
    for (const [la, ln] of geom) {
      const clave = `${Math.floor(la / PASO_GRILLA)},${Math.floor(ln / PASO_GRILLA)}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      let lista = grilla.get(clave);
      if (!lista) { lista = []; grilla.set(clave, lista); }
      lista.push(item);
    }
  }
  grafoCargado = { bbox: datos.bbox, nodos: datos.nodos, aristas: datos.aristas, adj, grilla };
  return grafoCargado;
}

function cargarIndice() {
  if (indiceCargado) return indiceCargado;
  const ruta = path.resolve(process.cwd(), "datos/mapa/indice.json");
  const lista = JSON.parse(readFileSync(ruta, "utf8")) as EntradaIndice[];
  indiceCargado = lista.map(e => ({ ...e, norm: normalizar(`${e.n} ${e.a ?? ""}`) }));
  return indiceCargado;
}

/** Proyecta un punto sobre el segmento más cercano de una arista y devuelve su posición fraccional. */
function proyectarEnArista(p: Punto, item: CeldaItem): Proyeccion {
  const cosLat = Math.cos((p.lat * Math.PI) / 180);
  let mejorDist = Infinity;
  let mejorPunto: [number, number] = item.geom[0];
  let acum = 0;
  let mejorAcum = 0;

  for (let i = 1; i < item.geom.length; i++) {
    const [aLat, aLng] = item.geom[i - 1];
    const [bLat, bLng] = item.geom[i];
    const dx = (bLng - aLng) * cosLat;
    const dy = bLat - aLat;
    const len2 = dx * dx + dy * dy;
    let t = 0;
    if (len2 > 1e-16) {
      t = (((p.lng - aLng) * cosLat) * dx + (p.lat - aLat) * dy) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const pLat = aLat + t * (bLat - aLat);
    const pLng = aLng + t * (bLng - aLng);
    const d = haversineM(p.lat, p.lng, pLat, pLng);
    const segLen = haversineM(aLat, aLng, bLat, bLng);
    if (d < mejorDist) {
      mejorDist = d;
      mejorPunto = [Math.round(pLat * 1e6) / 1e6, Math.round(pLng * 1e6) / 1e6];
      mejorAcum = acum + t * segLen;
    }
    acum += segLen;
  }
  const frac = acum > 0 ? Math.min(1, Math.max(0, mejorAcum / acum)) : 0;
  return { distM: mejorDist, punto: mejorPunto, frac, item };
}

function ajustarACalle(p: Punto): Proyeccion | null {
  const g = cargarGrafo();
  const cx = Math.floor(p.lat / PASO_GRILLA);
  const cy = Math.floor(p.lng / PASO_GRILLA);
  let mejor = null as Proyeccion | null;
  const probadas = new Set<number>();

  for (let radio = 0; radio <= 3; radio++) {
    for (let dx = -radio; dx <= radio; dx++) {
      for (let dy = -radio; dy <= radio; dy++) {
        if (radio > 0 && Math.abs(dx) < radio && Math.abs(dy) < radio) continue;
        const lista = g.grilla.get(`${cx + dx},${cy + dy}`);
        if (!lista) continue;
        for (const item of lista) {
          if (probadas.has(item.aristaIdx)) continue;
          probadas.add(item.aristaIdx);
          const proj = proyectarEnArista(p, item);
          if (!mejor || proj.distM < mejor.distM) mejor = proj;
        }
      }
    }
    if (mejor && mejor.distM < 120) break;
  }
  if (!mejor || mejor.distM > DISTANCIA_MAX_AJUSTE_M) return null;
  return mejor;
}

class MinHeap {
  private data: { nodo: number; f: number }[] = [];
  get size() { return this.data.length; }
  push(nodo: number, f: number) {
    const d = this.data;
    d.push({ nodo, f });
    let i = d.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (d[p].f <= d[i].f) break;
      const tmp = d[p]; d[p] = d[i]; d[i] = tmp;
      i = p;
    }
  }
  pop(): number | undefined {
    const d = this.data;
    if (!d.length) return undefined;
    const top = d[0].nodo;
    const last = d.pop()!;
    if (d.length) {
      d[0] = last;
      let i = 0;
      const n = d.length;
      while (true) {
        let m = i;
        const l = (i << 1) + 1, r = l + 1;
        if (l < n && d[l].f < d[m].f) m = l;
        if (r < n && d[r].f < d[m].f) m = r;
        if (m === i) break;
        const tmp = d[i]; d[i] = d[m]; d[m] = tmp;
        i = m;
      }
    }
    return top;
  }
}

const cacheRutas = new Map<string, RutaCalculada>();

function respaldoRecta(origen: Punto, destino: Punto, motivo?: string): RutaCalculada {
  if (motivo) console.warn(`[mapa/rutas] Respaldo línea recta×${FACTOR_RECORRIDO}: ${motivo}`);
  const distanciaM = Math.max(0, recorridoM(origen, destino));
  const duracionS = Math.round(distanciaM / VELOCIDAD_RESPALDO_MS);
  return {
    distanciaM,
    duracionS,
    duracionMin: Math.max(1, Math.round(duracionS / 60)),
    polilinea: [[origen.lat, origen.lng], [destino.lat, destino.lng]],
    respaldo: true,
  };
}

/**
 * Calcula la ruta más rápida en motocicleta entre dos puntos sobre el grafo OSM de Huamanga.
 * Respeta sentidos únicos (`oneway`) y usa línea recta × 1,3 como respaldo si un punto queda fuera de cobertura.
 */
export function calcularRuta(origen: Punto, destino: Punto): RutaCalculada {
  if (!Number.isFinite(origen.lat) || !Number.isFinite(origen.lng) || !Number.isFinite(destino.lat) || !Number.isFinite(destino.lng)) {
    throw new Error("Coordenadas inválidas para calcular ruta.");
  }
  const clave = `${origen.lat.toFixed(5)},${origen.lng.toFixed(5)}->${destino.lat.toFixed(5)},${destino.lng.toFixed(5)}`;
  const enCache = cacheRutas.get(clave);
  if (enCache) return enCache;

  const distDirecta = haversineM(origen.lat, origen.lng, destino.lat, destino.lng);
  if (distDirecta < 15) {
    const r: RutaCalculada = { distanciaM: Math.round(distDirecta), duracionS: 5, duracionMin: 1, polilinea: [[origen.lat, origen.lng], [destino.lat, destino.lng]], respaldo: false };
    return r;
  }

  const g = cargarGrafo();
  const snapO = ajustarACalle(origen);
  const snapD = ajustarACalle(destino);
  if (!snapO || !snapD) {
    return respaldoRecta(origen, destino, !snapO ? "origen fuera del recuadro" : "destino fuera del recuadro");
  }

  // Misma arista y sentido compatible
  if (snapO.item.aristaIdx === snapD.item.aristaIdx) {
    const dir = snapO.item.dir;
    const haciaAdelante = snapO.frac <= snapD.frac && (dir === 0 || dir === 1);
    const haciaAtras = snapO.frac >= snapD.frac && (dir === 0 || dir === -1);
    if (haciaAdelante || haciaAtras) {
      const df = Math.abs(snapD.frac - snapO.frac);
      const distanciaM = Math.max(1, Math.round(snapO.item.distM * df + snapO.distM + snapD.distM));
      const duracionS = Math.max(5, Math.round(snapO.item.tiempoS * df + (snapO.distM + snapD.distM) / 4));
      const res: RutaCalculada = {
        distanciaM,
        duracionS,
        duracionMin: Math.max(1, Math.round(duracionS / 60)),
        polilinea: [snapO.punto, snapD.punto],
        respaldo: false,
      };
      guardarCache(clave, res);
      return res;
    }
  }

  // A* multi-origen (u, v de snapO) hacia multi-destino (u, v de snapD)
  const nNodos = g.nodos.length;
  const gCosto = new Float64Array(nNodos).fill(Infinity);
  const dCosto = new Float64Array(nNodos).fill(0);
  const previoNodo = new Int32Array(nNodos).fill(-1);
  const previoArista = new Int32Array(nNodos).fill(-1);
  const previoInv = new Uint8Array(nNodos);
  const cerrado = new Uint8Array(nNodos);
  const heap = new MinHeap();

  const heuristica = (idx: number) => haversineM(g.nodos[idx][0], g.nodos[idx][1], snapD.punto[0], snapD.punto[1]) / VELOCIDAD_MAX_MS;

  // Sembrar nodos iniciales desde el punto de ajuste de origen
  if (snapO.item.dir === 0 || snapO.item.dir === 1) {
    const t = snapO.item.tiempoS * (1 - snapO.frac);
    const d = snapO.item.distM * (1 - snapO.frac);
    gCosto[snapO.item.v] = t;
    dCosto[snapO.item.v] = d;
    heap.push(snapO.item.v, t + heuristica(snapO.item.v));
  }
  if (snapO.item.dir === 0 || snapO.item.dir === -1) {
    const t = snapO.item.tiempoS * snapO.frac;
    const d = snapO.item.distM * snapO.frac;
    if (t < gCosto[snapO.item.u]) {
      gCosto[snapO.item.u] = t;
      dCosto[snapO.item.u] = d;
      heap.push(snapO.item.u, t + heuristica(snapO.item.u));
    }
  }

  // Nodos meta válidos para entrar al segmento de destino según su sentido
  const metas = new Map<number, { tExtra: number; dExtra: number }>();
  if (snapD.item.dir === 0 || snapD.item.dir === 1) {
    metas.set(snapD.item.u, { tExtra: snapD.item.tiempoS * snapD.frac, dExtra: snapD.item.distM * snapD.frac });
  }
  if (snapD.item.dir === 0 || snapD.item.dir === -1) {
    metas.set(snapD.item.v, { tExtra: snapD.item.tiempoS * (1 - snapD.frac), dExtra: snapD.item.distM * (1 - snapD.frac) });
  }

  let mejorMeta = -1;
  let mejorTotalT = Infinity;

  while (heap.size > 0) {
    const actual = heap.pop()!;
    if (cerrado[actual]) continue;
    cerrado[actual] = 1;

    if (gCosto[actual] >= mejorTotalT) break;
    const meta = metas.get(actual);
    if (meta) {
      const totalT = gCosto[actual] + meta.tExtra;
      if (totalT < mejorTotalT) {
        mejorTotalT = totalT;
        mejorMeta = actual;
      }
    }

    for (const edge of g.adj[actual]) {
      if (cerrado[edge.hacia]) continue;
      const nt = gCosto[actual] + edge.tiempoS;
      if (nt < gCosto[edge.hacia]) {
        gCosto[edge.hacia] = nt;
        dCosto[edge.hacia] = dCosto[actual] + edge.distM;
        previoNodo[edge.hacia] = actual;
        previoArista[edge.hacia] = edge.aristaIdx;
        previoInv[edge.hacia] = edge.invertida ? 1 : 0;
        heap.push(edge.hacia, nt + heuristica(edge.hacia));
      }
    }
  }

  if (mejorMeta === -1) {
    return respaldoRecta(origen, destino, "sin ruta conexa en sentido permitido");
  }

  // Reconstruir polilínea
  const tramos: [number, number][][] = [];
  let cur = mejorMeta;
  while (previoNodo[cur] !== -1) {
    const geom = g.aristas[previoArista[cur]][5];
    tramos.push(previoInv[cur] ? [...geom].reverse() : geom);
    cur = previoNodo[cur];
  }
  tramos.reverse();

  const polilinea: [number, number][] = [snapO.punto];
  for (const seg of tramos) {
    for (const pt of seg) {
      const ult = polilinea[polilinea.length - 1];
      if (ult[0] !== pt[0] || ult[1] !== pt[1]) polilinea.push(pt);
    }
  }
  const ult = polilinea[polilinea.length - 1];
  if (ult[0] !== snapD.punto[0] || ult[1] !== snapD.punto[1]) polilinea.push(snapD.punto);

  const metaInfo = metas.get(mejorMeta)!;
  const distanciaM = Math.max(1, Math.round(dCosto[mejorMeta] + metaInfo.dExtra + snapO.distM + snapD.distM));
  const duracionS = Math.max(5, Math.round(mejorTotalT + (snapO.distM + snapD.distM) / 4));
  const resultado: RutaCalculada = {
    distanciaM,
    duracionS,
    duracionMin: Math.max(1, Math.round(duracionS / 60)),
    polilinea,
    respaldo: false,
  };
  guardarCache(clave, resultado);
  return resultado;
}

function guardarCache(clave: string, valor: RutaCalculada) {
  if (cacheRutas.size >= MAX_CACHE) {
    const primera = cacheRutas.keys().next().value;
    if (primera !== undefined) cacheRutas.delete(primera);
  }
  cacheRutas.set(clave, valor);
}

/** Distancia de ruta en metros (compatible con la firma de `recorridoM`). */
export function distanciaRutaM(origen: Punto, destino: Punto): number {
  return calcularRuta(origen, destino).distanciaM;
}

/**
 * Tiempo estimado de entrega (en minutos):
 * - Antes del recojo: espera en local (preparación) + ruta repartidor→local (o 5 min si aún no hay posición) + ruta local→destino.
 * - En camino: ruta repartidor→destino.
 */
export function estimarEntregaMin(params: {
  sede: Punto;
  destino: Punto;
  repartidor?: Punto | null;
  preparacionMin?: number;
  enCamino?: boolean;
}): { min: number; distanciaM: number; polilinea: [number, number][] } {
  const prep = params.preparacionMin ?? 15;
  if (params.enCamino && params.repartidor) {
    const r = calcularRuta(params.repartidor, params.destino);
    return { min: Math.max(1, r.duracionMin), distanciaM: r.distanciaM, polilinea: r.polilinea };
  }
  const tramoEntrega = calcularRuta(params.sede, params.destino);
  const tramoRecojoS = params.repartidor ? calcularRuta(params.repartidor, params.sede).duracionS : 300;
  const totalMin = Math.max(1, Math.round(prep + (tramoRecojoS + tramoEntrega.duracionS) / 60));
  return { min: totalMin, distanciaM: tramoEntrega.distanciaM, polilinea: tramoEntrega.polilinea };
}

/** Busca calles, plazas, mercados, universidades y puntos de referencia en el índice local de Huamanga. */
export function buscarLugares(q: string, limite = 10): LugarIndice[] {
  const limpio = normalizar(q);
  if (limpio.length < 2) return [];
  const indice = cargarIndice();
  const tokens = limpio.split(/\s+/).filter(Boolean);
  const pesoTipo: Record<string, number> = { plaza: 0, mercado: 1, universidad: 1, salud: 2, sector: 2, iglesia: 3, referencia: 4, calle: 5 };

  const coincidencias: { item: EntradaIndice; score: number }[] = [];
  for (const item of indice) {
    if (!tokens.every(t => item.norm.includes(t))) continue;
    const normNombre = normalizar(item.n);
    const exacto = normNombre === limpio ? 0 : normNombre.startsWith(limpio) ? 1 : 2;
    const score = exacto * 10 + (pesoTipo[item.t] ?? 6);
    coincidencias.push({ item, score });
  }
  coincidencias.sort((a, b) => a.score - b.score || a.item.n.localeCompare(b.item.n, "es"));
  return coincidencias.slice(0, Math.min(25, Math.max(1, limite))).map(({ item }) => ({
    nombre: item.n,
    tipo: item.t,
    lat: item.lat,
    lng: item.lng,
  }));
}
