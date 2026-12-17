import { randomBytes, scryptSync } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

export function localConnection(raw = process.env.DATABASE_URL) {
  if (!raw) throw new Error("Configura DATABASE_URL en .env.local.");
  const url = new URL(raw);
  if (!["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) || !/^postgres(ql)?:$/.test(url.protocol)) {
    throw new Error("Esta herramienta admite únicamente PostgreSQL en el equipo local.");
  }
  return url;
}

export function opcionesConexionPg(url) {
  const u = new URL(url.href);
  if (u.searchParams.get("sslmode") === "require" && !u.searchParams.get("sslrootcert") && !u.searchParams.get("uselibpqcompat")) {
    u.searchParams.set("uselibpqcompat", "true");
  }
  return { connectionString: u.href };
}

export function resolverConexionScript(args = [], entorno = process.env, raw = entorno.DATABASE_URL) {
  if (!raw) throw new Error("Configura DATABASE_URL.");
  const url = new URL(raw);
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    throw new Error("DATABASE_URL debe usar protocolo postgres:// o postgresql://.");
  }
  const esLocal = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (!esLocal) {
    if (!args.includes("--base-remota") || entorno.NODE_ENV !== "production") {
      throw new Error("Base no local rechazada: requiere --base-remota explícito y NODE_ENV=production.");
    }
  }
  return { url, esRemota: !esLocal, host: url.hostname, base: url.pathname.replace(/^\//, "") };
}

export async function migrate(client) {
  const directory = new URL("../db/migrations/", import.meta.url);
  const names = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort();
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(118004001)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    for (const name of names) {
      const applied = await client.query("SELECT 1 FROM schema_migrations WHERE name=$1", [name]);
      if (applied.rowCount) continue;
      await client.query(await readFile(new URL(name, directory), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [name]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function demoMerchants() {
  return JSON.parse(await readFile(new URL("../db/seed/comercios-demo.json", import.meta.url), "utf8"));
}

export async function semillaHuamanga() {
  return JSON.parse(await readFile(new URL("../db/seed/huamanga-demo.json", import.meta.url), "utf8"));
}

function imagenLocal(ruta) {
  if (!ruta) return null;
  if (typeof ruta !== "string" || !/^\/imagenes\/(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png|webp|avif)$/i.test(ruta)) {
    throw new Error("Indica una ruta de imagen local debajo de /imagenes/.");
  }
  return ruta;
}

const cuentasFicticias = new Set(['A:A-D:dueno.a','A:A-E:encargado.a','A:A-C:cocina.a','B:B-D:dueno.b']);

function nuevaClave(comercio, persona) {
  const esDemo = cuentasFicticias.has([comercio.id,persona.id,persona.login].join(':'));
  const nombre = persona.passwordEnv;
  const clave = nombre && /^(QATU|AYP)_CLAVE_[A-Z0-9_]+$/.test(nombre)
    ? process.env[nombre]
    : esDemo ? 'SoloLocal-001!' : undefined;
  if (!clave || clave.length < 12) throw new Error('Configura una contraseña local individual de al menos 12 caracteres con passwordEnv para ' + persona.login);
  const salt = randomBytes(16).toString('hex');
  return 'scrypt:' + salt + ':' + scryptSync(clave, salt, 64).toString('hex');
}

async function configurarRepartoFicticio(client, ficha) {
  const b = ficha.branch;
  if (![['A','A1','polleria.test'],['B','B1','pizzeria.test']].some(
    ([comercio,sede,dominio]) => comercio === ficha.id && sede === b.id && dominio === ficha.domain)) return;
  const real = await client.query('SELECT 1 FROM merchants m JOIN branches b ON b.merchant_id=m.id WHERE m.id=$1 AND m.domain=$2 AND b.id=$3 AND m.published',
    [ficha.id,ficha.domain,b.id]);
  if (!real.rowCount) return;
  // 022 · Los comercios ficticios figuran dados de alta el 1 de enero de 2026, para poder emitir mensualidades de meses pasados.
  await client.query("UPDATE merchants SET created_at='2026-01-01T05:00:00Z' WHERE id=$1 AND created_at > '2026-01-01T05:00:00Z'", [ficha.id]);
  const existente = await client.query("SELECT 1 FROM delivery_carriers WHERE id='aliado-demo'");
  if (!existente.rowCount) {
    const sal = randomBytes(16).toString('hex');
    const digest = scryptSync('AliadoLocal-002!',sal,64).toString('hex');
    await client.query("INSERT INTO delivery_carriers(id,login,password_hash) VALUES('aliado-demo','operador.local',$1) ON CONFLICT DO NOTHING", ['scrypt:'+sal+':'+digest]);
  }
  await client.query(`INSERT INTO delivery_rules(carrier_id,zone,slot,starts_at,cutoff,capacity,fee_cents,carrier_cents) VALUES
    ('aliado-demo','Centro','Almuerzo','11:00','14:00',2,900,800),
    ('aliado-demo','Centro','Noche','18:00','21:00',1,1100,1000),
    ('aliado-demo','Centro','Ensayo local','00:00','24:00',20,900,800)
    ON CONFLICT DO NOTHING`);
  await client.query("INSERT INTO delivery_branches(branch_id,carrier_id) VALUES($1,'aliado-demo') ON CONFLICT DO NOTHING", [b.id]);
  // 016 · Croquis ficticio de Huamanga: ubicación de la sede y polígono de la zona Centro. La tarifa por distancia queda apagada.
  const [lat, lng] = b.id === 'A1' ? [-13.16, -74.225] : [-13.165, -74.22];
  await client.query("UPDATE branches SET lat=COALESCE(lat,$2), lng=COALESCE(lng,$3) WHERE id=$1", [b.id, lat, lng]);
  await client.query(`INSERT INTO delivery_zones(carrier_id,zone,polygon) VALUES('aliado-demo','Centro',$1::jsonb) ON CONFLICT DO NOTHING`,
    [JSON.stringify([[-13.14, -74.25], [-13.14, -74.2], [-13.19, -74.2], [-13.19, -74.25]])]);
}

// 029 · Tres repartidores ficticios del aliado de demostración (solo con QATU_DEMO=1). Clave conocida de ensayo y sin cambio obligatorio.
export const REPARTIDORES_DEMO = [
  { id: 'RDEMO01', login: 'rosa.reparto', name: 'Rosa (ficticia)', phone: '900000001', vehicle: 'moto', plate: 'DEMO-01', doc: '00000001' },
  { id: 'RDEMO02', login: 'julio.reparto', name: 'Julio (ficticio)', phone: '900000002', vehicle: 'moto', plate: 'DEMO-02', doc: '00000002' },
  { id: 'RDEMO03', login: 'nilda.reparto', name: 'Nilda (ficticia)', phone: '900000003', vehicle: 'bicicleta', plate: null, doc: '00000003' },
];
export async function configurarRepartidoresDemo(client) {
  const aliado = await client.query("SELECT 1 FROM delivery_carriers WHERE id='aliado-demo'");
  if (!aliado.rowCount) return;
  for (const r of REPARTIDORES_DEMO) {
    const sal = randomBytes(16).toString('hex');
    const hash = 'scrypt:' + sal + ':' + scryptSync('RepartoLocal-029!', sal, 64).toString('hex');
    await client.query(`INSERT INTO delivery_riders(id,carrier_id,login,password_hash,must_change_password,name,phone,vehicle,plate,doc_type,doc_number,zone,docs_status,training_completed,training_checklist,legal_version)
      VALUES($1,'aliado-demo',$2,$3,false,$4,$5,$6,$7,'DNI',$8,'Centro','aprobado',true,'{"efectivo":true,"seguridad":true,"trato":true}'::jsonb,'v1.0-2026-12') ON CONFLICT (id) DO NOTHING`,
      [r.id, r.login, hash, r.name, r.phone, r.vehicle, r.plate, r.doc]);
  }
}

// 026 · Las sedes de la demostración usan al aliado ficticio, con sus franjas, si ya existe (lo crea la semilla A/B).
async function configurarRepartoDemo(client, sede) {
  const aliado = await client.query("SELECT 1 FROM delivery_carriers WHERE id='aliado-demo'");
  if (aliado.rowCount) await client.query("INSERT INTO delivery_branches(branch_id,carrier_id) VALUES($1,'aliado-demo') ON CONFLICT DO NOTHING", [sede]);
}

// 026 · Promociones de la demostración: cupones vigentes 60 días desde la carga.
async function configurarCuponesDemo(client, m) {
  for (const cupon of m.coupons ?? []) {
    await client.query(`INSERT INTO coupons(id,merchant_id,code,kind,value,min_cents,starts_on,ends_on,created_by,public)
      VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,current_date,current_date + 60,'semilla-demo',true) ON CONFLICT (merchant_id,code) DO NOTHING`,
      [m.id, cupon.code, cupon.kind, cupon.value, cupon.minCents ?? 0]);
  }
}

// Administrador ficticio de AYP para la demostración y las pruebas locales (012). La clave es pública y solo local.
async function configurarAdministracionFicticia(client, ficha) {
  if (ficha.id !== 'A' || ficha.domain !== 'polleria.test') return;
  const sal = randomBytes(16).toString('hex');
  await client.query("INSERT INTO platform_admins(id,login,password_hash) VALUES('admin-demo','admin.ayp',$1) ON CONFLICT DO NOTHING",
    ['scrypt:' + sal + ':' + scryptSync('AdminLocal-003!', sal, 64).toString('hex')]);
}

/** Crea o reemplaza la clave de una cuenta de administración local a partir de una variable de entorno. */
export async function crearAdministrador(client, login, clave) {
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(login ?? '')) throw new Error('Usa un usuario de 3 a 40 letras minúsculas, números o puntos.');
  if (typeof clave !== 'string' || clave.length < 12 || !/[A-Za-z]/.test(clave) || !/[^A-Za-z]/.test(clave)) {
    throw new Error('Configura QATU_CLAVE_ADMIN con al menos 12 caracteres, letras y un número o símbolo.');
  }
  const sal = randomBytes(16).toString('hex');
  const hash = 'scrypt:' + sal + ':' + scryptSync(clave, sal, 64).toString('hex');
  await client.query(`INSERT INTO platform_admins(id,login,password_hash) VALUES($1,$1,$2)
    ON CONFLICT(login) DO UPDATE SET password_hash=excluded.password_hash, active=true`, [login, hash]);
  await client.query("DELETE FROM platform_admin_sessions WHERE admin_id IN (SELECT id FROM platform_admins WHERE login=$1)", [login]);
  await client.query(`INSERT INTO admin_audit(actor,accion,entidad,entidad_id,despues) VALUES('consola-local','crear_administrador','administrador',$1,$2::jsonb)`,
    [login, JSON.stringify({ login })]);
}

export async function importMerchants(client, merchants, publish) {
  await client.query("BEGIN");
  try {
    for (const m of merchants) {
      const upsert = await client.query(
        `INSERT INTO merchants(id,name,slug,domain,design,plan,rate_bps,category,cover_image,legal_name,ruc,
           vertical,cuisines,logo,tagline,min_order_cents,prep_minutes,demo,demo_rating,demo_reviews,demo_orders,legal_version)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'v1.0-2026-12')
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,slug=excluded.slug,domain=excluded.domain,
           design=excluded.design,plan=excluded.plan,rate_bps=excluded.rate_bps,category=excluded.category,cover_image=excluded.cover_image,
           legal_name=COALESCE(excluded.legal_name,merchants.legal_name),ruc=COALESCE(excluded.ruc,merchants.ruc),
           vertical=excluded.vertical,cuisines=excluded.cuisines,logo=excluded.logo,tagline=excluded.tagline,min_order_cents=excluded.min_order_cents,
           prep_minutes=excluded.prep_minutes,demo=excluded.demo,demo_rating=excluded.demo_rating,demo_reviews=excluded.demo_reviews,demo_orders=excluded.demo_orders,
           legal_version=COALESCE(merchants.legal_version,'v1.0-2026-12')
         WHERE NOT merchants.published RETURNING id`,
        [m.id,m.name,m.slug,m.domain,m.design,m.plan,m.rateBps,m.category ?? 'Restaurante',imagenLocal(m.coverImage),m.legalName ?? null,m.ruc ?? null,
         m.vertical ?? 'restaurantes',m.cuisines ?? [],imagenLocal(m.logo),m.tagline ?? null,m.minOrderCents ?? 0,m.prepMinutes ?? 25,m.demo === true,
         m.demo === true ? m.rating ?? null : null,m.demo === true ? m.reviews ?? null : null,m.demo === true ? m.orders ?? null : null]
      );
      if (!upsert.rowCount) {
        if (publish) { await configurarRepartoFicticio(client,m); await configurarAdministracionFicticia(client,m); }
        continue;
      }
      const b = m.branch;
      const branch = await client.query(
        `INSERT INTO branches(id,merchant_id,name,address) VALUES($1,$2,$3,$4)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,address=excluded.address
         WHERE branches.merchant_id=excluded.merchant_id RETURNING id`, [b.id,m.id,b.name,b.address]);
      if (!branch.rowCount) throw new Error("La sede ya está vinculada a otro comercio.");
      // 026 · Ubicación, medios de pago y horario de la sede cuando la ficha los trae (semilla de demostración).
      if (b.lat != null && b.lng != null) await client.query("UPDATE branches SET lat=$2, lng=$3 WHERE id=$1", [b.id, b.lat, b.lng]);
      if (Array.isArray(b.paymentMethods)) await client.query("UPDATE branches SET payment_methods=$2 WHERE id=$1", [b.id, b.paymentMethods]);
      if (Array.isArray(b.schedule)) await client.query("UPDATE branches SET schedule=$2::jsonb WHERE id=$1", [b.id, JSON.stringify(b.schedule)]);
      if (b.id === "A1" || b.id === "B1") {
        await client.query(
          `INSERT INTO branch_special_dates(branch_id, special_date, closed, open_time, close_time, label)
           VALUES($1, '2027-03-25', true, NULL, NULL, 'Viernes Santo (ficticio)'),
                 ($1, '2027-03-26', false, '11:00', '16:00', 'Sábado Santo (ficticio)')
           ON CONFLICT (branch_id, special_date) DO NOTHING`,
          [b.id],
        );
      }
      for (const p of m.products) {
        const product = await client.query(
          `INSERT INTO products(id,branch_id,name,price_cents,available,image,option_groups,aisle,description,unit,stock,featured)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name,price_cents=excluded.price_cents,available=excluded.available,image=excluded.image,option_groups=excluded.option_groups,
             aisle=excluded.aisle,description=excluded.description,unit=excluded.unit,stock=excluded.stock,featured=excluded.featured
           WHERE products.branch_id=excluded.branch_id RETURNING id`,
          [p.id, b.id, p.name, p.priceCents, p.available, imagenLocal(p.image), JSON.stringify(p.optionGroups ?? []),
           p.aisle ?? null, p.description ?? null, p.unit ?? null, p.stock ?? null, p.featured === true]);
        if (!product.rowCount) throw new Error("El producto ya pertenece a otra sede.");
      }
      const imagenes = [m.coverImage, ...m.products.map(p => p.image)].map(imagenLocal).filter(Boolean);
      await client.query(`INSERT INTO branch_menu_images (branch_id,path)
        SELECT $1,unnest($2::text[]) ON CONFLICT DO NOTHING`, [b.id, imagenes]);
      for (const user of m.staff) {
        const previa = await client.query('SELECT password_hash FROM staff WHERE id=$1 AND branch_id=$2', [user.id,b.id]);
        const passwordHash = previa.rows[0]?.password_hash ?? nuevaClave(m,user);
        const staff = await client.query(
          `INSERT INTO staff(id,login,password_hash,role,branch_id) VALUES($1,$2,$3,$4,$5)
           ON CONFLICT(id) DO UPDATE SET login=excluded.login,role=excluded.role
           WHERE staff.branch_id=excluded.branch_id RETURNING id`, [user.id,user.login,passwordHash,user.role,b.id]);
        if (!staff.rowCount) throw new Error("El usuario ya pertenece a otra sede.");
      }
      if (publish) {
        await client.query("UPDATE merchants SET published=true WHERE id=$1", [m.id]);
        if (m.demo === true && b.delivery === true) await configurarRepartoDemo(client, b.id);
        if (m.demo === true) await configurarCuponesDemo(client, m);
        await configurarRepartoFicticio(client,m);
        await configurarAdministracionFicticia(client,m);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const mode = process.argv[2];
  if (!["migrate", "seed", "draft", "admin", "demo"].includes(mode)) throw new Error("Usar migrate, seed, demo, draft [archivo-de-ensayo.json] o admin <usuario>.");
  const client = new pg.Client({ connectionString: localConnection().href });
  await client.connect();
  try {
    if (mode === "migrate") await migrate(client);
    else if (mode === "admin") {
      await client.query("BEGIN");
      try { await crearAdministrador(client, process.argv[3], (process.env.QATU_CLAVE_ADMIN ?? process.env.AYP_CLAVE_ADMIN)); await client.query("COMMIT"); }
      catch (error) { await client.query("ROLLBACK"); throw error; }
    } else {
      // 026 · 'demo' carga la semilla de Huamanga (comercios ficticios marcados como demostración) después de la semilla A/B.
      const fixture = mode === "demo" ? await semillaHuamanga() : process.argv[3] ? JSON.parse(await readFile(process.argv[3], "utf8")) : await demoMerchants();
      if (mode === "demo" && !fixture.every(m => m.demo === true && m.staff.length === 0)) throw new Error("La semilla de demostración solo admite comercios demo sin cuentas.");
      // Repetir la carga demo la actualiza: los comercios demo se despublican y se vuelven a publicar.
      if (mode === "demo") await client.query("UPDATE merchants SET published=false WHERE demo");
      await importMerchants(client, fixture, mode === "seed" || mode === "demo");
      if ((mode === "seed" || mode === "demo") && (process.env.QATU_DEMO ?? process.env.AYP_DEMO) === "1") await configurarRepartidoresDemo(client);
    }
    console.log("Operación local completada:", mode);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
