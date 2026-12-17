import { AsyncLocalStorage } from "node:async_hooks";
import { detenerCiclo } from "../avisos/ciclo.ts";

/**
 * 040 A1 · Estado de apagado ordenado y drenaje HTTP.
 * En Next.js 16.5 standalone se configura `NEXT_MANUAL_SIG_HANDLE=1` para que Next no registre su propio
 * `process.on('SIGTERM')` (que cierra de golpe con exit 143 sin drenar). Este módulo registra el único
 * manejador de SIGTERM/SIGINT:
 *   1. Marca `apagando = true` -> /api/v1/salud y /api/v1/salud/lista responden 503 para que Caddy retire la instancia.
 *   2. Espera `QATU_DRENAJE_MS` (5 000 ms por defecto) atendiendo peticiones que aún lleguen mientras Caddy detecta el 503.
 *   3. Detiene el ciclo de fondo con tope de 5 s.
 *   4. Espera hasta 10 s a que terminen las peticiones HTTP activas.
 *   5. Cierra el pool de PostgreSQL y sale con código 0.
 */

type EstadoApagado = {
  apagando: boolean;
  peticionesActivas: number;
  esperandoCero: Array<() => void>;
  sigtermRegistrado: boolean;
  apagadoEnCurso: Promise<void> | null;
};

const g = globalThis as typeof globalThis & {
  qatuEstadoApagado?: EstadoApagado;
  qatuRequestContext?: AsyncLocalStorage<{ requestId: string }>;
};

function estado(): EstadoApagado {
  if (!g.qatuEstadoApagado) {
    g.qatuEstadoApagado = {
      apagando: false,
      peticionesActivas: 0,
      esperandoCero: [],
      sigtermRegistrado: false,
      apagadoEnCurso: null,
    };
  }
  return g.qatuEstadoApagado;
}

function contextoPeticion() {
  if (!g.qatuRequestContext) {
    g.qatuRequestContext = new AsyncLocalStorage<{ requestId: string }>();
  }
  return g.qatuRequestContext;
}

export function obtenerRequestIdActual(): string | undefined {
  return contextoPeticion().getStore()?.requestId;
}

export function estaApagando(): boolean {
  return estado().apagando;
}

export function marcarApagando(): void {
  estado().apagando = true;
}

export function reiniciarEstadoApagadoParaPruebas(): void {
  const st = estado();
  st.apagando = false;
  st.peticionesActivas = 0;
  st.esperandoCero = [];
  st.apagadoEnCurso = null;
}

export function contarPeticionesActivas(): number {
  return estado().peticionesActivas;
}

export async function conPeticionActiva<T>(fn: () => Promise<T>, requestId?: string): Promise<T> {
  const st = estado();
  st.peticionesActivas += 1;
  try {
    if (requestId) {
      return await contextoPeticion().run({ requestId }, fn);
    }
    return await fn();
  } finally {
    st.peticionesActivas = Math.max(0, st.peticionesActivas - 1);
    if (st.peticionesActivas === 0 && st.esperandoCero.length > 0) {
      const listeners = st.esperandoCero.splice(0, st.esperandoCero.length);
      for (const resolver of listeners) resolver();
    }
  }
}

export async function esperarPeticionesActivas(maxEsperaMs = 10_000): Promise<boolean> {
  const st = estado();
  if (st.peticionesActivas <= 0) return true;
  return new Promise<boolean>(resolve => {
    let terminado = false;
    const timer = setTimeout(() => {
      if (terminado) return;
      terminado = true;
      resolve(st.peticionesActivas <= 0);
    }, maxEsperaMs);
    timer.unref?.();
    st.esperandoCero.push(() => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      resolve(true);
    });
  });
}

export async function ejecutarSecuenciaApagado(
  cerrarPool: () => Promise<void>,
  opciones?: { drenajeMs?: number; maxCicloMs?: number; maxActivasMs?: number },
): Promise<void> {
  const st = estado();
  if (st.apagadoEnCurso) return st.apagadoEnCurso;

  const drenajeEnv = Number(process.env.QATU_DRENAJE_MS ?? 5000);
  const drenajeMs = opciones?.drenajeMs ?? (Number.isFinite(drenajeEnv) ? Math.max(0, Math.min(30_000, drenajeEnv)) : 5000);
  const maxCicloMs = opciones?.maxCicloMs ?? 5_000;
  const maxActivasMs = opciones?.maxActivasMs ?? 10_000;

  st.apagadoEnCurso = (async () => {
    // 1. Responder 503 en salud inmediatamente para que Caddy retire la instancia
    marcarApagando();

    // 2. Drenar peticiones que todavía lleguen durante QATU_DRENAJE_MS
    if (drenajeMs > 0) {
      await new Promise(r => setTimeout(r, drenajeMs));
    }

    // 3. Detener el ciclo de fondo en un máximo de 5 s
    await detenerCiclo(maxCicloMs).catch(() => {});

    // 4. Esperar peticiones HTTP activas hasta 10 s
    await esperarPeticionesActivas(maxActivasMs);

    // 5. Cerrar el pool de PostgreSQL
    await cerrarPool().catch(() => {});
  })();

  return st.apagadoEnCurso;
}

export function registrarManejadorApagado(cerrarPool: () => Promise<void>): void {
  const st = estado();
  if (st.sigtermRegistrado || process.env.NODE_ENV !== "production") return;
  st.sigtermRegistrado = true;

  const manejarSenal = () => {
    void ejecutarSecuenciaApagado(cerrarPool).finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGTERM", manejarSenal);
  process.once("SIGINT", manejarSenal);
}
