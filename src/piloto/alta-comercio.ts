import { randomBytes, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";

type Base = Pool | PoolClient;

export type PlatoImportado = {
  nombre: string;
  precioCentimos: number;
  categoria: string;
  descripcion: string;
  foto: string;
};

export type ErrorFilaImportacion = {
  fila: number;
  motivo: string;
  crudo: string;
};

export function plantillaCartaCsv(): string {
  return [
    "nombre,precio_soles,categoria,descripcion,foto",
    "Pollo a la brasa 1/4,22.50,Brasas,Con papas fritas y ensalada,pollo-cuarto.webp",
    "Chicha morada 1L,10.00,Bebidas,Preparada al día con maíz morado,chicha.webp",
  ].join("\n");
}

function dividirLineaCsv(linea: string, sep: string): string[] {
  const cols: string[] = [];
  let actual = "";
  let enComillas = false;
  for (let i = 0; i < linea.length; i += 1) {
    const c = linea[i];
    if (c === '"') {
      if (enComillas && linea[i + 1] === '"') {
        actual += '"';
        i += 1;
      } else {
        enComillas = !enComillas;
      }
    } else if (c === sep && !enComillas) {
      cols.push(actual.trim());
      actual = "";
    } else {
      actual += c;
    }
  }
  cols.push(actual.trim());
  return cols;
}

export function previsualizarCartaCsv(contenido: string): {
  validas: PlatoImportado[];
  errores: ErrorFilaImportacion[];
  totalFilas: number;
} {
  const limpio = String(contenido ?? "").replace(/^\uFEFF/, "");
  const lineas = limpio.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lineas.length < 2) {
    return { validas: [], errores: [{ fila: 1, motivo: "El archivo debe tener cabecera y al menos un plato.", crudo: "" }], totalFilas: 0 };
  }
  const sep = lineas[0].includes(";") && !lineas[0].includes(",") ? ";" : ",";
  const cab = dividirLineaCsv(lineas[0], sep).map(h => h.toLowerCase());
  const idxNombre = cab.findIndex(h => ["nombre", "name", "plato"].includes(h));
  const idxPrecio = cab.findIndex(h => ["precio_soles", "precio", "price"].includes(h));
  const idxCat = cab.findIndex(h => ["categoria", "category"].includes(h));
  const idxDesc = cab.findIndex(h => ["descripcion", "description"].includes(h));
  const idxFoto = cab.findIndex(h => ["foto", "imagen", "photo"].includes(h));

  if (idxNombre === -1 || idxPrecio === -1) {
    return {
      validas: [],
      errores: [{ fila: 1, motivo: "Faltan columnas obligatorias: nombre y precio_soles.", crudo: lineas[0] }],
      totalFilas: lineas.length - 1,
    };
  }

  const validas: PlatoImportado[] = [];
  const errores: ErrorFilaImportacion[] = [];
  for (let i = 1; i < lineas.length; i += 1) {
    const crudo = lineas[i];
    const cols = dividirLineaCsv(crudo, sep);
    const nombre = (cols[idxNombre] ?? "").trim();
    const precioStr = (cols[idxPrecio] ?? "").replace(",", ".").trim();
    const precioNum = Number(precioStr);
    const categoria = (idxCat >= 0 ? cols[idxCat] : "Platos")?.trim() || "Platos";
    const descripcion = (idxDesc >= 0 ? cols[idxDesc] : "")?.trim() || "";
    const foto = (idxFoto >= 0 ? cols[idxFoto] : "")?.trim() || "";

    if (!nombre || nombre.length > 100) {
      errores.push({ fila: i + 1, motivo: "Nombre vacío o mayor a 100 caracteres.", crudo });
      continue;
    }
    if (!Number.isFinite(precioNum) || precioNum <= 0 || precioNum > 5000) {
      errores.push({ fila: i + 1, motivo: "Precio inválido (debe ser > 0 y <= 5000).", crudo });
      continue;
    }
    if (categoria.length > 60) {
      errores.push({ fila: i + 1, motivo: "Categoría mayor a 60 caracteres.", crudo });
      continue;
    }
    validas.push({
      nombre,
      precioCentimos: Math.round(precioNum * 100),
      categoria,
      descripcion: descripcion.slice(0, 240),
      foto: foto.slice(0, 120),
    });
  }
  return { validas, errores, totalFilas: lineas.length - 1 };
}

/** Extrae entradas de un ZIP (.xlsx) usando solo node:zlib. */
function leerEntradasZip(buf: Buffer): Map<string, string> {
  const archivos = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compresion = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nombre = buf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const inicioDatos = offset + 30 + nameLen + extraLen;
    const crudo = buf.subarray(inicioDatos, inicioDatos + compSize);
    offset = inicioDatos + compSize;
    try {
      const contenido = compresion === 0 ? crudo : compresion === 8 ? inflateRawSync(crudo) : null;
      if (contenido) archivos.set(nombre, contenido.toString("utf8"));
    } catch {
      // Ignorar entradas ilegibles
    }
  }
  return archivos;
}

