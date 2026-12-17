import type { Pool, PoolClient } from "pg";

export const FRASE_ENSAYO_PUBLICO = "Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan";

export function ensayoPublicoActivo(entorno: NodeJS.ProcessEnv = process.env): boolean {
  return (entorno.QATU_ENSAYO_PUBLICO ?? entorno.AYP_ENSAYO_PUBLICO ?? "").trim() === "1";
}

export async function codigoInvitacionVigente(db: Pool | PoolClient, entorno: NodeJS.ProcessEnv = process.env): Promise<string> {
  try {
    const { rows: [r] } = await db.query<{ invitation_code: string | null }>(
      "SELECT invitation_code FROM pilot_config WHERE id=true",
    );
    const dbCod = (r?.invitation_code ?? "").trim();
    if (dbCod) return dbCod;
  } catch { /* columna puede no existir en pruebas sin migración */ }
  return (entorno.QATU_CODIGO_INVITACION ?? "").trim();
}

export function conFranjaCorreoEnsayo(cuerpo: string, entorno: NodeJS.ProcessEnv = process.env): string {
  if (!ensayoPublicoActivo(entorno)) return cuerpo;
  return `${FRASE_ENSAYO_PUBLICO}\n\n${cuerpo}`;
}
