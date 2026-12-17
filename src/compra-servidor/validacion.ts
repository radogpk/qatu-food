import type { Pool,PoolClient } from "pg";
type JsonObject = Record<string,unknown>;
export class PurchaseError extends Error {
  status: number;
  code: string;
  detail?: JsonObject;
  constructor(status: number, code: string, message: string, detail?: JsonObject) {
    super(message);
    this.status=status;
    this.code=code;
    this.detail=detail;
  }
}
export function object(value: unknown): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa los datos enviados.");
  }
  return value as JsonObject;
}
export function texto(value: unknown,label: string,max=160) {
  if (typeof value !== "string" || !value.trim() || value.trim().length>max) {
    throw new PurchaseError(400,"DATOS_INVALIDOS","Revisa " + label + ".");
  }
  return value.trim();
}
export async function transaction<T>(pool: Pool, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const result=await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
