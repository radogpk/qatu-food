import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { auditar, enTransaccion, type Administrador } from "./administracion";

// 023 · Ciudades de la plataforma. Una ciudad nueva nace inactiva: se preparan sus comercios y luego se abre al comprador.
const SLUG = /^[a-z][a-z-]{1,28}[a-z]$/;

function texto(valor: unknown, campo: string, max: number) {
  if (typeof valor !== "string" || valor.trim().length < 2 || valor.trim().length > max) throw new ErrorGestion(400, `Escribe ${campo} (2 a ${max} caracteres).`);
  return valor.trim();
}

export async function ciudadesAdmin() {
  const { rows } = await getPool().query(`SELECT c.slug, c.name AS nombre, c.region, c.active AS activa,
      (SELECT count(*)::int FROM branches b WHERE b.city=c.slug) AS sedes,
      (SELECT count(*)::int FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.city=c.slug AND m.published) AS publicadas
    FROM cities c ORDER BY c.active DESC, c.name`);
  return { ciudades: rows };
}

export async function crearCiudad(admin: Administrador, datos: Record<string, unknown>) {
  if (typeof datos.slug !== "string" || !SLUG.test(datos.slug))
    throw new ErrorGestion(400, "El identificador lleva de 3 a 30 letras minúsculas sin tildes o guiones (por ejemplo, huanta).");
  const ciudad = { slug: datos.slug, nombre: texto(datos.nombre, "el nombre de la ciudad", 60), region: texto(datos.region, "la región", 60) };
  return enTransaccion(async db => {
    const { rowCount } = await db.query("INSERT INTO cities(slug,name,region,active) VALUES($1,$2,$3,false) ON CONFLICT (slug) DO NOTHING",
      [ciudad.slug, ciudad.nombre, ciudad.region]);
    if (!rowCount) throw new ErrorGestion(409, "Ya existe una ciudad con ese identificador.", "CIUDAD_DUPLICADA");
    await auditar(db, admin, "crear_ciudad", "ciudad", ciudad.slug, null, null, { ...ciudad, activa: false });
    return { ...ciudad, activa: false };
  });
}

export async function cambiarCiudad(admin: Administrador, slug: string, datos: Record<string, unknown>) {
  if (typeof datos.activa !== "boolean") throw new ErrorGestion(400, "Indica si la ciudad queda activa.");
  const activa = datos.activa;
  return enTransaccion(async db => {
    const { rows: [c] } = await db.query<{ activa: boolean }>("SELECT active AS activa FROM cities WHERE slug=$1 FOR UPDATE", [slug]);
    if (!c) throw new ErrorGestion(404, "Ciudad no encontrada.");
    if (!activa) {
      const { rows: [{ n }] } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM cities WHERE active AND slug<>$1", [slug]);
      if (n === 0) throw new ErrorGestion(409, "Debe quedar al menos una ciudad activa.", "ULTIMA_CIUDAD");
    }
    if (c.activa !== activa) {
      await db.query("UPDATE cities SET active=$2 WHERE slug=$1", [slug, activa]);
      await auditar(db, admin, activa ? "activar_ciudad" : "desactivar_ciudad", "ciudad", slug, null, { activa: c.activa }, { activa });
    }
    return { slug, activa };
  });
}
