import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";

type Base = Pool | PoolClient;

export type BannerPublico = {
  id: string;
  titulo: string;
  subtitulo: string;
  altText: string;
  tieneImagen: boolean;
  imagenUrl: string | null;
  colorFondo: string;
  destinoTipo: "local" | "vertical" | "coleccion" | "cupon" | "ninguno";
  destinoValor: string;
  vertical: string | null;
  zona: string | null;
  orden: number;
};

export type ColeccionPortada = {
  id: string;
  slug: string;
  titulo: string;
  subtitulo: string;
  tipo: "manual" | "auto";
  regla: string | null;
  locales: Array<{
    branchId: string;
    slug: string;
    nombre: string;
    vertical: string;
    calificacion: number;
  }>;
  platos: Array<{
    id: string;
    nombre: string;
    precioCentimos: number;
    branchId: string;
    localSlug: string;
    localNombre: string;
  }>;
};

function detectarFormatoImagen(bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true;
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return true;
  return false;
}

/** Valida JPEG/PNG/WebP y re-codifica a WebP 1200x600 sin EXIF. */
export async function procesarImagenBannerWebP(base64Raw: string): Promise<{ bytes: Buffer; sha256: string }> {
  const limpio = base64Raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
  const crudo = Buffer.from(limpio, "base64");
  if (!crudo.length || crudo.length > 4 * 1024 * 1024 || !detectarFormatoImagen(crudo)) {
    throw new PurchaseError(400, "IMAGEN_INVALIDA", "Sube una imagen JPEG, PNG o WebP de hasta 4 MB.");
  }
  const { default: sharp } = await import("sharp");
  const bytes = await sharp(crudo, { limitInputPixels: 16_000_000, failOn: "warning" })
    .rotate()
    .resize(1200, 600, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { bytes, sha256 };
}

export async function listarBannersVigentes(
  db: Base,
  params?: { vertical?: string | null; zona?: string | null; ahora?: Date },
): Promise<BannerPublico[]> {
  const ahora = (params?.ahora ?? ahoraLima()).toISOString();
  const vertical = params?.vertical?.trim() || null;
  const zona = params?.zona?.trim() || null;

  const { rows } = await db.query<{
    id: string;
    titulo: string;
    subtitulo: string;
    altText: string;
    tieneImagen: boolean;
    colorFondo: string;
    destinoTipo: BannerPublico["destinoTipo"];
    destinoValor: string;
    vertical: string | null;
    zona: string | null;
    orden: number;
  }>(
    `SELECT id, title AS titulo, subtitle AS subtitulo, alt_text AS "altText",
            (image_bytes IS NOT NULL) AS "tieneImagen",
            bg_color AS "colorFondo", target_type AS "destinoTipo", target_value AS "destinoValor",
            vertical_id AS vertical, zone AS zona, sort_order AS orden
       FROM marketing_banners
      WHERE active = true
        AND starts_at <= $1::timestamptz
        AND ends_at >= $1::timestamptz
        AND ($2::text IS NULL OR vertical_id IS NULL OR vertical_id = $2)
        AND ($3::text IS NULL OR zone IS NULL OR lower(zone) = lower($3))
      ORDER BY sort_order ASC, created_at DESC
      LIMIT 6`,
    [ahora, vertical, zona],
  );

  return rows.map(r => ({
    ...r,
    imagenUrl: r.tieneImagen ? `/api/v1/marketing/banners/${r.id}/imagen` : null,
  }));
}

export async function obtenerImagenBanner(db: Base, id: string): Promise<Buffer | null> {
  const { rows: [r] } = await db.query<{ image_bytes: Buffer | null }>(
    "SELECT image_bytes FROM marketing_banners WHERE id=$1",
    [id],
  );
  return r?.image_bytes ?? null;
}

export async function listarBannersAdmin(db: Base) {
  const { rows } = await db.query(
    `SELECT id, title AS titulo, subtitle AS subtitulo, alt_text AS "altText",
            (image_bytes IS NOT NULL) AS "tieneImagen",
            bg_color AS "colorFondo", target_type AS "destinoTipo", target_value AS "destinoValor",
            vertical_id AS vertical, zone AS zona,
            starts_at AS "iniciaEn", ends_at AS "terminaEn", sort_order AS orden, active AS activo
       FROM marketing_banners
      ORDER BY sort_order ASC, created_at DESC`,
  );
  return rows;
}

export async function guardarBannerAdmin(db: Base, datos: Record<string, unknown>) {
  const id = typeof datos.id === "string" && datos.id.trim() ? datos.id.trim() : null;
  const titulo = String(datos.titulo ?? "").trim().slice(0, 90);
  const subtitulo = String(datos.subtitulo ?? "").trim().slice(0, 140);
  const altText = String(datos.altText ?? "").trim().slice(0, 160);
  const colorFondo = /^#[0-9a-fA-F]{6}$/.test(String(datos.colorFondo ?? "")) ? String(datos.colorFondo) : "#FF4D00";
  const destinoTipo = ["local", "vertical", "coleccion", "cupon", "ninguno"].includes(String(datos.destinoTipo ?? ""))
    ? String(datos.destinoTipo)
    : "ninguno";
  const destinoValor = String(datos.destinoValor ?? "").trim().slice(0, 120);
  const vertical = typeof datos.vertical === "string" && datos.vertical.trim() ? datos.vertical.trim() : null;
  const zona = typeof datos.zona === "string" && datos.zona.trim() ? datos.zona.trim() : null;
  const iniciaEn = new Date(String(datos.iniciaEn ?? ""));
  const terminaEn = new Date(String(datos.terminaEn ?? ""));
  const orden = Math.max(0, Math.min(999, Math.round(Number(datos.orden ?? 0) || 0)));
  const activo = datos.activo !== false;

  if (!titulo || !altText) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El título y el texto alternativo del banner son obligatorios.");
  }
  if (Number.isNaN(iniciaEn.getTime()) || Number.isNaN(terminaEn.getTime()) || terminaEn <= iniciaEn) {
    throw new PurchaseError(400, "FECHAS_INVALIDAS", "Las fechas de vigencia del banner no son válidas.");
  }
  if (activo) {
    const { rows: [cnt] } = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM marketing_banners WHERE active=true AND ($1::uuid IS NULL OR id <> $1::uuid)",
      [id],
    );
    if ((cnt?.n ?? 0) >= 6) {
      throw new PurchaseError(409, "MAX_BANNERS", "Ya existen 6 banners activos; desactiva uno antes de agregar otro.");
    }
  }

  let img: { bytes: Buffer; sha256: string } | null = null;
  if (typeof datos.imagenBase64 === "string" && datos.imagenBase64.trim()) {
    img = await procesarImagenBannerWebP(datos.imagenBase64);
  }

  if (id) {
    const { rows: [u] } = await db.query(
      `UPDATE marketing_banners
          SET title=$2, subtitle=$3, alt_text=$4, bg_color=$5, target_type=$6, target_value=$7,
              vertical_id=$8, zone=$9, starts_at=$10::timestamptz, ends_at=$11::timestamptz,
              sort_order=$12, active=$13,
              image_bytes=COALESCE($14, image_bytes),
              image_sha256=COALESCE($15, image_sha256)
        WHERE id=$1
        RETURNING id`,
      [id, titulo, subtitulo, altText, colorFondo, destinoTipo, destinoValor, vertical, zona, iniciaEn.toISOString(), terminaEn.toISOString(), orden, activo, img?.bytes ?? null, img?.sha256 ?? null],
    );
    if (!u) throw new PurchaseError(404, "NO_ENCONTRADO", "Banner no encontrado.");
    return { id: u.id };
  }

  const { rows: [c] } = await db.query<{ id: string }>(
    `INSERT INTO marketing_banners(title, subtitle, alt_text, image_bytes, image_sha256, bg_color, target_type, target_value, vertical_id, zone, starts_at, ends_at, sort_order, active)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::timestamptz,$12::timestamptz,$13,$14)
     RETURNING id`,
    [titulo, subtitulo, altText, img?.bytes ?? null, img?.sha256 ?? null, colorFondo, destinoTipo, destinoValor, vertical, zona, iniciaEn.toISOString(), terminaEn.toISOString(), orden, activo],
  );
  return { id: c.id };
}

