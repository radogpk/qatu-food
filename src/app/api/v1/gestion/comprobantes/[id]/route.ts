import { type NextRequest } from 'next/server';
import { ErrorGestion, personalActual } from '../../../../../../gestion/sesion';
import { getPool } from '../../../../../../lib/db';
import { capturaComprobante } from '../../../../../../pagos/confirmacion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Captura de pago enviada por el comprador: solo para dueño o encargado de la sede del pedido. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const privado = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" };
  try {
    const personal = await personalActual(request);
    const imagen = await capturaComprobante(getPool(), personal, (await params).id);
    if (!imagen) return Response.json({ error: 'Captura no encontrada en tu sede.' }, { status: 404, headers: privado });
    return new Response(new Uint8Array(imagen), { headers: { ...privado, 'Content-Type': 'image/webp' } });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    return Response.json({ error: conocido ? error.message : 'No se pudo abrir la captura.' }, { status: conocido ? error.status : 503, headers: privado });
  }
}
