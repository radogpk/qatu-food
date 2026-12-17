import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { env } from "../lib/entorno.ts";

type Base = Pool | PoolClient;

export const VERSION_LEGAL = "v1.0-2026-12";

export function versionLegalActual(): string {
  return (env("VERSION_LEGAL_PRUEBA") ?? "").trim() || VERSION_LEGAL;
}

export type DocumentoLegal = {
  slug: "terminos-compradores" | "terminos-comercios" | "terminos-repartidores" | "privacidad" | "cookies";
  titulo: string;
  version: string;
  secciones: Array<{ subtitulo: string; texto: string }>;
};

function datosTitular() {
  return {
    razonSocial: env("RAZON_SOCIAL") || "[RAZÓN SOCIAL]",
    ruc: env("RUC") || "[RUC]",
    domicilio: env("DOMICILIO") || "[DOMICILIO]",
    correo: env("CORREO_ATENCION") || "[CORREO]",
  };
}

export function obtenerDocumentosLegales(): DocumentoLegal[] {
  const t = datosTitular();
  const pie = `Titular: ${t.razonSocial}, RUC ${t.ruc}, domicilio en ${t.domicilio}, correo de atención ${t.correo}.`;
  return [
    {
      slug: "terminos-compradores",
      titulo: "Términos y condiciones para compradores",
      version: VERSION_LEGAL,
      secciones: [
        { subtitulo: "1. Objeto del servicio", texto: `Qatu Food es una plataforma de intermediación de pedidos y envíos locales en Huamanga. ${pie}` },
        { subtitulo: "2. Pedidos, precios y cancelaciones", texto: "Los precios mostrados incluyen IGV cuando corresponda al comercio. Puedes cancelar sin costo antes de que el local acepte el pedido." },
        { subtitulo: "3. Libro de Reclamaciones", texto: "Cualquier disconformidad puede registrarse en el Libro de Reclamaciones virtual disponible en el pie del sitio." },
      ],
    },
    {
      slug: "terminos-comercios",
      titulo: "Términos y condiciones para comercios afiliados",
      version: VERSION_LEGAL,
      secciones: [
        { subtitulo: "1. Afiliación y veracidad", texto: `El comercio declara que su RUC/DNI, carta y precios son verídicos y vigentes. ${pie}` },
        { subtitulo: "2. Liquidaciones y comisiones", texto: "Las ventas, descuentos de promociones y comisiones del plan contratado se liquidan conforme al corte del periodo." },
        { subtitulo: "3. Atención y tiempos", texto: "El comercio se compromete a confirmar o rechazar pedidos dentro del tiempo operativo y mantener actualizada su disponibilidad." },
      ],
    },
    {
      slug: "terminos-repartidores",
      titulo: "Términos y condiciones para repartidores",
      version: VERSION_LEGAL,
      secciones: [
        { subtitulo: "1. Requisitos y habilitación", texto: `Para recibir ofertas es obligatorio contar con documentos vigentes aprobados y capacitación completada. ${pie}` },
        { subtitulo: "2. Custodia de efectivo y seguridad", texto: "El repartidor respeta el tope de efectivo en mano, el horario sin efectivo y las normas de tránsito y trato respetuoso." },
      ],
    },
    {
      slug: "privacidad",
      titulo: "Política de privacidad y protección de datos personales (Ley N.° 29733)",
      version: VERSION_LEGAL,
      secciones: [
        { subtitulo: "1. Responsable del banco de datos", texto: `${pie} Los datos personales se tratan conforme a la Ley N.° 29733 y su Reglamento.` },
        { subtitulo: "2. Finalidades del tratamiento", texto: "Usamos nombre, teléfono, dirección y referencias únicamente para gestionar pedidos, entregas, soporte y comprobantes." },
        { subtitulo: "3. Derechos ARCO y conservación", texto: `Puedes ejercer tus derechos de Acceso, Rectificación, Cancelación y Oposición escribiendo a ${t.correo}. Los datos de chat operativo se anonimizan a los 90 días y los documentos de repartidores rechazados se eliminan a los 30 días.` },
      ],
    },
    {
      slug: "cookies",
      titulo: "Política de cookies y almacenamiento local",
      version: VERSION_LEGAL,
      secciones: [
        { subtitulo: "1. Cookies estrictamente necesarias", texto: `Usamos cookies de sesión HttpOnly y la cookie de dispositivo qf_dev para proteger carritos, cuentas, referidos y límites de seguridad. ${pie}` },
        { subtitulo: "2. Sin rastreadores de terceros", texto: "No cargamos cookies publicitarias ni scripts de analítica externos." },
      ],
    },
  ];
}

export function detectarMarcadoresSinLlenar(docs: DocumentoLegal[]): string[] {
  const marcadores = ["[RAZÓN SOCIAL]", "[RUC]", "[DOMICILIO]", "[CORREO]"];
  const textoTotal = docs.map(d => `${d.titulo} ${d.secciones.map(s => `${s.subtitulo} ${s.texto}`).join(" ")}`).join(" ");
  return marcadores.filter(m => textoTotal.includes(m));
}

export async function registrarAceptacionLegal(
  db: Base,
  datos: { actorType: "comprador" | "comercio" | "repartidor"; actorRef: string; docSlug: string },
) {
  const version = versionLegalActual();
  if (!datos.actorRef || !datos.docSlug) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Falta identificar el documento o el titular de aceptación.");
  }
  await db.query(
    `INSERT INTO legal_acceptances(actor_type, actor_ref, doc_slug, version) VALUES($1, $2, $3, $4)`,
    [datos.actorType, datos.actorRef, datos.docSlug, version],
  );
  if (datos.actorType === "repartidor") {
    await db.query("UPDATE delivery_riders SET legal_version=$2 WHERE id=$1", [datos.actorRef, version]);
  } else if (datos.actorType === "comercio") {
    await db.query("UPDATE merchants SET legal_version=$2 WHERE id=$1", [datos.actorRef, version]);
  }
  return { ok: true, version };
}

export async function verificarAceptacionLegal(
  db: Base,
  actorType: "comprador" | "comercio" | "repartidor",
  actorRef: string,
  docSlug: string,
) {
  const actual = versionLegalActual();
  const { rows: [r] } = await db.query<{ version: string; accepted_at: string }>(
    `SELECT version, accepted_at::text FROM legal_acceptances
      WHERE actor_type=$1 AND actor_ref=$2 AND doc_slug=$3
      ORDER BY accepted_at DESC LIMIT 1`,
    [actorType, actorRef, docSlug],
  );
  return {
    vigente: r?.version === actual,
    versionAceptada: r?.version ?? null,
    versionActual: actual,
    aceptadoEn: r?.accepted_at ?? null,
  };
}
