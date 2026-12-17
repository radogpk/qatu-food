// Lógica pura de los avisos: sin acceso al navegador ni a la base, para probarla en Node.

/**
 * Compara las claves pendientes actuales con las conocidas.
 * La primera consulta (conocidas = null) solo fija la base: no genera avisos.
 */
export function detectarNuevas(conocidas: ReadonlySet<string> | null, actuales: readonly string[]) {
  const siguiente = new Set(actuales);
  const nuevas = conocidas === null ? [] : actuales.filter(clave => !conocidas.has(clave));
  return { nuevas, conocidas: siguiente };
}

/** Antepone «(n) » al título base; sin pendientes devuelve el título base. */
export function tituloConContador(base: string, pendientes: number) {
  const limpio = base.replace(/^\(\d+\)\s+/, "");
  return pendientes > 0 ? `(${pendientes}) ${limpio}` : limpio;
}

/** Devuelve el celular peruano en formato internacional sin «+» (51 + 9 dígitos) o null. */
export function celularPeruano(contacto: string | null | undefined): string | null {
  if (!contacto) return null;
  const digitos = contacto.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  const local = /^51\d{9}$/.test(digitos) ? digitos.slice(2) : digitos;
  return /^9\d{8}$/.test(local) ? "51" + local : null;
}

/** Enlace manual de WhatsApp con mensaje prellenado. No envía nada: lo abre la persona. */
export function enlaceWhatsApp(contacto: string | null | undefined, mensaje: string): string | null {
  const numero = celularPeruano(contacto);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

const textoEstado: Record<string, string> = {
  recibido: "fue recibido", confirmado: "fue aceptado", "en preparación": "está en preparación",
  listo: "está listo", recogido: "fue recogido", entregado: "fue entregado",
  rechazado: "no pudo ser atendido", cancelado: "fue cancelado",
};

export function mensajeWhatsApp(datos: { comprador?: string | null; comercio: string; referencia: string; estado: string; modo?: string }) {
  const saludo = datos.comprador ? `Hola ${datos.comprador.split(/\s+/)[0]}` : "Hola";
  const estado = textoEstado[datos.estado] ?? `está ${datos.estado}`;
  const listo = datos.estado === "listo" ? (datos.modo === "delivery" ? " y pronto sale con el repartidor" : " para recoger") : "";
  return `${saludo}, te escribimos de ${datos.comercio}. Tu pedido ${datos.referencia} ${estado}${listo}.`;
}
