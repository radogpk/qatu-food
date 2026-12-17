const CLAVES_SENSIBLES = new Set([
  "telefono", "phone", "buyer_phone", "buyer_contact", "contacto", "celular",
  "nombre", "name", "buyer_name", "direccion", "address", "destination",
  "token", "carttoken", "trackingtoken", "password", "clave", "codigo", "code", "secret", "secreto",
]);

export function enmascararPii(texto: string): string {
  return texto
    // Tokens largos hex / base64url / JWT
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "***")
    // Teléfonos peruanos de 9 dígitos (o con +51)
    .replace(/(?:\+?51[\s-]?)?\b9\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, "9******")
    // Correos electrónicos
    .replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, "$1***@$2");
}

export function enmascararObjeto(valor: unknown, claveActual = ""): unknown {
  if (valor === null || valor === undefined) return valor;
  if (typeof valor === "string") {
    if (CLAVES_SENSIBLES.has(claveActual.toLowerCase())) {
      return valor.length <= 3 ? "***" : `${valor.slice(0, 2)}***`;
    }
    return enmascararPii(valor);
  }
  if (Array.isArray(valor)) return valor.map(item => enmascararObjeto(item, claveActual));
  if (typeof valor === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      out[k] = enmascararObjeto(v, k);
    }
    return out;
  }
  return valor;
}

export function registrarEvento(
  nivel: "info" | "warn" | "error",
  datos: {
    requestId?: string;
    ruta?: string;
    estado?: number;
    ms?: number;
    evento?: string;
    detalle?: unknown;
  },
) {
  const linea = enmascararObjeto({
    nivel,
    hora: new Date().toISOString(),
    requestId: datos.requestId ?? "-",
    ruta: datos.ruta ?? "-",
    estado: datos.estado ?? 200,
    ms: datos.ms ?? 0,
    ...(datos.evento ? { evento: datos.evento } : {}),
    ...(datos.detalle !== undefined ? { detalle: datos.detalle } : {}),
  });
  const json = JSON.stringify(linea);
  if (nivel === "error") console.error(json);
  else if (nivel === "warn") console.warn(json);
  else if (process.env.QATU_LOG_INFO === "1") console.info(json);
}
