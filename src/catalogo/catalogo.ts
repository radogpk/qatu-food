import { getPool } from '../lib/db';
import { estadoAtencionSede, type DiaHorario, type EstadoAtencion } from '../lib/horarios';
import type { MedioPago } from '../lib/pagos';
import type { GrupoOpciones } from '../lib/variantes';
import { calcularPreparacionMin, calcularRangoEta } from '../tiempos/calculos';
import { demoVisible } from './verticales';

export interface Comercio {
  id: string;
  slug: string;
  name: string;
  domain: string;
  design: string;
  category: string;
  coverImage: string | null;
  branchId: string;
  branchName: string;
  address: string;
  paymentMethods: MedioPago[];
  city: string;
  attention: EstadoAtencion;
  // 026 · Datos de la tarjeta del local.
  vertical: string;
  cuisines: string[];
  logo: string | null;
  tagline: string | null;
  minOrderCents: number;
  prepMinutes: number;
  etaRango?: string;
  altaDemanda?: boolean;
  esPrueba?: boolean;
  pausedUntil?: string | null;
  rating: number | null;
  reviews: number;
  popularity: number;
  deliveryFeeCents: number | null;
  lat: number | null;
  lng: number | null;
  createdAt: string;
  demo: boolean;
  promo: { code: string; kind: "porcentaje" | "monto"; value: number; minCents: number } | null;
}

/** 023 · Ciudad activa con su número de sedes publicadas. */
export interface Ciudad {
  slug: string;
  name: string;
  region: string;
  sedes: number;
}

/** Ciudad inicial de la plataforma; la vitrina vuelve a ella ante una ciudad desconocida o inactiva. */
export const CIUDAD_INICIAL = 'huamanga';

type FilaComercio = Omit<Comercio, 'attention'> & {
  horarios: DiaHorario[] | null;
  pedidosPausados: boolean;
  deliveryPausado: boolean;
  motivoPausa: string;
  busyExtra?: number;
  autoBusyExtra?: number;
  pausedUntil?: string | null;
};

export interface Producto {
  id: string;
  name: string;
  priceCents: number;
  available: boolean;
  image: string | null;
  optionGroups: GrupoOpciones[];
  aisle: string | null;
  description: string | null;
  unit: string | null;
  stock: number | null;
  featured: boolean;
  sold: number;
}

// 026 · `demoVisible()` es una constante del proceso: la condición se escribe en el SQL, sin datos del comprador.
const tiendasPublicadas = () => `
  SELECT m.id, m.slug, m.name, m.domain, m.design, m.category, m.cover_image AS "coverImage",
         b.id AS "branchId", b.name AS "branchName", b.address, b.payment_methods AS "paymentMethods", b.city,
         b.schedule AS horarios, b.orders_paused AS "pedidosPausados",
         b.delivery_paused AS "deliveryPausado", b.pause_reason AS "motivoPausa",
         b.busy_extra_minutes AS "busyExtra", b.auto_busy_extra_minutes AS "autoBusyExtra",
         b.paused_until AS "pausedUntil",
         m.vertical, m.cuisines, m.logo, m.tagline, m.min_order_cents AS "minOrderCents", m.prep_minutes AS "prepMinutes",
         CASE WHEN coalesce(m.demo_reviews,0) + rv.n = 0 THEN NULL
           ELSE round(((coalesce(m.demo_rating,0) * coalesce(m.demo_reviews,0) + coalesce(rv.prom,0) * rv.n) / (coalesce(m.demo_reviews,0) + rv.n))::numeric, 1)::float8 END AS rating,
         (coalesce(m.demo_reviews,0) + rv.n)::int AS reviews,
         (coalesce(m.demo_orders,0) + (SELECT count(*) FROM orders o WHERE o.branch_id = b.id AND o.created_at > now() - interval '30 days'))::int AS popularity,
         (SELECT min(r.fee_cents) FROM delivery_branches db JOIN delivery_rules r ON r.carrier_id = db.carrier_id WHERE db.branch_id = b.id)::int AS "deliveryFeeCents",
         b.lat::float8 AS lat, b.lng::float8 AS lng, m.created_at AS "createdAt", m.demo, m.es_prueba AS "esPrueba",
         (SELECT json_build_object('code', c.code, 'kind', c.kind, 'value', c.value, 'minCents', c.min_cents) FROM coupons c
           WHERE c.merchant_id = m.id AND c.public AND c.active AND current_date BETWEEN c.starts_on AND c.ends_on
             AND (c.max_uses IS NULL OR c.uses < c.max_uses)
           ORDER BY c.kind = 'porcentaje' DESC, c.value DESC LIMIT 1) AS promo
  FROM merchants m JOIN branches b ON b.merchant_id = m.id
  LEFT JOIN LATERAL (SELECT count(*)::int AS n, avg(food_stars)::float8 AS prom FROM order_reviews r
    WHERE r.merchant_id = m.id AND r.hidden_at IS NULL) rv ON true
  WHERE m.published${demoVisible() ? '' : ' AND NOT m.demo'}
`;

