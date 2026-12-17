import { getPool } from "../../../../../lib/db";
import { mapaSede } from "../../../../../despacho/distancia";
import { respond } from "../../../../../compra-servidor/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return respond(() => mapaSede(getPool(), new URL(request.url).searchParams.get("sede") ?? ""));
}
