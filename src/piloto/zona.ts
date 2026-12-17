import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";

type Base = Pool | PoolClient;
export type PuntoPoligono = { lat: number; lng: number };

export function puntoEnZonaPiloto(poligono: PuntoPoligono[], lat: number, lng: number): boolean {
  if (!Array.isArray(poligono) || poligono.length < 3) return true;
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const xi = poligono[i].lat;
    const yi = poligono[i].lng;
    const xj = poligono[j].lat;
    const yj = poligono[j].lng;
    const intersecta = yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi;
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

export async function obtenerConfigPiloto(db: Base) {
  const [{ rows: [cfg] }, { rows: [cntM] }, { rows: [cntD] }] = await Promise.all([
    db.query<{
      active: boolean;
      polygon: PuntoPoligono[];
      target_merchants: number;
      target_drivers: number;
      invitation_code: string | null;
      updated_at: string;
    }>("SELECT active, polygon, target_merchants, target_drivers, invitation_code, updated_at::text FROM pilot_config WHERE id=true"),
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM merchants WHERE published=true AND id NOT LIKE 'DEMO-%'"),
    db.query<{ n: number }>("SELECT count(*)::int AS n FROM delivery_riders WHERE status='activo' AND docs_status='aprobado' AND training_completed=true"),
  ]);
  const activosComercios = cntM?.n ?? 0;
  const activosRepartidores = cntD?.n ?? 0;
  return {
    activo: cfg?.active ?? true,
    poligono: cfg?.polygon ?? [],
    metaComercios: cfg?.target_merchants ?? 20,
    metaRepartidores: cfg?.target_drivers ?? 15,
    codigoInvitacion: cfg?.invitation_code ?? process.env.QATU_CODIGO_INVITACION ?? "",
    comerciosActivos: activosComercios,
    repartidoresActivos: activosRepartidores,
    actualizadoEn: cfg?.updated_at ?? null,
  };
}

export async function guardarConfigPiloto(
  db: Base,
  datos: { activo?: boolean; poligono?: PuntoPoligono[]; metaComercios?: number; metaRepartidores?: number },
) {
  const actual = await obtenerConfigPiloto(db);
  const activo = typeof datos.activo === "boolean" ? datos.activo : actual.activo;
  const poligono = Array.isArray(datos.poligono) ? datos.poligono : actual.poligono;
  if (!Array.isArray(poligono) || poligono.length < 3) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El polígono del piloto requiere al menos 3 vértices.");
  }
  for (const p of poligono) {
    if (!Number.isFinite(p?.lat) || !Number.isFinite(p?.lng) || p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Coordenadas de polígono inválidas.");
    }
  }
  const metaComercios = Math.min(500, Math.max(1, Math.round(Number(datos.metaComercios ?? actual.metaComercios))));
  const metaRepartidores = Math.min(500, Math.max(1, Math.round(Number(datos.metaRepartidores ?? actual.metaRepartidores))));

  await db.query(
    `UPDATE pilot_config SET active=$1, polygon=$2::jsonb, target_merchants=$3, target_drivers=$4, updated_at=now() WHERE id=true`,
    [activo, JSON.stringify(poligono), metaComercios, metaRepartidores],
  );
  return obtenerConfigPiloto(db);
}

export async function guardarCodigoInvitacion(db: Base, codigo: string) {
  const limpio = codigo.trim().slice(0, 40);
  if (limpio && !/^[A-Za-z0-9_-]{3,40}$/.test(limpio)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El código de invitación debe tener 3 a 40 caracteres alfanuméricos.");
  }
  await db.query("UPDATE pilot_config SET invitation_code=$1, updated_at=now() WHERE id=true", [limpio || null]);
  return obtenerConfigPiloto(db);
}

export async function verificarCoberturaPiloto(db: Base, lat: number | null | undefined, lng: number | null | undefined) {
  const cfg = await obtenerConfigPiloto(db);
  if (!cfg.activo || lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { dentro: true, activo: cfg.activo };
  }
  return { dentro: puntoEnZonaPiloto(cfg.poligono, lat, lng), activo: cfg.activo };
}

export async function registrarListaEspera(
  db: Base,
  datos: { contacto: string; direccion: string; lat?: number | null; lng?: number | null; nota?: string },
) {
  const contacto = String(datos.contacto ?? "").trim();
  const direccion = String(datos.direccion ?? "").trim();
  if (contacto.length < 6 || contacto.length > 80) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Ingresa un celular o correo de contacto válido.");
  }
  if (direccion.length < 4 || direccion.length > 200) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Ingresa la dirección aproximada para avisarte al ampliar la zona.");
  }
  const { rows: [r] } = await db.query<{ id: string }>(
    `INSERT INTO pilot_waitlist(contact, address, lat, lng, note) VALUES($1, $2, $3, $4, $5) RETURNING id`,
    [
      contacto,
      direccion,
      Number.isFinite(datos.lat) ? datos.lat : null,
      Number.isFinite(datos.lng) ? datos.lng : null,
      String(datos.nota ?? "").slice(0, 200),
    ],
  );
  return { id: r.id, ok: true };
}

export async function listarEsperaAdmin(db: Base) {
  const { rows } = await db.query(
    `SELECT id, contact AS contacto, address AS direccion, lat, lng, note AS nota, created_at::text AS "creadoEn"
       FROM pilot_waitlist ORDER BY created_at DESC LIMIT 100`,
  );
  return rows;
}
