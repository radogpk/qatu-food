import { env } from "../lib/entorno";
// 026 · Verticales de la plataforma y tipos de cocina. El icono es un nombre estable que cada cliente traduce
// a su propio dibujo (Material Symbols en la app, SVG propio en la web).

export interface Vertical { slug: string; nombre: string; icono: string; tienda: boolean; aviso?: string }
export interface Cocina { slug: string; nombre: string; icono: string }

export const VERTICALES: Vertical[] = [
  { slug: "restaurantes", nombre: "Restaurantes", icono: "restaurante", tienda: false },
  { slug: "mercado", nombre: "Mercado", icono: "mercado", tienda: true },
  { slug: "bodegas", nombre: "Bodegas", icono: "bodega", tienda: true },
  { slug: "licoreria", nombre: "Licorería", icono: "licoreria", tienda: true,
    aviso: "Venta solo a mayores de 18 años. Prohibida la venta de bebidas alcohólicas a menores de edad (Ley 28681). Al recibir se puede pedir tu DNI." },
  { slug: "farmacia", nombre: "Farmacia", icono: "farmacia", tienda: true,
    aviso: "Solo productos de venta libre. Los medicamentos con receta se compran en la botica presentando la receta." },
  { slug: "pasteleria", nombre: "Pastelería y café", icono: "pasteleria", tienda: false },
  { slug: "mascotas", nombre: "Mascotas", icono: "mascotas", tienda: true },
];

/** Encargos con el aliado: aún no es un servicio de compra; la app lo presenta como próximo. */
export const ENVIOS = { slug: "envios", nombre: "Envíos", icono: "envios",
  detalle: "Encargos punto a punto con el aliado de reparto, con precio por distancia." };

export const COCINAS: Cocina[] = [
  { slug: "pollo-a-la-brasa", nombre: "Pollo a la brasa", icono: "pollo" },
  { slug: "pizza", nombre: "Pizza", icono: "pizza" },
  { slug: "hamburguesas", nombre: "Hamburguesas", icono: "hamburguesa" },
  { slug: "chifa", nombre: "Chifa", icono: "chifa" },
  { slug: "ayacuchana", nombre: "Comida ayacuchana", icono: "olla" },
  { slug: "ceviches", nombre: "Ceviches", icono: "pescado" },
  { slug: "parrillas", nombre: "Parrillas", icono: "parrilla" },
  { slug: "postres", nombre: "Postres", icono: "postre" },
  { slug: "saludable", nombre: "Saludable", icono: "saludable" },
  { slug: "cafe", nombre: "Café", icono: "cafe" },
];

export const SLUGS_VERTICAL = new Set(VERTICALES.map(v => v.slug));
export const SLUGS_COCINA = new Set(COCINAS.map(c => c.slug));

/** Los comercios de la semilla de demostración solo se muestran fuera de producción o con QATU_DEMO=1. */
export function demoVisible(): boolean {
  return process.env.NODE_ENV !== "production" || env("DEMO") === "1";
}

/** Búsquedas sugeridas cuando el comprador abre «Buscar» sin historial. */
export const BUSQUEDAS_POPULARES = ["Pollo a la brasa", "Pizza", "Puca picante", "Chaufa", "Hamburguesa", "Cerveza", "Torta", "Paracetamol"];
