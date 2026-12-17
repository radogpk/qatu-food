import { getPool } from "../lib/db";

/** La página de marca o la vitrina determina el origen, antes de enviar el HTML. */
export async function issueEntryToken(branchId: string, origin: "directo" | "marketplace"): Promise<string> {
  const result = await getPool().query(
    `SELECT CASE WHEN $2='directo' THEN b.direct_entry_token ELSE b.market_entry_token END AS token
     FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1 AND m.published`,
    [branchId, origin],
  );
  if (!result.rows[0]) throw new Error("La sede no está publicada.");
  return result.rows[0].token;
}
