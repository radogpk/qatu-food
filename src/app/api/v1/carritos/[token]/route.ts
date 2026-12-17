import { resumeCart } from "../../../../../compra-servidor/compras";
import { respond } from "../../../../../compra-servidor/http";
import { getPool } from "../../../../../lib/db";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return respond(() => resumeCart(getPool(), token));
}
