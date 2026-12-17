export class Fallo extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); }
}

export async function api<T>(ruta: string, method = "GET", datos?: unknown): Promise<T> {
  const archivo = datos instanceof FormData;
  const respuesta = await fetch("/api/v1/gestion/" + ruta, {
    method, cache: "no-store", credentials: "same-origin",
    headers: datos === undefined || archivo ? undefined : { "Content-Type": "application/json" },
    body: archivo ? datos : datos === undefined ? undefined : JSON.stringify(datos),
  }).catch(() => { throw new Error("Se perdió la conexión con el panel. Vuelve a intentarlo."); });
  const resultado = await respuesta.json().catch(() => { throw new Error("El panel recibió una respuesta incompleta. Vuelve a intentarlo."); });
  if (!respuesta.ok) throw new Fallo(respuesta.status, resultado.error ?? "No se pudo cargar el panel.");
  return resultado;
}
