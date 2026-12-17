import { ejecutarComoLider, encolarTrabajo, procesarColaTrabajos, type ManejadorTrabajo } from "../cola/cola.ts";
import { barrerOfertas } from "../despacho/asignacion.ts";
import { env } from "../lib/entorno.ts";
import { getPool } from "../lib/db.ts";
import { limpiarLimitesVencidos } from "../lib/limite.ts";
import { cancelarPedidoPorComprador, vencerPedidosSinRespuesta } from "../soporte/cancelaciones.ts";
import { evaluarSaturacionSede, liberarProgramadosYEstado } from "../tiempos/saturacion.ts";
import { despacharAvisos } from "./push-servidor.ts";
import { depurarDocumentosRechazadosVencidos } from "../piloto/repartidores-docs.ts";

const servidor = globalThis as typeof globalThis & {
  qatuCiclo?: NodeJS.Timeout;
  qatuCicloEnCurso?: Promise<void> | null;
  qatuApagando?: boolean;
};

export const manejadoresCola: Record<string, ManejadorTrabajo> = {
  barrido_ofertas: async () => { await barrerOfertas(getPool()); },
  despachar_avisos: async () => { await despacharAvisos(getPool()); },
  vencer_pedidos: async () => { await vencerPedidosSinRespuesta(getPool()); },
  liberar_programados: async () => { await liberarProgramadosYEstado(getPool()); },
  limpiar_limites: async () => { await limpiarLimitesVencidos(); },
  depurar_documentos: async () => { await depurarDocumentosRechazadosVencidos(getPool()); },
  cancelar_pedido: async payload => {
    if (typeof payload.trackingToken === "string") {
      await cancelarPedidoPorComprador(getPool(), payload.trackingToken, payload.motivo);
    }
  },
  evaluar_saturacion: async payload => {
    if (typeof payload.branchId === "string") {
      await evaluarSaturacionSede(getPool(), payload.branchId);
    }
  },
};

export async function ejecutarCicloUnaVez(pool = getPool()) {
  if (servidor.qatuApagando) return;
  await ejecutarComoLider(pool, async () => {
    await barrerOfertas(pool);
    await despacharAvisos(pool);
    await vencerPedidosSinRespuesta(pool);
    await liberarProgramadosYEstado(pool);
    await limpiarLimitesVencidos().catch(() => {});
    const horaKey = `depurar_docs:${new Date().toISOString().slice(0, 13)}`;
    await encolarTrabajo(pool, { tipo: "depurar_documentos", claveIdempotencia: horaKey }).catch(() => {});
  });
  await procesarColaTrabajos(pool, manejadoresCola, 10);
}

export async function encolarTareaSistema(tipo: string, payload: Record<string, unknown>, clave?: string) {
  return encolarTrabajo(getPool(), { tipo, payload, claveIdempotencia: clave ?? null });
}

export function iniciarCiclo(intervaloMs = 3000) {
  if (servidor.qatuCiclo || env("CICLO") === "0" || !process.env.DATABASE_URL) return;
  servidor.qatuApagando = false;
  servidor.qatuCiclo = setInterval(() => {
    if (servidor.qatuCicloEnCurso || servidor.qatuApagando) return;
    const p = ejecutarCicloUnaVez(getPool())
      .catch(e => {
        if (env("DEPURAR") === "1") console.error("Ciclo de fondo:", e);
      })
      .finally(() => {
        servidor.qatuCicloEnCurso = null;
      });
    servidor.qatuCicloEnCurso = p;
  }, intervaloMs);
  servidor.qatuCiclo.unref?.();
}

export async function detenerCiclo(maxEsperaMs = 20_000) {
  servidor.qatuApagando = true;
  if (servidor.qatuCiclo) {
    clearInterval(servidor.qatuCiclo);
    servidor.qatuCiclo = undefined;
  }
  if (servidor.qatuCicloEnCurso) {
    await Promise.race([
      servidor.qatuCicloEnCurso,
      new Promise(r => setTimeout(r, maxEsperaMs)),
    ]);
  }
}
