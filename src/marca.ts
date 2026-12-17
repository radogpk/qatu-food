// Nombre e identificadores de Qatu Food (nombre definitivo desde el 7 dic 2026). Única fuente: /marca.json.
// Para cambiarlos: editar marca.json y ejecutar `node scripts/aplicar-marca.mjs` (app, manifiestos e identificadores).
// Se conservan como alias del nombre anterior: variables AYP_* (src/lib/entorno.ts), referencias AYP-… ya emitidas,
// el esquema ayp-local:// y el código interno 'AYP' del proveedor plataforma en el Libro de Reclamaciones.
import marca from '../marca.json' with { type: 'json' };

type Marca = { nombre: string; logotipo: [string, string]; lema: string; descripcion: string;
  prefijoReferencia: string; identificadorApp: string; paqueteDart: string; esquemaLocal: string };
export const MARCA: Marca = marca as Marca;

/** Prefijo de las referencias nuevas (pedidos, despachos y hojas de la plataforma). */
export const PREFIJO_REFERENCIA = MARCA.prefijoReferencia;
/** Una referencia de pedido válida: prefijo actual o el anterior (AYP-), seguido de 6 a 20 cifras hexadecimales. */
export const REFERENCIA_PEDIDO = new RegExp(`^(${MARCA.prefijoReferencia}|AYP)-[A-F0-9]{6,20}$`, 'i');
