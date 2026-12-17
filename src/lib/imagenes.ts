import { ErrorGestion } from '../gestion/sesion.ts';

export const maxArchivo = 5 * 1024 * 1024;
const maxPixeles = 40_000_000;

function formatoDeImagen(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Valida una imagen fija JPEG, PNG o WebP y la vuelve a codificar en WebP sin metadatos. */
export async function normalizarImagen(bytes: Buffer, lado: number, queEs: string) {
  if (bytes.byteLength > maxArchivo) throw new ErrorGestion(413, `La ${queEs} supera los 5 MiB.`);
  const formato = formatoDeImagen(bytes);
  if (!formato) throw new ErrorGestion(415, `Elige una ${queEs} JPEG, PNG o WebP.`);
  // Carga diferida: sharp solo se necesita al procesar una imagen.
  const { default: sharp } = await import('sharp');
  try {
    const imagen = sharp(bytes, { limitInputPixels: maxPixeles, failOn: 'warning' });
    const datos = await imagen.metadata();
    if (datos.format !== formato || (datos.pages ?? 1) > 1) throw new ErrorGestion(415, `Elige una imagen fija como ${queEs}.`);
    return await imagen.rotate().resize(lado, lado, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch (error) {
    if (error instanceof ErrorGestion) throw error;
    throw new ErrorGestion(422, `No se pudo leer la ${queEs}. Comprueba el archivo o reduce su resolución.`);
  }
}
