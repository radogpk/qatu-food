export interface OpcionProducto {
  id: string;
  nombre: string;
  deltaCentimos: number;
  disponible: boolean;
}

export interface GrupoOpciones {
  id: string;
  nombre: string;
  min: number;
  max: number;
  opciones: OpcionProducto[];
}

export interface SeleccionGrupo {
  grupoId: string;
  opcionIds: string[];
}

export interface OpcionElegida {
  grupoId: string;
  grupoNombre: string;
  opcionId: string;
  opcionNombre: string;
  deltaCentimos: number;
}

export type CodigoErrorVariante = "OPCIONES_INVALIDAS" | "AGOTADO";

const MAX_GRUPOS = 20;
const MAX_OPCIONES_POR_GRUPO = 30;
const PATRON_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function crearSlug(texto: string, usados: Set<string>, respaldo: string): string {
  const base = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || respaldo;
  let candidato = base;
  let indice = 2;
  while (usados.has(candidato)) {
    candidato = `${base.slice(0, 48)}-${indice}`;
    indice += 1;
  }
  usados.add(candidato);
  return candidato;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

export function validarGruposOpciones(
  entrada: unknown,
  productoDisponible: boolean,
  crearError: (mensaje: string) => Error = mensaje => new Error(mensaje),
): GrupoOpciones[] {
  if (!Array.isArray(entrada)) {
    throw crearError("Envía los grupos de opciones como una lista.");
  }
  if (entrada.length > MAX_GRUPOS) {
    throw crearError(`Cada plato admite como máximo ${MAX_GRUPOS} grupos de opciones.`);
  }
  const grupoIds = new Set<string>();
  const grupoNombres = new Set<string>();

  return entrada.map((item, indiceGrupo) => {
    if (!esObjeto(item)) {
      throw crearError("Revisa el formato de cada grupo de opciones.");
    }
    if (typeof item.nombre !== "string" || !item.nombre.trim() || item.nombre.trim().length > 80) {
      throw crearError("Escribe un nombre de entre 1 y 80 caracteres para cada grupo.");
    }
    const nombre = item.nombre.trim();
    const claveNombre = nombre.toLowerCase();
    if (grupoNombres.has(claveNombre)) {
      throw crearError(`No repitas el nombre del grupo "${nombre}".`);
    }
    grupoNombres.add(claveNombre);

    let id: string;
    if (item.id === undefined) {
      id = crearSlug(nombre, grupoIds, `grupo-${indiceGrupo + 1}`);
    } else if (typeof item.id !== "string" || !PATRON_ID.test(item.id)) {
      throw crearError(`Identificador inválido en el grupo "${nombre}".`);
    } else {
      if (grupoIds.has(item.id)) {
        throw crearError(`El identificador de grupo "${item.id}" está repetido.`);
      }
      id = item.id;
      grupoIds.add(id);
    }

    if (!Array.isArray(item.opciones) || item.opciones.length === 0) {
      throw crearError(`Agrega al menos una opción en el grupo "${nombre}".`);
    }
    if (item.opciones.length > MAX_OPCIONES_POR_GRUPO) {
      throw crearError(`El grupo "${nombre}" admite como máximo ${MAX_OPCIONES_POR_GRUPO} opciones.`);
    }

    const opcionIds = new Set<string>();
    const opcionNombres = new Set<string>();
    const opciones: OpcionProducto[] = item.opciones.map((rawOp, indiceOp) => {
      if (!esObjeto(rawOp)) {
        throw crearError(`Revisa el formato de las opciones en "${nombre}".`);
      }
      if (typeof rawOp.nombre !== "string" || !rawOp.nombre.trim() || rawOp.nombre.trim().length > 80) {
        throw crearError(`Escribe un nombre de entre 1 y 80 caracteres para cada opción de "${nombre}".`);
      }
      const nombreOp = rawOp.nombre.trim();
      const claveOp = nombreOp.toLowerCase();
      if (opcionNombres.has(claveOp)) {
        throw crearError(`No repitas la opción "${nombreOp}" dentro de "${nombre}".`);
      }
      opcionNombres.add(claveOp);

      let idOp: string;
      if (rawOp.id === undefined) {
        idOp = crearSlug(nombreOp, opcionIds, `op-${indiceOp + 1}`);
      } else if (typeof rawOp.id !== "string" || !PATRON_ID.test(rawOp.id)) {
        throw crearError(`Identificador inválido en la opción "${nombreOp}".`);
      } else {
        if (opcionIds.has(rawOp.id)) {
          throw crearError(`El identificador "${rawOp.id}" está repetido en "${nombre}".`);
        }
        idOp = rawOp.id;
        opcionIds.add(idOp);
      }

      if (
        typeof rawOp.deltaCentimos !== "number" ||
        !Number.isSafeInteger(rawOp.deltaCentimos) ||
        rawOp.deltaCentimos < 0 ||
        rawOp.deltaCentimos > 2147483647
      ) {
        throw crearError(`El recargo de "${nombreOp}" debe ser un monto entero no negativo en céntimos.`);
      }

      const disponible = rawOp.disponible === undefined ? true : rawOp.disponible;
      if (typeof disponible !== "boolean") {
        throw crearError(`Indica si la opción "${nombreOp}" está disponible.`);
      }
      return { id: idOp, nombre: nombreOp, deltaCentimos: rawOp.deltaCentimos, disponible };
    });

    const min = item.min;
    const max = item.max;
    if (typeof min !== "number" || !Number.isSafeInteger(min) || min < 0) {
      throw crearError(`El mínimo de "${nombre}" debe ser un entero mayor o igual a 0.`);
    }
    if (typeof max !== "number" || !Number.isSafeInteger(max) || max < 1) {
      throw crearError(`El máximo de "${nombre}" debe ser al menos 1.`);
    }
    if (min > max) {
      throw crearError(`En "${nombre}", el mínimo no puede superar al máximo.`);
    }
    if (max > opciones.length) {
      throw crearError(`En "${nombre}", el máximo (${max}) supera las opciones configuradas (${opciones.length}).`);
    }

    const disponibles = opciones.filter(op => op.disponible).length;
    if (productoDisponible && disponibles < min) {
      throw crearError(
        `El grupo "${nombre}" exige ${min} opción(es), pero solo tiene ${disponibles} disponible(s).`,
      );
    }

    return { id, nombre, min, max, opciones };
  });
}

export function normalizarSeleccion(seleccion: SeleccionGrupo[]): SeleccionGrupo[] {
  return seleccion
    .filter(item => item.opcionIds.length > 0)
    .map(item => ({
      grupoId: item.grupoId,
      opcionIds: [...item.opcionIds].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.grupoId.localeCompare(b.grupoId));
}

export function claveDeLinea(productId: string, seleccion: SeleccionGrupo[] = []): string {
  const normalizada = normalizarSeleccion(seleccion);
  if (!normalizada.length) return productId;
  const firma = normalizada
    .map(g => `${encodeURIComponent(g.grupoId)}=${g.opcionIds.map(id => encodeURIComponent(id)).join(",")}`)
    .join(";");
  return `${productId}::${firma}`;
}

export function etiquetarOpciones(selectedOptions: OpcionElegida[]): string {
  if (!selectedOptions.length) return "";
  const agrupado = new Map<string, { nombre: string; opciones: string[] }>();
  for (const op of selectedOptions) {
    const grupo = agrupado.get(op.grupoId) ?? { nombre: op.grupoNombre, opciones: [] };
    grupo.opciones.push(op.opcionNombre);
    agrupado.set(op.grupoId, grupo);
  }
  return Array.from(agrupado.values())
    .map(g => `${g.nombre}: ${g.opciones.join(", ")}`)
    .join(" · ");
}

export function formatearNombreLinea(baseNombre: string, selectedOptions: OpcionElegida[]): string {
  const detalle = etiquetarOpciones(selectedOptions);
  return detalle ? `${baseNombre} (${detalle})` : baseNombre;
}

export function resolverOpciones(
  productId: string,
  baseNombre: string,
  baseCentimos: number,
  grupos: GrupoOpciones[],
  seleccionCruda: unknown,
  crearError: (codigo: CodigoErrorVariante, mensaje: string, detalle?: Record<string, unknown>) => Error,
): {
  lineKey: string;
  name: string;
  unitCents: number;
  options: SeleccionGrupo[];
  selectedOptions: OpcionElegida[];
} {
  const mapaEntrada = new Map<string, string[]>();
  if (seleccionCruda !== undefined && seleccionCruda !== null) {
    if (!Array.isArray(seleccionCruda)) {
      throw crearError("OPCIONES_INVALIDAS", "Revisa las opciones elegidas para " + baseNombre + ".", { productId });
    }
    const gruposCatalogo = new Set(grupos.map(g => g.id));
    for (const item of seleccionCruda) {
      if (!esObjeto(item) || typeof item.grupoId !== "string" || !item.grupoId || !Array.isArray(item.opcionIds)) {
        throw crearError("OPCIONES_INVALIDAS", "Revisa las opciones elegidas para " + baseNombre + ".", { productId });
      }
      if (mapaEntrada.has(item.grupoId)) {
        throw crearError("OPCIONES_INVALIDAS", `No repitas el grupo de opciones en ${baseNombre}.`, { productId });
      }
      if (!gruposCatalogo.has(item.grupoId)) {
        throw crearError("OPCIONES_INVALIDAS", `Una configuración de ${baseNombre} cambió en la carta. Revísalo antes de confirmar.`, { productId });
      }
      const unicas = new Set<string>();
      const ids: string[] = [];
      for (const opId of item.opcionIds) {
        if (typeof opId !== "string" || !opId) {
          throw crearError("OPCIONES_INVALIDAS", "Elige opciones válidas para " + baseNombre + ".", { productId });
        }
        if (unicas.has(opId)) {
          throw crearError("OPCIONES_INVALIDAS", `No puedes repetir una misma opción dentro de un grupo en ${baseNombre}.`, { productId });
        }
        unicas.add(opId);
        ids.push(opId);
      }
      mapaEntrada.set(item.grupoId, ids);
    }
  }

  const selectedOptions: OpcionElegida[] = [];
  const seleccionCanon: SeleccionGrupo[] = [];

  for (const grupo of grupos) {
    const elegidasIds = mapaEntrada.get(grupo.id) ?? [];
    const opcionesPorId = new Map(grupo.opciones.map(op => [op.id, op]));
    const setElegidas = new Set(elegidasIds);

    for (const opId of elegidasIds) {
      const op = opcionesPorId.get(opId);
      if (!op) {
        throw crearError(
          "OPCIONES_INVALIDAS",
          `Una opción elegida en "${grupo.nombre}" de ${baseNombre} ya no forma parte de la carta.`,
          { productId, grupoId: grupo.id, opcionId: opId },
        );
      }
      if (!op.disponible) {
        throw crearError(
          "AGOTADO",
          `La opción ${op.nombre} de ${baseNombre} está agotada. Retírala o elige otra para continuar.`,
          { productId, grupoId: grupo.id, opcionId: op.id },
        );
      }
    }

    if (elegidasIds.length < grupo.min) {
      throw crearError(
        "OPCIONES_INVALIDAS",
        `Elige al menos ${grupo.min} opción(es) en "${grupo.nombre}" para ${baseNombre}.`,
        { productId, grupoId: grupo.id },
      );
    }
    if (elegidasIds.length > grupo.max) {
      throw crearError(
        "OPCIONES_INVALIDAS",
        `El grupo "${grupo.nombre}" de ${baseNombre} admite como máximo ${grupo.max} opción(es).`,
        { productId, grupoId: grupo.id },
      );
    }

    const elegidasOrdenadas = grupo.opciones.filter(op => setElegidas.has(op.id));
    if (elegidasOrdenadas.length > 0) {
      seleccionCanon.push({ grupoId: grupo.id, opcionIds: elegidasOrdenadas.map(op => op.id) });
      for (const op of elegidasOrdenadas) {
        selectedOptions.push({
          grupoId: grupo.id,
          grupoNombre: grupo.nombre,
          opcionId: op.id,
          opcionNombre: op.nombre,
          deltaCentimos: op.deltaCentimos,
        });
      }
    }
  }

  let recargo = 0;
  for (const op of selectedOptions) {
    recargo += op.deltaCentimos;
  }
  const unitCents = baseCentimos + recargo;
  if (!Number.isSafeInteger(unitCents) || unitCents < 0 || unitCents > 2147483647) {
    throw crearError("OPCIONES_INVALIDAS", `El total calculado para ${baseNombre} excede el límite permitido.`, { productId });
  }

  const options = normalizarSeleccion(seleccionCanon);
  return {
    lineKey: claveDeLinea(productId, options),
    name: formatearNombreLinea(baseNombre, selectedOptions),
    unitCents,
    options,
    selectedOptions,
  };
}

export function precioVarianteCentimos(
  baseCentimos: number,
  grupos: GrupoOpciones[],
  seleccion: Record<string, string[]>,
): number {
  let recargo = 0;
  for (const grupo of grupos) {
    const elegidas = new Set(seleccion[grupo.id] ?? []);
    for (const op of grupo.opciones) {
      if (elegidas.has(op.id)) recargo += op.deltaCentimos;
    }
  }
  return baseCentimos + recargo;
}