export async function eliminarBannerAdmin(db: Base, id: string) {
  await db.query("DELETE FROM marketing_banners WHERE id=$1", [id]);
  return { ok: true };
}

export async function listarColeccionesPortada(db: Base, ahora = ahoraLima()): Promise<ColeccionPortada[]> {
  const { rows: cols } = await db.query<{
    id: string; slug: string; title: string; subtitle: string; kind: "manual" | "auto"; rule_type: string | null; rule_param: string;
  }>(
    "SELECT id, slug, title, subtitle, kind, rule_type, rule_param FROM marketing_collections WHERE active=true ORDER BY sort_order ASC, created_at ASC",
  );
  const res: ColeccionPortada[] = [];
  for (const col of cols) {
    let locales: ColeccionPortada["locales"] = [];
    let platos: ColeccionPortada["platos"] = [];

    if (col.kind === "manual") {
      const { rows: items } = await db.query<{
        branchId: string; slug: string; nombre: string; vertical: string; calificacion: number;
        productId: string | null; prodNombre: string | null; prodPrecio: number | null;
      }>(
        `SELECT b.id AS "branchId", m.slug, m.name AS nombre, coalesce(m.vertical, 'restaurante') AS vertical,
                coalesce((SELECT avg(r.food_stars)::float8 FROM order_reviews r WHERE r.branch_id=b.id), 4.8) AS calificacion,
                p.id AS "productId", p.name AS "prodNombre", p.price_cents AS "prodPrecio"
           FROM marketing_collection_items i
           JOIN branches b ON b.id=i.branch_id
           JOIN merchants m ON m.id=b.merchant_id
           LEFT JOIN products p ON p.id=i.product_id AND p.branch_id=i.branch_id AND p.available=true
          WHERE i.collection_id=$1 AND m.published=true
          ORDER BY i.sort_order ASC LIMIT 12`,
        [col.id],
      );
      const vistosLocal = new Set<string>();
      for (const it of items) {
        if (it.productId && it.prodNombre != null && it.prodPrecio != null) {
          platos.push({
            id: it.productId,
            nombre: it.prodNombre,
            precioCentimos: it.prodPrecio,
            branchId: it.branchId,
            localSlug: it.slug,
            localNombre: it.nombre,
          });
        } else if (!vistosLocal.has(it.branchId)) {
          vistosLocal.add(it.branchId);
          locales.push({
            branchId: it.branchId,
            slug: it.slug,
            nombre: it.nombre,
            vertical: it.vertical,
            calificacion: Number(it.calificacion.toFixed(1)),
          });
        }
      }
    } else if (col.rule_type === "precio_max") {
      const maxCents = Math.max(100, Number(col.rule_param) || 1500);
      const { rows } = await db.query<{
        id: string; nombre: string; precioCentimos: number; branchId: string; localSlug: string; localNombre: string;
      }>(
        `SELECT p.id, p.name AS nombre, p.price_cents AS "precioCentimos", b.id AS "branchId",
                m.slug AS "localSlug", m.name AS "localNombre"
           FROM products p
           JOIN branches b ON b.id=p.branch_id
           JOIN merchants m ON m.id=b.merchant_id
          WHERE m.published=true AND p.available=true AND p.price_cents <= $1
          ORDER BY p.price_cents ASC LIMIT 8`,
        [maxCents],
      );
      platos = rows;
    } else if (col.rule_type === "vertical") {
      const { rows } = await db.query<{ branchId: string; slug: string; nombre: string; vertical: string; calificacion: number }>(
        `SELECT b.id AS "branchId", m.slug, m.name AS nombre, coalesce(m.vertical, 'restaurante') AS vertical,
                coalesce((SELECT avg(r.food_stars)::float8 FROM order_reviews r WHERE r.branch_id=b.id), 4.8) AS calificacion
           FROM branches b JOIN merchants m ON m.id=b.merchant_id
          WHERE m.published=true AND m.vertical_id=$1
          ORDER BY calificacion DESC LIMIT 8`,
        [col.rule_param],
      );
      locales = rows.map(r => ({ ...r, calificacion: Number(r.calificacion.toFixed(1)) }));
    } else if (col.rule_type === "nuevos_30d") {
      const hace30 = new Date(ahora.getTime() - 30 * 86_400_000).toISOString();
      const { rows } = await db.query<{ branchId: string; slug: string; nombre: string; vertical: string; calificacion: number }>(
        `SELECT b.id AS "branchId", m.slug, m.name AS nombre, coalesce(m.vertical, 'restaurante') AS vertical,
                coalesce((SELECT avg(r.food_stars)::float8 FROM order_reviews r WHERE r.branch_id=b.id), 4.8) AS calificacion
           FROM branches b JOIN merchants m ON m.id=b.merchant_id
          WHERE m.published=true AND m.created_at >= $1::timestamptz
          ORDER BY m.created_at DESC LIMIT 8`,
        [hace30],
      );
      locales = rows.map(r => ({ ...r, calificacion: Number(r.calificacion.toFixed(1)) }));
    } else {
      const { rows } = await db.query<{ branchId: string; slug: string; nombre: string; vertical: string; calificacion: number }>(
        `SELECT b.id AS "branchId", m.slug, m.name AS nombre, coalesce(m.vertical, 'restaurante') AS vertical,
                coalesce((SELECT avg(r.food_stars)::float8 FROM order_reviews r WHERE r.branch_id=b.id), 4.8) AS calificacion
           FROM branches b JOIN merchants m ON m.id=b.merchant_id
          WHERE m.published=true
          ORDER BY calificacion DESC LIMIT 8`,
      );
      locales = rows.map(r => ({ ...r, calificacion: Number(r.calificacion.toFixed(1)) }));
    }

    res.push({
      id: col.id,
      slug: col.slug,
      titulo: col.title,
      subtitulo: col.subtitle,
      tipo: col.kind,
      regla: col.rule_type,
      locales,
      platos,
    });
  }
  return res;
}

