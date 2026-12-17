import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { normalizarCelular } from "../soporte/saldo.ts";

type Base = Pool | PoolClient;

export async function obtenerProgramaSellos(db: Base, branchId: string) {
  const { rows: [p] } = await db.query<{
    branchId: string;
    habilitado: boolean;
    metaSellos: number;
    descuentoPct: number;
    minimoCentimos: number;
    diasVencimiento: number;
  }>(
    `SELECT branch_id AS "branchId", enabled AS habilitado, target_stamps AS "metaSellos",
            reward_pct AS "descuentoPct", min_order_cents AS "minimoCentimos", expiry_days AS "diasVencimiento"
       FROM marketing_stamp_programs WHERE branch_id=$1`,
    [branchId],
  );
  return p ?? {
    branchId,
    habilitado: false,
    metaSellos: 5,
    descuentoPct: 15,
    minimoCentimos: 2000,
    diasVencimiento: 90,
  };
}

export async function guardarProgramaSellos(db: Base, branchId: string, datos: Record<string, unknown>) {
  const habilitado = Boolean(datos.habilitado);
  const metaSellos = Math.max(3, Math.min(10, Math.round(Number(datos.metaSellos ?? 5) || 5)));
  const descuentoPct = Math.max(5, Math.min(30, Math.round(Number(datos.descuentoPct ?? 15) || 15)));
  const minimoCentimos = Math.max(0, Math.round(Number(datos.minimoCentimos ?? 2000)));
  const diasVencimiento = Math.max(7, Math.min(365, Math.round(Number(datos.diasVencimiento ?? 90) || 90)));

  await db.query(
    `INSERT INTO marketing_stamp_programs(branch_id, enabled, target_stamps, reward_pct, min_order_cents, expiry_days, updated_at)
     VALUES($1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (branch_id) DO UPDATE SET
       enabled=$2, target_stamps=$3, reward_pct=$4, min_order_cents=$5, expiry_days=$6, updated_at=now()`,
    [branchId, habilitado, metaSellos, descuentoPct, minimoCentimos, diasVencimiento],
  );
  return obtenerProgramaSellos(db, branchId);
}

export async function listarTarjetasComprador(db: Base, contacto: string, ahora = ahoraLima()) {
  const phone = normalizarCelular(contacto);
  if (!phone) return [];
  const { rows } = await db.query(
    `SELECT c.branch_id AS "branchId", m.name AS "nombreComercio", m.slug,
            CASE WHEN c.expires_at IS NOT NULL AND c.expires_at <= $2::timestamptz THEN 0 ELSE c.stamps END AS sellos,
            p.target_stamps AS meta, p.reward_pct AS "descuentoPct", p.min_order_cents AS "minimoCentimos",
            c.expires_at AS "venceEn"
       FROM marketing_stamp_cards c
       JOIN marketing_stamp_programs p ON p.branch_id=c.branch_id AND p.enabled=true
       JOIN branches b ON b.id=c.branch_id
       JOIN merchants m ON m.id=b.merchant_id
      WHERE c.buyer_phone=$1
      ORDER BY c.updated_at DESC`,
    [phone, ahora.toISOString()],
  );
  return rows;
}

export async function evaluarCanjeSello(
  db: Base,
  params: { branchId: string; contacto?: string | null; brutoCentimos: number; ahora?: Date },
): Promise<{ aplica: boolean; descuentoCentimos: number; descuentoPct: number; metaSellos: number }> {
  const phone = normalizarCelular(params.contacto ?? "");
  if (!phone) return { aplica: false, descuentoCentimos: 0, descuentoPct: 0, metaSellos: 0 };
  const ahora = params.ahora ?? ahoraLima();

  const prog = await obtenerProgramaSellos(db, params.branchId);
  if (!prog.habilitado || params.brutoCentimos < prog.minimoCentimos) {
    return { aplica: false, descuentoCentimos: 0, descuentoPct: prog.descuentoPct, metaSellos: prog.metaSellos };
  }
  const { rows: [card] } = await db.query<{ stamps: number; expires_at: string | null }>(
    "SELECT stamps, expires_at::text FROM marketing_stamp_cards WHERE branch_id=$1 AND buyer_phone=$2",
    [params.branchId, phone],
  );
  const vigente = !card?.expires_at || new Date(card.expires_at).getTime() > ahora.getTime();
  const sellos = vigente ? (card?.stamps ?? 0) : 0;
  if (sellos < prog.metaSellos) {
    return { aplica: false, descuentoCentimos: 0, descuentoPct: prog.descuentoPct, metaSellos: prog.metaSellos };
  }
  const descuentoCentimos = Math.min(
    params.brutoCentimos,
    Math.round((params.brutoCentimos * prog.descuentoPct) / 100),
  );
  return { aplica: descuentoCentimos > 0, descuentoCentimos, descuentoPct: prog.descuentoPct, metaSellos: prog.metaSellos };
}

export async function reiniciarTarjetaPorCanje(
  client: PoolClient,
  params: { branchId: string; contacto: string; ahora?: Date },
) {
  const phone = normalizarCelular(params.contacto);
  if (!phone) throw new PurchaseError(400, "DATOS_INVALIDOS", "Teléfono requerido.");
  const ahora = (params.ahora ?? ahoraLima()).toISOString();
  await client.query(
    `UPDATE marketing_stamp_cards SET stamps=0, expires_at=NULL, updated_at=$3::timestamptz
      WHERE branch_id=$1 AND buyer_phone=$2`,
    [params.branchId, phone, ahora],
  );
}

export async function sumarSelloAlEntregar(
  client: PoolClient,
  params: { branchId: string; contacto: string; totalProductosCentimos: number; usoCanjeSello: boolean; ahora?: Date },
) {
  if (params.usoCanjeSello) return { sumado: false };
  const phone = normalizarCelular(params.contacto);
  if (!phone) return { sumado: false };
  const ahora = params.ahora ?? ahoraLima();

  const prog = await obtenerProgramaSellos(client, params.branchId);
  if (!prog.habilitado || params.totalProductosCentimos < prog.minimoCentimos) {
    return { sumado: false };
  }

  const venceEn = new Date(ahora.getTime() + prog.diasVencimiento * 86_400_000).toISOString();
  const { rows: [card] } = await client.query<{ stamps: number; expires_at: string | null }>(
    "SELECT stamps, expires_at::text FROM marketing_stamp_cards WHERE branch_id=$1 AND buyer_phone=$2 FOR UPDATE",
    [params.branchId, phone],
  );
  const vigente = !card?.expires_at || new Date(card.expires_at).getTime() > ahora.getTime();
  const actual = vigente ? (card?.stamps ?? 0) : 0;
  const nuevo = Math.min(prog.metaSellos, actual + 1);

  await client.query(
    `INSERT INTO marketing_stamp_cards(branch_id, buyer_phone, stamps, last_stamp_at, expires_at, updated_at)
     VALUES($1,$2,$3,$4::timestamptz,$5::timestamptz,$4::timestamptz)
     ON CONFLICT (branch_id, buyer_phone) DO UPDATE SET
       stamps=$3, last_stamp_at=$4::timestamptz, expires_at=$5::timestamptz, updated_at=$4::timestamptz`,
    [params.branchId, phone, nuevo, ahora.toISOString(), venceEn],
  );
  return { sumado: true, sellos: nuevo, meta: prog.metaSellos };
}
