import { respond } from "../../../../../../compra-servidor/http";
import { cancelarEnvio, seguirEnvio } from "../../../../../../envios/envios";
import { getPool } from "../../../../../../lib/db";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Contexto) {
  const { token } = await params;
  return respond(() => seguirEnvio(getPool(), token));
}
/** El remitente cancela mientras el aliado no acepta. */
export async function DELETE(_request: Request, { params }: Contexto) {
  const { token } = await params;
  return respond(() => cancelarEnvio(getPool(), token));
}
