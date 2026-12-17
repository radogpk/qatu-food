// 026 · Portada y búsqueda del comprador: verticales, cocinas, promociones y resultados agrupados.
import { getPool } from "../lib/db";
import { promocionesVigentes } from "../despacho/promocion";
import { ensayoPublicoActivo } from "../piloto/ensayo-publico";
import { listarComercios, type Comercio } from "./catalogo";
import { BUSQUEDAS_POPULARES, COCINAS, demoVisible, ENVIOS, VERTICALES } from "./verticales";

export interface Promocion {
  comercio: string; slug: string; branchId: string; titulo: string; detalle: string; codigo: string; imagen: string | null;
}

function textoPromo(c: Comercio): Promocion | null {
  const p = c.promo;
  if (!p) return null;
  const soles = (n: number) => `S/ ${(n / 100).toFixed(2)}`;
  return {
    comercio: c.name, slug: c.slug, branchId: c.branchId, codigo: p.code, imagen: c.coverImage,
    titulo: p.kind === "porcentaje" ? `${p.value}% de descuento` : `${soles(p.value)} de descuento`,
    detalle: `En ${c.name}${p.minCents > 0 ? ` por compras desde ${soles(p.minCents)}` : ""}. Código ${p.code}.`,
  };
}

/** Todo lo que la portada necesita en una sola respuesta; el orden y los filtros se aplican en el cliente. */
export async function portada(ciudad: string) {
  const comercios = await listarComercios(ciudad);
  // 027 · Envíos punto a punto: activo según /admin (tarifas provisionales).
  const enviosActivo = (await getPool().query("SELECT active FROM parcel_rates WHERE id=1")).rows[0]?.active === true;
  return {
    verticales: [...VERTICALES.map(v => ({ ...v, cantidad: comercios.filter(c => c.vertical === v.slug).length })),
      { ...ENVIOS, tienda: false, cantidad: 0, proximamente: !enviosActivo, enlace: "/envios" }],
    cocinas: COCINAS.map(c => ({ ...c, cantidad: comercios.filter(m => m.cuisines.includes(c.slug)).length })).filter(c => c.cantidad > 0),
    promociones: comercios.map(textoPromo).filter((p): p is Promocion => p !== null),
    // 027 · Envío gratis que paga la plataforma (vigente hoy, con presupuesto).
    enviosGratis: (await promocionesVigentes(getPool())).map(p => ({ nombre: p.nombre, zona: p.zona, hasta: p.hasta,
      minimoCentimos: p.minimoCentimos, topeCentimos: p.topeCentimos })),
    busquedasPopulares: BUSQUEDAS_POPULARES,
    ensayoPublico: ensayoPublicoActivo(),
    comercios,
  };
}

/** Escapa los comodines de LIKE para que la búsqueda trate el texto del comprador como texto. */
function patron(q: string) {
  return "%" + q.replace(/[\\%_]/g, c => "\\" + c) + "%";
}

export interface ResultadoProducto {
  id: string; name: string; priceCents: number; image: string | null; unit: string | null;
  comercio: string; slug: string; branchId: string; vertical: string;
}

export async function buscar(q: string, ciudad: string) {
  const texto = q.normalize("NFC").trim().slice(0, 60);
  if (texto.length < 2) return { consulta: texto, locales: [], platos: [], productos: [] };
  const comercios = await listarComercios(ciudad);
  const sin = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const buscado = sin(texto);
  const cocinas = COCINAS.filter(c => sin(c.nombre).includes(buscado)).map(c => c.slug);
  const verticales = VERTICALES.filter(v => sin(v.nombre).includes(buscado)).map(v => v.slug);
  const locales = comercios.filter(c => sin(c.name).includes(buscado) || sin(c.tagline ?? "").includes(buscado) ||
    c.cuisines.some(x => cocinas.includes(x)) || verticales.includes(c.vertical));
  const sedes = comercios.map(c => c.branchId);
  const { rows } = await getPool().query<ResultadoProducto>(
    `SELECT p.id, p.name, p.price_cents AS "priceCents", p.image, p.unit, m.name AS comercio, m.slug, b.id AS "branchId", m.vertical
       FROM products p JOIN branches b ON b.id = p.branch_id JOIN merchants m ON m.id = b.merchant_id
      WHERE p.branch_id = ANY($1::text[]) AND NOT p.archived AND p.available
        AND (unaccent_simple(p.name) ILIKE unaccent_simple($2) OR unaccent_simple(coalesce(p.description,'')) ILIKE unaccent_simple($2))
        ${demoVisible() ? "" : "AND NOT m.demo"}
      ORDER BY p.featured DESC, p.name LIMIT 40`, [sedes, patron(texto)]);
  const restaurantes = new Set(["restaurantes", "pasteleria"]);
  return {
    consulta: texto,
    locales,
    platos: rows.filter(r => restaurantes.has(r.vertical)),
    productos: rows.filter(r => !restaurantes.has(r.vertical)),
  };
}
