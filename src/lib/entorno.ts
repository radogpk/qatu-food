// 027 · Variables de entorno de Qatu Food. El nombre oficial es QATU_<NOMBRE>. AYP_<NOMBRE> se acepta como alias
// temporal para instalaciones anteriores al cambio de nombre (7 dic 2026); si existen las dos, gana QATU_.
// `scripts/comprobar-publicacion.mjs` bloquea una configuración donde ambas difieran.
export function env(nombre: string): string | undefined {
  const qatu = process.env["QATU_" + nombre];
  return qatu !== undefined ? qatu : process.env["AYP_" + nombre];
}