function mapearComercio(fila: FilaComercio): Comercio {
  const { horarios, pedidosPausados, deliveryPausado, motivoPausa, busyExtra = 0, autoBusyExtra = 0, pausedUntil = null, ...comercio } = fila;
  const prepEfectivo = calcularPreparacionMin({
    basePrepMin: comercio.prepMinutes,
    busyExtraMin: busyExtra,
    autoBusyExtraMin: autoBusyExtra,
  });
  const rango = calcularRangoEta({ prepMin: prepEfectivo, rutaLocalClienteMin: 10 });
  return {
    ...comercio,
    prepMinutes: prepEfectivo,
    etaRango: rango.rangoTexto,
    altaDemanda: busyExtra + autoBusyExtra > 0,
    pausedUntil,
    attention: estadoAtencionSede({ horarios, pedidosPausados, deliveryPausado, motivoPausa }),
  };
}

/** Sedes publicadas de una ciudad activa (por defecto, la inicial). */
export async function listarComercios(ciudad: string = CIUDAD_INICIAL): Promise<Comercio[]> {
  const resultado = await getPool().query<FilaComercio>(
    tiendasPublicadas() + ' AND b.city = $1 AND EXISTS (SELECT 1 FROM cities c WHERE c.slug = b.city AND c.active) ORDER BY m.name, b.id', [ciudad]);
  return resultado.rows.map(mapearComercio);
}

/** Ciudades activas para el selector del comprador, con la inicial primero. */
export async function listarCiudades(): Promise<Ciudad[]> {
  const { rows } = await getPool().query<Ciudad>(`SELECT c.slug, c.name, c.region,
      (SELECT count(*)::int FROM branches b JOIN merchants m ON m.id = b.merchant_id WHERE b.city = c.slug AND m.published${demoVisible() ? '' : ' AND NOT m.demo'}) AS sedes
    FROM cities c WHERE c.active ORDER BY c.slug <> $1, c.name`, [CIUDAD_INICIAL]);
  return rows;
}

/** Ciudad pedida por el comprador si está activa; si no, la inicial. */
export async function elegirCiudad(pedida: string | null | undefined, ciudades?: Ciudad[]) {
  const lista = ciudades ?? await listarCiudades();
  return lista.find(c => c.slug === pedida) ?? lista.find(c => c.slug === CIUDAD_INICIAL) ?? lista[0] ?? null;
}

export async function obtenerComercio(slug: string, sede?: string) {
  const consulta = await getPool().query<FilaComercio>(
    tiendasPublicadas() + ' AND m.slug = $1 AND ($2::text IS NULL OR b.id = $2) ORDER BY b.id LIMIT 1',
    [slug, sede ?? null],
  );
  const fila = consulta.rows[0];
  if (!fila) return null;
  const comercio = mapearComercio(fila);
  const productos = await getPool().query<Producto>(
    `SELECT p.id, p.name, p.price_cents AS "priceCents", p.available, p.image, p.option_groups AS "optionGroups",
       p.aisle, p.description, p.unit, p.stock, p.featured,
       (SELECT coalesce(sum(oi.quantity),0) FROM order_items oi WHERE oi.product_id = p.id AND oi.branch_id = p.branch_id)::int AS sold
     FROM products p WHERE p.branch_id = $1 AND NOT p.archived ORDER BY p.id`,
    [comercio.branchId],
  );
  return { comercio, productos: productos.rows };
}
