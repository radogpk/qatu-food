import QRCode from 'qrcode';
import { obtenerComercio } from '../../../../../../catalogo/catalogo';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const url = new URL(request.url);
  const sede = url.searchParams.get('sede');
  const carta = await obtenerComercio(slug, sede ?? undefined);
  if (!carta) return new Response('Comercio no disponible', { status: 404 });
  // El QR del ensayo debe poder abrirse con el mismo puerto que la tienda.
  const destino = new URL('/r/' + encodeURIComponent(slug), url.origin);
  if (sede) destino.searchParams.set('sede', sede);
  if (!['127.0.0.1', 'localhost', carta.comercio.domain].includes(destino.hostname)) {
    destino.hostname = '127.0.0.1';
  }
  const imagen = await QRCode.toBuffer(destino.href, { width: 360, margin: 4, errorCorrectionLevel: 'M' });
  return new Response(new Uint8Array(imagen), {
    headers: { 'content-type': 'image/png', 'cache-control': 'no-store', 'content-disposition': 'inline; filename="qr-' + slug + '.png"' },
  });
}
