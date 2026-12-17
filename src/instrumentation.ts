// 030 · Ciclo de fondo del servidor: cada 3 s vence las ofertas sin respuesta (pasan al siguiente repartidor aunque nadie
// tenga abierto el portal) y envía los avisos push pendientes. Se desactiva con QATU_CICLO=0.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ iniciarCiclo }, { registrarManejadorApagado }, { cerrarPoolOrdenadamente }] = await Promise.all([
    import("./avisos/ciclo"),
    import("./lib/apagado"),
    import("./lib/db"),
  ]);
  registrarManejadorApagado(cerrarPoolOrdenadamente);
  iniciarCiclo();
}
