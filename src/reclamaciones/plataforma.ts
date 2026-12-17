import { env } from "../lib/entorno";
import { MARCA } from '../marca';
// Identidad de Qatu Food como proveedor del servicio de plataforma en el Libro de Reclamaciones.
// PENDIENTE DE DECISIÓN DEL FUNDADOR: razón social, RUC y domicilio reales. Mientras tanto se muestran como pendientes.
const RUC = env("RUC");
export const PROVEEDOR_PLATAFORMA = {
  razonSocial: env("RAZON_SOCIAL") || `${MARCA.nombre} (razón social pendiente de constitución)`,
  ruc: RUC && /^(10|15|17|20)\d{9}$/.test(RUC) ? RUC : null,
  domicilio: env("DOMICILIO") || "Huamanga, Ayacucho (domicilio fiscal pendiente)",
  nombreComercial: MARCA.nombre,
};
