import { createHash } from 'node:crypto';
import { maxArchivo, normalizarImagen } from '../lib/imagenes.ts';
import { getPool } from '../lib/db.ts';
import type { Personal } from './modelo';
import { ErrorGestion, requiereGestion } from './sesion.ts';

export { maxArchivo };

export async function guardarFoto(personal: Personal, archivo: File, titulo: string) {
  requiereGestion(personal);
  const nombre = titulo.trim() || 'Foto de la carta';
  if (nombre.length > 120) throw new ErrorGestion(400, 'El nombre de la foto admite hasta 120 caracteres.');
  if (archivo.size > maxArchivo) throw new ErrorGestion(413, 'La foto supera los 5 MiB.');
  const bytes = Buffer.from(await archivo.arrayBuffer());
  const contenido = await normalizarImagen(bytes, 1440, 'foto');
  const huella = createHash('sha256').update(contenido).digest('hex');
  const { rows } = await getPool().query<{ id: string; nombre: string }>(`
    INSERT INTO imagenes_carta (comercio,nombre,huella,contenido) VALUES ($1,$2,$3,$4)
    ON CONFLICT (comercio,huella) DO UPDATE SET huella=excluded.huella
    RETURNING id,nombre`, [personal.comercio, nombre, huella, contenido]);
  return { ruta: '/media/carta/' + rows[0].id, nombre: rows[0].nombre };
}

export async function leerFoto(id: string, comercioGestor: string | null) {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return null;
  const { rows } = await getPool().query<{ contenido: Buffer }>(`
    SELECT i.contenido FROM imagenes_carta i WHERE i.id=$1::uuid AND (
      i.comercio=$2 OR EXISTS (
        SELECT 1 FROM products p JOIN branches b ON b.id=p.branch_id JOIN merchants m ON m.id=b.merchant_id
        WHERE b.merchant_id=i.comercio AND m.published AND NOT p.archived AND p.image=('/media/carta/' || i.id::text)
      )
    )`, [id, comercioGestor]);
  return rows[0]?.contenido ?? null;
}
