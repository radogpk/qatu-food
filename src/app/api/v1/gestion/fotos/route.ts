import { type NextRequest } from 'next/server';
import { ErrorGestion, personalActual, requiereGestion } from '../../../../../gestion/sesion';
import { guardarFoto, maxArchivo } from '../../../../../gestion/fotos';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

async function formulario(request: NextRequest) {
  const tipo = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(tipo)) throw new ErrorGestion(415, 'Envía la foto como archivo.');
  const maxPeticion = maxArchivo + 64 * 1024;
  if (Number(request.headers.get('content-length')) > maxPeticion) throw new ErrorGestion(413, 'La foto supera los 5 MiB.');
  const lector = request.body?.getReader();
  if (!lector) throw new ErrorGestion(400, 'Selecciona un archivo.');
  const trozos: Uint8Array[] = [];
  let longitud = 0;
  try {
    while (true) {
      const { done, value } = await lector.read();
      if (done) break;
      longitud += value.byteLength;
      if (longitud > maxPeticion) {
        await lector.cancel();
        throw new ErrorGestion(413, 'La foto supera los 5 MiB.');
      }
      trozos.push(value);
    }
  } finally { lector.releaseLock(); }
  try {
    return await new Response(new Uint8Array(Buffer.concat(trozos)), { headers: { 'content-type': tipo } }).formData();
  } catch { throw new ErrorGestion(400, 'No se pudo leer el formulario de la foto.'); }
}

export async function POST(request: NextRequest) {
  try {
    const origen = request.headers.get('origin');
    const servidor = request.nextUrl.protocol + '//' + request.headers.get('host');
    if (origen && origen !== request.nextUrl.origin && origen !== servidor) throw new ErrorGestion(403, 'Envía la foto desde el panel.');
    const personal = await personalActual(request);
    requiereGestion(personal);
    const sede = request.nextUrl.searchParams.get('sede');
    if (sede && sede !== personal.sede) throw new ErrorGestion(403, 'Esta sede no está asignada a tu cuenta.');
    const datos = await formulario(request);
    const archivo = datos.get('archivo');
    const nombre = datos.get('nombre');
    if (!(archivo instanceof File) || datos.getAll('archivo').length !== 1 || (nombre !== null && typeof nombre !== 'string')) {
      throw new ErrorGestion(400, 'Elige un solo archivo y un nombre para la foto.');
    }
    return Response.json(await guardarFoto(personal, archivo, nombre ?? ''), { headers });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    return Response.json({ error: conocido ? error.message : 'No se pudo guardar la foto.' },
      { status: conocido ? error.status : 503, headers });
  }
}
