import { env } from "./lib/entorno";
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getPool } from './lib/db';

export const config = { matcher: ['/', '/api/v1/:path*', '/imagenes/:path*', '/media/:path*'] };

/**
 * 026 · Vista rápida de la app Flutter en el navegador (VS Code + Edge/Chrome). Solo con QATU_CORS_LOCAL=1, y solo
 * para orígenes http://localhost o http://127.0.0.1 con puerto. Sin credenciales: la app no usa cookies.
 * `scripts/comprobar-publicacion.mjs` bloquea QATU_CORS_LOCAL=1, así que no llega a un servidor publicado.
 */
const ORIGEN_LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/;
function origenPermitido(request: NextRequest) {
  const origen = request.headers.get('origin');
  return env("CORS_LOCAL") === '1' && origen && ORIGEN_LOCAL.test(origen) ? origen : null;
}
function conCors(respuesta: NextResponse, origen: string) {
  respuesta.headers.set('Access-Control-Allow-Origin', origen);
  respuesta.headers.set('Vary', 'Origin');
  return respuesta;
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname !== '/') {
    const origen = origenPermitido(request);
    if (!origen) return NextResponse.next();
    if (request.method === 'OPTIONS') {
      const previa = new NextResponse(null, { status: 204 });
      previa.headers.set('Access-Control-Allow-Methods', 'GET, POST');
      previa.headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept');
      previa.headers.set('Access-Control-Max-Age', '600');
      return conCors(previa, origen);
    }
    return conCors(NextResponse.next(), origen);
  }
  const hostname = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  if (!hostname || ['127.0.0.1', 'localhost', 'vitrina.test'].includes(hostname)) return NextResponse.next();
  const { rows } = await getPool().query<{ slug: string }>(
    'SELECT slug FROM merchants WHERE published AND lower(domain) = $1 LIMIT 1', [hostname],
  );
  if (!rows.length) return NextResponse.next();
  const destino = request.nextUrl.clone();
  destino.pathname = '/tienda/' + encodeURIComponent(rows[0].slug);
  return NextResponse.rewrite(destino);
}
