import { createHash } from 'node:crypto';
import { type NextRequest } from 'next/server';
import { ErrorGestion } from '../../../../../../gestion/sesion';
import { getPool } from '../../../../../../lib/db';
import { maxArchivo } from '../../../../../../lib/imagenes';
import { excedeLimite } from '../../../../../../lib/limite';
import { registrarComprobante } from '../../../../../../pagos/confirmacion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const cabeceras = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

async function leerFormulario(request: NextRequest) {
  const tipo = request.headers.get('content-type') ?? '';
  if (/^application\/json/i.test(tipo)) {
    const datos: unknown = await request.json().catch(() => null);
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new ErrorGestion(400, 'Revisa los datos enviados.');
    const d = datos as Record<string, unknown>;
    return { intento: d.intento, codigo: d.codigo, captura: null };
  }
  if (!/^multipart\/form-data\s*;/i.test(tipo)) throw new ErrorGestion(415, 'Envía el código o la captura desde la página del pedido.');
  const maxPeticion = maxArchivo + 64 * 1024;
  if (Number(request.headers.get('content-length')) > maxPeticion) throw new ErrorGestion(413, 'La captura supera los 5 MiB.');
  const lector = request.body?.getReader();
  if (!lector) throw new ErrorGestion(400, 'Faltan los datos del pago.');
  const trozos: Uint8Array[] = [];
  let longitud = 0;
  try {
    while (true) {
      const { done, value } = await lector.read();
      if (done) break;
      longitud += value.byteLength;
      if (longitud > maxPeticion) { await lector.cancel(); throw new ErrorGestion(413, 'La captura supera los 5 MiB.'); }
      trozos.push(value);
    }
  } finally { lector.releaseLock(); }
  let datos: FormData;
  try { datos = await new Response(new Uint8Array(Buffer.concat(trozos)), { headers: { 'content-type': tipo } }).formData(); }
  catch { throw new ErrorGestion(400, 'No se pudo leer el formulario del pago.'); }
  const archivo = datos.get('captura');
  if (datos.getAll('captura').length > 1) throw new ErrorGestion(400, 'Adjunta una sola captura.');
  const captura = archivo instanceof File && archivo.size > 0 ? Buffer.from(await archivo.arrayBuffer()) : null;
  return { intento: datos.get('intento'), codigo: datos.get('codigo') ?? '', captura };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const origen = request.headers.get('origin');
    if (origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + '//' + request.headers.get('host')) {
      throw new ErrorGestion(403, 'Envía el pago desde la página de tu pedido.');
    }
    if (await excedeLimite(request, 'comprobante-pago', 12, 10 * 60_000)) throw new ErrorGestion(429, 'Se enviaron muchas constancias. Espera unos minutos.');
    const { token } = await params;
    if (!/^[\w-]{20,128}$/.test(token)) throw new ErrorGestion(404, 'No se encontró este acceso al pedido.');
    const datos = await leerFormulario(request);
    const huella = createHash('sha256').update(token).digest('hex');
    return Response.json(await registrarComprobante(getPool(), huella, datos), { headers: cabeceras });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    if (!conocido) console.error('Constancia de pago no registrada', error instanceof Error ? error.name : 'error');
    return Response.json(conocido ? (error.codigo ? { error: error.message, code: error.codigo } : { error: error.message })
      : { error: 'No se pudo registrar la constancia. Vuelve a intentarlo.' }, { status: conocido ? error.status : 503, headers: cabeceras });
  }
}