export function previsualizarCartaBuffer(nombreArchivo: string, buffer: Buffer) {
  if (buffer.length > 2 * 1024 * 1024) {
    throw new PurchaseError(400, "ARCHIVO_GRANDE", "El archivo de carta no debe superar 2 MB.");
  }
  const lower = nombreArchivo.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    const entradas = leerEntradasZip(buffer);
    const sheet = entradas.get("xl/worksheets/sheet1.xml");
    if (!sheet) {
      return { validas: [], errores: [{ fila: 1, motivo: "Archivo .xlsx inválido o sin hoja 1.", crudo: "" }], totalFilas: 0 };
    }
    const sharedXml = entradas.get("xl/sharedStrings.xml") ?? "";
    const shared = [...sharedXml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]);
    const filas: string[] = [];
    for (const rowM of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const celdas: string[] = [];
      for (const cM of rowM[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
        const tipoShared = /t="s"/.test(cM[1]);
        const valM = cM[2].match(/<v>([\s\S]*?)<\/v>/) ?? cM[2].match(/<t[^>]*>([\s\S]*?)<\/t>/);
        let val = valM ? valM[1] : "";
        if (tipoShared) val = shared[Number(val)] ?? "";
        celdas.push(`"${val.replace(/"/g, '""')}"`);
      }
      if (celdas.length) filas.push(celdas.join(","));
    }
    return previsualizarCartaCsv(filas.join("\n"));
  }
  return previsualizarCartaCsv(buffer.toString("utf8"));
}

export function enmascararCuentaBancaria(cuenta?: string | null): string | null {
  const limpio = String(cuenta ?? "").replace(/[^A-Za-z0-9]/g, "");
  if (!limpio) return null;
  if (limpio.length <= 4) return "*".repeat(limpio.length);
  return "*".repeat(limpio.length - 4) + limpio.slice(-4);
}

export async function registrarAltaComercioGuiada(
  pool: Pool,
  datos: {
    razonSocial: string;
    rucODni: string;
    celularCobro: string;
    cuentaBancaria?: string;
    nombreComercial: string;
    categoria: string;
    nombreSede: string;
    direccion: string;
    horario: string;
    mediosPago: string[];
    platos: PlatoImportado[];
    aceptoTerminos: boolean;
    versionLegal: string;
  },
) {
  const razonSocial = String(datos.razonSocial ?? "").trim();
  const taxId = String(datos.rucODni ?? "").replace(/\D+/g, "");
  const celular = String(datos.celularCobro ?? "").replace(/\D+/g, "");
  const nombreComercial = String(datos.nombreComercial ?? "").trim();
  const direccion = String(datos.direccion ?? "").trim();
  if (razonSocial.length < 3) throw new PurchaseError(400, "DATOS_INVALIDOS", "Ingresa la razón social o nombre completo.");
  if (taxId.length !== 8 && taxId.length !== 11) throw new PurchaseError(400, "DATOS_INVALIDOS", "El RUC (11 dígitos) o DNI (8 dígitos) no es válido.");
  if (!/^9\d{8}$/.test(celular)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Ingresa un celular Yape/Plin válido de 9 dígitos.");
  if (nombreComercial.length < 2 || direccion.length < 5) throw new PurchaseError(400, "DATOS_INVALIDOS", "Completa nombre comercial y dirección de la sede.");
  if (!Array.isArray(datos.platos) || datos.platos.length === 0) throw new PurchaseError(400, "DATOS_INVALIDOS", "Agrega o importa al menos un plato.");
  if (!datos.aceptoTerminos || !datos.versionLegal) throw new PurchaseError(400, "LEGAL_REQUERIDO", "Debes aceptar los términos para comercios.");

  const slugBase = nombreComercial.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "comercio";
  const sufijo = randomBytes(3).toString("hex");
  const merchantId = `M-${sufijo.toUpperCase()}`;
  const branchId = `S-${sufijo.toUpperCase()}`;
  const slug = `${slugBase}-${sufijo}`;
  const cuentaEnmascarada = enmascararCuentaBancaria(datos.cuentaBancaria);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO merchants(id, slug, name, category, design, domain, plan, rate_bps, published, legal_name, ruc, legal_version)
       VALUES($1, $2, $3, $4, 'general-v1', $5, 'libre', 0, false, $6, $7, $8)`,
      [merchantId, slug, nombreComercial, String(datos.categoria || "Restaurante").slice(0, 60), `${slug}.test`, razonSocial, taxId, datos.versionLegal],
    );
    await client.query(
      `INSERT INTO branches(id, merchant_id, name, address)
       VALUES($1, $2, $3, $4)`,
      [branchId, merchantId, String(datos.nombreSede || "Sede principal").slice(0, 80), direccion],
    );
    for (let i = 0; i < datos.platos.length; i += 1) {
      const p = datos.platos[i];
      const descRaw = String(p.descripcion ?? "").trim();
      const desc = descRaw.length >= 3 ? descRaw.slice(0, 160) : null;
      await client.query(
        `INSERT INTO products(id, branch_id, name, description, price_cents, aisle, available)
         VALUES($1, $2, $3, $4, $5, $6, true)`,
        [`${branchId}-P${i + 1}`, branchId, p.nombre, desc, p.precioCentimos, p.categoria || "Platos"],
      );
    }
    const { rows: [onb] } = await client.query<{ id: string }>(
      `INSERT INTO merchant_onboarding(merchant_id, step, business_name, tax_id, payout_phone, bank_account_masked, legal_version, accepted_at, payload)
       VALUES($1, 5, $2, $3, $4, $5, $6, now(), $7::jsonb) RETURNING id`,
      [
        merchantId,
        razonSocial,
        taxId,
        celular,
        cuentaEnmascarada,
        datos.versionLegal,
        JSON.stringify({ horario: datos.horario, mediosPago: datos.mediosPago, platosImportados: datos.platos.length }),
      ],
    );
    await client.query(
      `INSERT INTO legal_acceptances(actor_type, actor_ref, doc_slug, version) VALUES('comercio', $1, 'terminos-comercios', $2)`,
      [merchantId, datos.versionLegal],
    );
    await client.query("COMMIT");
    return {
      ok: true,
      onboardingId: onb.id,
      merchantId,
      branchId,
      slug,
      cuentaBancariaEnmascarada: cuentaEnmascarada,
      platosCreados: datos.platos.length,
    };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
