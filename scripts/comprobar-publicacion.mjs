// 025 · Comprueba una configuración antes de publicar. No la carga en el proceso, no se conecta a nada
// y nunca imprime valores: solo nombres de variables y motivos.
// Uso: node scripts/comprobar-publicacion.mjs --env <archivo> [--consultar-base] [--base <url>] [--json]
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { opcionesConexionPg } from "./db.mjs";

export async function contarDatosPruebaEnBase(dbUrl) {
  const pool = new pg.Pool({
    ...opcionesConexionPg(new URL(dbUrl)),
    connectionTimeoutMillis: 4000,
    query_timeout: 5000,
  });
  try {
    const { rows: [row] } = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM merchants WHERE es_prueba = true) AS comercios,
        (SELECT count(*)::int FROM delivery_riders WHERE es_prueba = true) AS repartidores,
        (SELECT count(*)::int FROM orders WHERE es_prueba = true) AS pedidos
    `);
    return {
      comerciosPrueba: Number(row?.comercios ?? 0),
      repartidoresPrueba: Number(row?.repartidores ?? 0),
      pedidosPrueba: Number(row?.pedidos ?? 0),
    };
  } finally {
    await pool.end().catch(() => {});
  }
}

// Proveedores reales con código en src/proveedores/. Los del piloto mínimo (manual / ninguno) también son válidos.
export const PROVEEDORES_IMPLEMENTADOS = { comprobantes: [], pagos: [], push: [] };
export const PROVEEDORES_PILOTO = { comprobantes: ["manual"], pagos: ["ninguno"], push: ["ninguno", "webpush"] };

export function leerEntorno(texto) {
  const entorno = {};
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(linea);
    if (!m || /^\s*#/.test(linea)) continue;
    let valor = m[2].trim();
    if (/^(["']).*\1$/.test(valor)) valor = valor.slice(1, -1);
    else valor = valor.replace(/\s+#.*$/, "");
    entorno[m[1]] = valor;
  }
  return entorno;
}

/** 027 · QATU_<NOMBRE> es el nombre oficial; AYP_<NOMBRE> se acepta como alias temporal (si falta QATU_). */
export function conAlias(entorno) {
  const resultado = { ...entorno };
  for (const [clave, valor] of Object.entries(entorno)) {
    const m = /^AYP_([A-Z0-9_]+)$/.exec(clave);
    if (m && resultado["QATU_" + m[1]] === undefined) resultado["QATU_" + m[1]] = valor;
  }
  return resultado;
}

export function comprobar(original, opciones = {}) {
  const bloqueos = [];
  const b = (variable, motivo) => bloqueos.push({ variable, motivo });
  // Un mismo ajuste con dos valores distintos (QATU_ y su alias AYP_) es ambiguo: se corrige antes de publicar.
  for (const [clave, valor] of Object.entries(original)) {
    const m = /^AYP_([A-Z0-9_]+)$/.exec(clave);
    if (m && original["QATU_" + m[1]] !== undefined && original["QATU_" + m[1]] !== valor)
      b(clave, `tiene otro valor que QATU_${m[1]}; deja solo QATU_${m[1]}`);
  }
  const entorno = conAlias(original);

  const db = entorno.DATABASE_URL;
  if (!db) b("DATABASE_URL", "falta la base de datos");
  else {
    let url = null;
    try { url = new URL(db); } catch { b("DATABASE_URL", "no es una dirección válida"); }
    if (url) {
      const host = url.hostname.replace(/^\[|\]$/g, "");
      if (["127.0.0.1", "localhost", "::1"].includes(host)) b("DATABASE_URL", "apunta a la base de datos local del equipo");
      if (/CAMBIAR|ejemplo|SoloLocal/i.test(decodeURIComponent(url.password))) b("DATABASE_URL", "usa la clave de ejemplo");
      if (url.username === "ayp_dev" || /_dev$|_test$|ensayo/i.test(url.pathname)) b("DATABASE_URL", "usa la base o el usuario de desarrollo");
      if (!/sslmode=(require|verify-ca|verify-full)/.test(url.search) && !["127.0.0.1", "localhost", "::1"].includes(host))
        b("DATABASE_URL", "no exige TLS (sslmode=require o superior)");
    }
  }

  for (const [tipo, variable] of [["comprobantes", "QATU_PROVEEDOR_COMPROBANTES"], ["pagos", "QATU_PROVEEDOR_PAGOS"], ["push", "QATU_PROVEEDOR_PUSH"]]) {
    const valor = (entorno[variable] ?? "").trim() || "simulado";
    if (valor === "simulado") b(variable, `el proveedor de ${tipo} es simulado`);
    else if (!PROVEEDORES_IMPLEMENTADOS[tipo].includes(valor) && !PROVEEDORES_PILOTO[tipo].includes(valor)) {
      b(variable, `el proveedor de ${tipo} indicado no está implementado`);
    }
  }

  if (entorno.QATU_PASARELA_SIMULADA === "1") b("QATU_PASARELA_SIMULADA", "habilita la pasarela simulada: un dueño podría dar por pagada su mensualidad");
  if (entorno.QATU_DEMO === "1") b("QATU_DEMO", "muestra los comercios ficticios de la semilla y abre /demo con entrada directa a cuentas de prueba");
  if (entorno.QATU_CORS_LOCAL === "1") b("QATU_CORS_LOCAL", "abre la API a orígenes localhost para la vista de la app en el navegador");
  const secreto = entorno.QATU_PASARELA_SECRETO ?? "";
  if (secreto.length < 32) b("QATU_PASARELA_SECRETO", secreto ? "tiene menos de 32 caracteres" : "falta el secreto de firma de la pasarela");
  if (entorno.QATU_SIN_LIMITE === "1") b("QATU_SIN_LIMITE", "desactiva los límites de intentos");
  if (entorno.QATU_RELOJ_PRUEBA) b("QATU_RELOJ_PRUEBA", "fija el reloj de pruebas en lugar de la hora real");
  if (entorno.QATU_PRUEBAS_URL) b("QATU_PRUEBAS_URL", "habilita el reloj fijo de pruebas en producción");
  if (entorno.QATU_ENSAYO_LOCAL === "1" || entorno.AYP_ENSAYO_LOCAL === "1") b("QATU_ENSAYO_LOCAL", "permite autoconfirmación de ensayo local en crear-admin");
  if (entorno.QATU_DEPURAR) b("QATU_DEPURAR", "escribe errores completos en el registro");
  if (!existsSync("datos/mapa/grafo.json") || !existsSync("datos/mapa/indice.json")) {
    b("DATOS_MAPA", "falta datos/mapa/grafo.json o datos/mapa/indice.json para rutas y búsqueda local");
  }
  if (entorno.NODE_ENV && entorno.NODE_ENV !== "production") b("NODE_ENV", "no es production");

  const publica = entorno.QATU_URL_PUBLICA;
  if (!publica) b("QATU_URL_PUBLICA", "falta la dirección pública");
  else {
    let url = null;
    try { url = new URL(publica); } catch { b("QATU_URL_PUBLICA", "no es una dirección válida"); }
    if (url && url.protocol !== "https:") b("QATU_URL_PUBLICA", "no es HTTPS: las cookies de sesión no llevarían «Secure»");
    if (url && ["127.0.0.1", "localhost", "::1", "[::1]"].includes(url.hostname)) b("QATU_URL_PUBLICA", "es una dirección del equipo");
  }

  if (!/^(10|15|17|20)\d{9}$/.test(entorno.QATU_RUC ?? "")) b("QATU_RUC", "falta el RUC de la plataforma para el libro de reclamaciones");
  if (!entorno.QATU_RAZON_SOCIAL) b("QATU_RAZON_SOCIAL", "falta la razón social de la plataforma");
  if (!entorno.QATU_DOMICILIO) b("QATU_DOMICILIO", "falta el domicilio fiscal de la plataforma");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(entorno.QATU_CORREO_ATENCION ?? "")) {
    b("QATU_CORREO_ATENCION", "falta el correo de atención para los textos legales y derechos ARCO");
  }
  const faltanMarcadores = [
    !entorno.QATU_RAZON_SOCIAL ? "[RAZÓN SOCIAL]" : null,
    !/^(10|15|17|20)\d{9}$/.test(entorno.QATU_RUC ?? "") ? "[RUC]" : null,
    !entorno.QATU_DOMICILIO ? "[DOMICILIO]" : null,
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(entorno.QATU_CORREO_ATENCION ?? "") ? "[CORREO]" : null,
  ].filter(Boolean);
  if (faltanMarcadores.length > 0) {
    b("QATU_LEGALES", `quedan marcadores legales sin llenar: ${faltanMarcadores.join(", ")}`);
  }
  for (const [varEnsayo, labelEnsayo] of [
    ["QATU_RAZON_SOCIAL", "razón social"],
    ["QATU_DOMICILIO", "domicilio"],
    ["QATU_CORREO_ATENCION", "correo de atención"],
    ["QATU_PASARELA_SECRETO", "secreto de pasarela"],
    ["QATU_CLAVE_DOCUMENTOS", "clave de documentos"],
    ["QATU_METRICAS_TOKEN", "token de métricas"],
  ]) {
    if (/ENSAYO/i.test(String(entorno[varEnsayo] ?? ""))) {
      b(varEnsayo, `contiene marcador de ensayo (${labelEnsayo}); reemplaza con valor real`);
    }
  }
  if (entorno.QATU_PROXIES_CONFIABLES === undefined || entorno.QATU_PROXIES_CONFIABLES === "") {
    b("QATU_PROXIES_CONFIABLES", "falta indicar cuántos proxies confiables hay delante (mín. 1 en producción)");
  } else if (entorno.NODE_ENV === "production" && Number(entorno.QATU_PROXIES_CONFIABLES) <= 0) {
    b("QATU_PROXIES_CONFIABLES", "en producción debe haber al menos 1 proxy inverso confiable (p. ej. Caddy); no uses 0");
  } else if (entorno.NODE_ENV === "production" && Number(entorno.QATU_PROXIES_CONFIABLES) > 1 && !String(entorno.QATU_PROXIES_CONFIABLES_MOTIVO ?? "").trim()) {
    b("QATU_PROXIES_CONFIABLES", "mayor que 1 en producción requiere declarar QATU_PROXIES_CONFIABLES_MOTIVO");
  }
  if ((entorno.QATU_METRICAS_TOKEN ?? "").length < 16) {
    b("QATU_METRICAS_TOKEN", "falta el token de protección para /api/v1/metricas (mín. 16 caracteres)");
  }
  const poolMax = Number(entorno.QATU_DB_POOL_MAX ?? 20);
  const instancias = Number(entorno.QATU_INSTANCIAS ?? 2);
  const pgMax = Number(entorno.QATU_PG_MAX_CONNECTIONS ?? 100);
  if (!Number.isInteger(poolMax) || poolMax < 2 || !Number.isInteger(instancias) || instancias < 1 || !Number.isInteger(pgMax) || pgMax < 20) {
    b("QATU_DB_POOL_MAX", "valores inválidos para QATU_DB_POOL_MAX, QATU_INSTANCIAS o QATU_PG_MAX_CONNECTIONS");
  } else if (instancias * poolMax + 10 > pgMax - 10) {
    b("QATU_DB_POOL_MAX", `instancias (${instancias}) × pool (${poolMax}) + 10 supera max_connections (${pgMax}) − 10`);
  }
  const claveDocs = (entorno.QATU_CLAVE_DOCUMENTOS ?? "").trim();
  if (claveDocs.length < 32) {
    b("QATU_CLAVE_DOCUMENTOS", "falta la clave de cifrado de documentos y 2FA (mín. 32 caracteres)");
  } else if (claveDocs === (entorno.QATU_PASARELA_SECRETO ?? "").trim()) {
    b("QATU_CLAVE_DOCUMENTOS", "no puede ser igual a QATU_PASARELA_SECRETO");
  }

  if (entorno.QATU_ENSAYO_PUBLICO !== "1") {
    if (opciones.errorBasePrueba) {
      b("QATU_ENSAYO_PUBLICO", `no se pudo verificar datos de prueba (${opciones.errorBasePrueba})`);
    } else if ((opciones.comerciosPrueba ?? 0) > 0 || (opciones.repartidoresPrueba ?? 0) > 0 || (opciones.pedidosPrueba ?? 0) > 0) {
      b("QATU_ENSAYO_PUBLICO", "existen comercios, repartidores o pedidos de prueba (es_prueba=true) en la base con QATU_ENSAYO_PUBLICO apagado");
    }
  }

  return { lista: bloqueos.length === 0, bloqueos };
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (esPrincipal) {
  const args = process.argv.slice(2);
  const usarProceso = args.includes("--entorno-proceso");
  const i = args.indexOf("--env");
  const archivo = i >= 0 ? args[i + 1] : null;
  if (!usarProceso && !archivo) {
    console.error("Uso: node scripts/comprobar-publicacion.mjs (--env <archivo> | --entorno-proceso) [--consultar-base] [--base <url>] [--json]");
    process.exit(2);
  }
  let entorno;
  if (usarProceso) {
    entorno = { ...process.env };
  } else {
    let texto;
    try { texto = readFileSync(archivo, "utf8"); } catch { console.error("No se pudo leer el archivo de entorno."); process.exit(2); }
    entorno = leerEntorno(texto);
  }
  const idxBase = args.indexOf("--base");
  const baseExplicita = idxBase >= 0 && args[idxBase + 1] && !args[idxBase + 1].startsWith("--") ? args[idxBase + 1] : null;
  const consultarBase = idxBase >= 0 || args.includes("--consultar-base");
  let opciones = {};
  if (consultarBase && entorno.QATU_ENSAYO_PUBLICO !== "1") {
    const dbUrl = baseExplicita ?? entorno.DATABASE_URL ?? process.env.DATABASE_URL;
    if (!dbUrl) {
      opciones = { errorBasePrueba: "falta DATABASE_URL" };
    } else {
      try {
        opciones = await contarDatosPruebaEnBase(dbUrl);
      } catch (err) {
        opciones = { errorBasePrueba: err instanceof Error ? err.message : String(err) };
      }
    }
  }
  const resultado = comprobar(entorno, opciones);
  if (process.argv.includes("--json")) console.log(JSON.stringify(resultado, null, 2));
  else {
    console.log(resultado.lista ? "Lista para publicar (según esta comprobación)." : `No lista: ${resultado.bloqueos.length} bloqueo(s).`);
    for (const { variable, motivo } of resultado.bloqueos) console.log(`- ${variable}: ${motivo}`);
  }
  process.exit(resultado.lista ? 0 : 1);
}