export async function listarColeccionesAdmin(db: Base) {
  const { rows } = await db.query(
    `SELECT id, slug, title AS titulo, subtitle AS subtitulo, kind AS tipo, rule_type AS "reglaTipo",
            rule_param AS "reglaParam", sort_order AS orden, active AS activo
       FROM marketing_collections ORDER BY sort_order ASC, created_at ASC`,
  );
  return rows;
}

export async function guardarColeccionAdmin(db: Base, datos: Record<string, unknown>) {
  const id = typeof datos.id === "string" && datos.id.trim() ? datos.id.trim() : null;
  const titulo = String(datos.titulo ?? "").trim().slice(0, 80);
  const subtitulo = String(datos.subtitulo ?? "").trim().slice(0, 140);
  const slug = String(datos.slug ?? titulo)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const tipo = datos.tipo === "manual" ? "manual" : "auto";
  const reglaTipo = tipo === "auto" && ["precio_max", "vertical", "nuevos_30d", "mejor_valorados"].includes(String(datos.reglaTipo ?? ""))
    ? String(datos.reglaTipo)
    : null;
  const reglaParam = String(datos.reglaParam ?? "").trim().slice(0, 60);
  const orden = Math.max(0, Math.min(999, Math.round(Number(datos.orden ?? 0) || 0)));
  const activo = datos.activo !== false;

  if (!titulo || !slug) throw new PurchaseError(400, "DATOS_INVALIDOS", "Título de colección obligatorio.");
  if (tipo === "auto" && !reglaTipo) throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige una regla para la colección automática.");

  let colId = id;
  if (id) {
    const { rows: [u] } = await db.query<{ id: string }>(
      `UPDATE marketing_collections SET slug=$2, title=$3, subtitle=$4, kind=$5, rule_type=$6, rule_param=$7, sort_order=$8, active=$9
        WHERE id=$1 RETURNING id`,
      [id, slug, titulo, subtitulo, tipo, reglaTipo, reglaParam, orden, activo],
    );
    if (!u) throw new PurchaseError(404, "NO_ENCONTRADO", "Colección no encontrada.");
    colId = u.id;
  } else {
    const { rows: [c] } = await db.query<{ id: string }>(
      `INSERT INTO marketing_collections(slug, title, subtitle, kind, rule_type, rule_param, sort_order, active)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [slug, titulo, subtitulo, tipo, reglaTipo, reglaParam, orden, activo],
    );
    colId = c.id;
  }

  if (tipo === "manual" && Array.isArray(datos.items)) {
    await db.query("DELETE FROM marketing_collection_items WHERE collection_id=$1", [colId]);
    let idx = 0;
    for (const raw of datos.items.slice(0, 20)) {
      const it = raw as { branchId?: string; productId?: string | null };
      if (typeof it.branchId === "string" && it.branchId.trim()) {
        await db.query(
          "INSERT INTO marketing_collection_items(collection_id, branch_id, product_id, sort_order) VALUES($1,$2,$3,$4)",
          [colId, it.branchId.trim(), typeof it.productId === "string" && it.productId.trim() ? it.productId.trim() : null, idx++],
        );
      }
    }
  }
  return { id: colId, slug };
}
