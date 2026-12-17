import { exec, execFileSync, execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import https from "node:https";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ejecutarDespliegue } from "./desplegar.mjs";

export function esUrlLocalhost(url) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h.endsWith(".localhost");
  } catch {
    return false;
  }
}

export function validarSeguridadTls(baseUrl, env = process.env) {
  if (!esUrlLocalhost(baseUrl) && env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Rechazado: NODE_TLS_REJECT_UNAUTHORIZED=0 está prohibido contra dominios que no sean localhost.");
  }
}

function fetchHttpsConCa(url, opts = {}, caPem = null) {
  if (!url.startsWith("https://") || !caPem) {
    return fetch(url, opts);
  }
  return new Promise((resolveFetch, rejectFetch) => {
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: opts.method || "GET",
        headers: opts.headers || {},
        ca: caPem,
      },
      (res) => {
        const chunks = [];
        let settled = false;
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          if (settled) return;
          settled = true;
          const buf = Buffer.concat(chunks);
          resolveFetch({
            ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300,
            status: res.statusCode ?? 0,
            headers: { get: (k) => res.headers[k.toLowerCase()] ?? null },
            json: async () => JSON.parse(buf.toString("utf8")),
            text: async () => buf.toString("utf8"),
          });
        });
        res.on("close", () => {
          if (!settled && !res.complete) {
            settled = true;
            rejectFetch(new Error("Conexión HTTPS cerrada antes de completar la respuesta."));
          }
        });
      },
    );
    req.on("error", rejectFetch);
    req.setTimeout(15_000, () => req.destroy(new Error("Timeout HTTPS")));
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

function parseEnv(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const conservar = args.includes("--conservar");
  let envFile = ".env.ensayo-produccion";
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--env" && args[i + 1]) envFile = args[i + 1];
  }

  const dockerBin = process.platform === "win32"
    ? "C:\\Users\\luisg\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin"
    : "";
  const envExec = {
    ...process.env,
    ...(dockerBin && !process.env.PATH?.includes(dockerBin)
      ? { PATH: `${dockerBin};${process.env.PATH ?? ""}` }
      : {}),
  };
  delete envExec.NODE_TLS_REJECT_UNAUTHORIZED;

  const run = (cmd, opts = {}) => execSync(cmd, { encoding: "utf8", env: envExec, stdio: opts.stdio ?? "pipe" });

  const envCfg = parseEnv(envFile);
  const dominio = envCfg.QATU_DOMINIO || "localhost";
  const baseUrl = dominio.includes("localhost") ? "https://localhost" : `https://${dominio}`;
  validarSeguridadTls(baseUrl, process.env);

  const informe = {
    fechaUTC: new Date().toISOString(),
    envFile,
    baseUrl,
    conservar,
    pasos: {},
  };

  const adminLogin = "admin.piloto";
  const adminPass = "ClavePiloto#2026!";
  const uPg = envCfg.POSTGRES_USER || "qatu";
  const passPg = envCfg.POSTGRES_PASSWORD || "qatu_local";
  const dbPg = envCfg.POSTGRES_DB || "qatu_food";
  let caPem = null;
  let caPath = null;

  try {
    mkdirSync(".ayp-local/ensayo-docker", { recursive: true });

    // 1. Levantar Docker Compose (en --conservar no reconstruye ni altera configuración si ya está arriba)
    const t0 = performance.now();
    if (!conservar) {
      try { run(`docker compose -f docker-compose.ensayo.yml down -v`); } catch {}
      run(`docker compose -f docker-compose.ensayo.yml --env-file "${envFile}" up -d --build`, { stdio: "inherit" });
    }

    if (esUrlLocalhost(baseUrl)) {
      for (let i = 0; i < 30; i += 1) {
        try {
          const pem = run(`docker compose -f docker-compose.ensayo.yml exec -T caddy cat /data/caddy/pki/authorities/local/root.crt`);
          if (pem.includes("BEGIN CERTIFICATE")) {
            caPath = resolve(".ayp-local/ensayo-docker/caddy-root.crt");
            writeFileSync(caPath, pem);
            caPem = pem;
            break;
          }
        } catch {}
        await new Promise(r => setTimeout(r, 1000));
      }
      if (!caPem) throw new Error("No se pudo extraer la raíz TLS local de Caddy.");
    }

    let listo = false;
    for (let i = 0; i < 45; i += 1) {
      try {
        const r = await fetchHttpsConCa(`${baseUrl}/api/v1/salud`, {}, caPem);
        if (r.ok) { listo = true; break; }
      } catch {}
      await new Promise(r => setTimeout(r, 2000));
    }
    if (!listo) throw new Error("Caddy o app1/app2 no respondieron /api/v1/salud a tiempo.");
    informe.pasos.arranque = { ok: true, duracionMs: Math.round(performance.now() - t0), tlsConCaPropia: Boolean(caPath) };

    const envHijo = { ...envExec, ...(caPath ? { NODE_EXTRA_CA_CERTS: caPath } : {}) };

    if (conservar) {
      // Modo VPS (--conservar): verificar entorno + datos de prueba en base, salud, humo de solo lectura y respaldo.
      let compRes = null;
      try {
        const out = run(`docker compose -f docker-compose.ensayo.yml --env-file "${envFile}" run --rm --no-deps -T app1 node scripts/comprobar-publicacion.mjs --entorno-proceso --consultar-base --json`);
        compRes = JSON.parse(out);
      } catch (err) {
        if (err?.stdout) {
          try { compRes = JSON.parse(String(err.stdout)); } catch {}
        }
        if (!compRes) throw err;
      }
      const bloqueosRelevantes = esUrlLocalhost(baseUrl)
        ? (compRes.bloqueos ?? []).filter(b => b.variable === "QATU_ENSAYO_PUBLICO")
        : (compRes.bloqueos ?? []);
      if (bloqueosRelevantes.length > 0) {
        throw new Error(`comprobar-publicacion bloqueó: ${bloqueosRelevantes.map(b => `${b.variable}: ${b.motivo}`).join("; ")}`);
      }
      informe.pasos.comprobacionPublicacion = { ok: true, bloqueosIgnoradosLocalhost: esUrlLocalhost(baseUrl) ? (compRes.bloqueos?.length ?? 0) : 0 };

      const rLista = await fetchHttpsConCa(`${baseUrl}/api/v1/salud/lista`, {}, caPem);
      if (!rLista.ok) throw new Error(`/api/v1/salud/lista respondió ${rLista.status}`);
      const tHumo = performance.now();
      execFileSync(process.execPath, ["--test", "tests/despliegue/humo.test.mjs"], {
        stdio: "inherit",
        env: { ...envHijo, QATU_ENSAYO_DOCKER: "1", QATU_HUMO_SOLO_LECTURA: "1", QATU_ENSAYO_URL: baseUrl },
      });
      informe.pasos.humoSoloLectura = { ok: true, duracionMs: Math.round(performance.now() - tHumo) };
      run(`docker compose -f docker-compose.ensayo.yml exec -T postgres pg_dump -U ${uPg} -d ${dbPg} -Fc -f /tmp/ensayo-vps-lectura.dump`);
      const dumpBytes = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres wc -c /tmp/ensayo-vps-lectura.dump`).trim().split(/\s+/)[0]);
      informe.pasos.respaldo = { ok: true, dumpBytes };
      informe.ok = true;
      return;
    }

    // 2. preparar-produccion.mjs --base-remota y crear-admin.mjs dentro de app1
    const prepRaw = run(`docker compose -f docker-compose.ensayo.yml exec -T app1 node scripts/preparar-produccion.mjs --base-remota --si`);
    informe.pasos.prepararProduccion = JSON.parse(prepRaw.trim());

    let listaOk = false;
    for (let i = 0; i < 15; i += 1) {
      try {
        const r = await fetchHttpsConCa(`${baseUrl}/api/v1/salud/lista`, {}, caPem);
        if (r.ok) { listaOk = true; break; }
      } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }
    if (!listaOk) throw new Error("/api/v1/salud/lista no respondió 200 tras preparar-produccion.");

    run(`docker compose -f docker-compose.ensayo.yml exec -T app1 sh -c "printf '%s' '${adminPass}' > /tmp/admin_pass && QATU_ADMIN_PASSWORD_FILE=/tmp/admin_pass QATU_ENSAYO_LOCAL=1 node scripts/crear-admin.mjs --login ${adminLogin} --confirmar-auto --base-remota --si > /tmp/admin_out.json"`);
    const adminOut = JSON.parse(run(`docker compose -f docker-compose.ensayo.yml exec -T app1 cat /tmp/admin_out.json`));
    run(`docker compose -f docker-compose.ensayo.yml exec -T app1 rm -f /tmp/admin_out.json`);
    informe.pasos.crearAdmin = { ok: true, login: adminOut.login, codigos: adminOut.codigosRecuperacion.length };

    // 3. Prueba de humo completa contra Caddy
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "INSERT INTO delivery_carriers(id, login, password_hash) VALUES('aliado-ensayo', 'operador.ensayo', 'hash-no-usado') ON CONFLICT DO NOTHING; INSERT INTO delivery_rules(carrier_id, zone, slot, starts_at, cutoff, capacity, fee_cents, carrier_cents) VALUES('aliado-ensayo', 'Centro', 'Ensayo', '00:00', '23:59', 50, 700, 600) ON CONFLICT DO NOTHING;"`);
    const tHumo = performance.now();
    execFileSync(process.execPath, ["--test", "tests/despliegue/humo.test.mjs"], {
      stdio: "inherit",
      env: {
        ...envHijo,
        QATU_ENSAYO_DOCKER: "1",
        QATU_ENSAYO_URL: baseUrl,
        QATU_ADMIN_LOGIN: adminLogin,
        QATU_ADMIN_PASSWORD: adminPass,
        QATU_ADMIN_TOTP_SECRETO: adminOut.secreto,
      },
    });
    informe.pasos.humo = { ok: true, duracionMs: Math.round(performance.now() - tHumo) };

    // 4. Modo carga (Caddyfile.carga + QATU_PROXIES_CONFIABLES=2) usando scripts/ensayar-carga.mjs --base-url --ip-por-comprador
    run(`docker compose -f docker-compose.ensayo.yml -f docker-compose.carga.yml --env-file "${envFile}" up -d`, { stdio: "inherit" });
    let cargaLista = false;
    let ultimoErrCarga = "";
    for (let i = 0; i < 60; i += 1) {
      try {
        const r = await fetchHttpsConCa(`${baseUrl}/api/v1/salud`, {}, caPem);
        if (r.ok) {
          const psRaw = run(`docker compose -f docker-compose.ensayo.yml -f docker-compose.carga.yml ps --format json`);
          const svcs = psRaw.trim().split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));
          const h1 = svcs.find(s => s.Service === "app1")?.Health;
          const h2 = svcs.find(s => s.Service === "app2")?.Health;
          if (h1 === "healthy" && h2 === "healthy") {
            cargaLista = true;
            break;
          }
          ultimoErrCarga = `app1=${h1 ?? "?"} app2=${h2 ?? "?"}`;
        } else {
          ultimoErrCarga = `status=${r.status}`;
        }
      } catch (e) {
        ultimoErrCarga = e instanceof Error ? e.message : String(e);
      }
      await new Promise(r => setTimeout(r, 1000));
    }
    if (!cargaLista) throw new Error(`El stack en modo carga no respondió /api/v1/salud en app1/app2: ${ultimoErrCarga}`);
    await Promise.all([
      fetchHttpsConCa(`${baseUrl}/api/v1/salud/lista`, {}, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/salud/lista`, {}, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/carritos`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/carritos`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/carritos/revisar`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/carritos/revisar`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/pedidos`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
      fetchHttpsConCa(`${baseUrl}/api/v1/pedidos`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, caPem).catch(() => {}),
    ]);
    await new Promise(r => setTimeout(r, 2500));

    execFileSync(
      process.execPath,
      [`--env-file=${envFile}`, "scripts/ensayar-carga.mjs", "--base-url", baseUrl, "--ip-por-comprador"],
      {
        stdio: "inherit",
        env: {
          ...envHijo,
          DATABASE_URL: `postgres://${uPg}:${passPg}@127.0.0.1:55433/${dbPg}`,
        },
      },
    );
    informe.pasos.cargaCaddy = JSON.parse(readFileSync(".ayp-local/evidencia-010/carga-caddy.json", "utf8"));
    try {
      const statsRaw = run('docker stats --no-stream --format "{{.Name}}|{{.MemUsage}}|{{.MemPerc}}"');
      informe.pasos.memoriaDocker = statsRaw.split(/\r?\n/).filter(Boolean).map(l => {
        const [nombre, uso, pct] = l.split("|");
        return { nombre, uso, pct };
      });
    } catch { /* sin stats */ }

    // 5. Resistencia: 50 compras simultáneas con IP propia + 1 reintento idempotente ante 502/503/red al caer app1
    const { rows } = JSON.parse(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT json_build_object('rows', json_agg(json_build_object('branchId', b.id, 'tok', b.direct_entry_token, 'prodId', p.id))) FROM branches b JOIN merchants m ON m.id=b.merchant_id JOIN products p ON p.branch_id=b.id WHERE b.id='A1' AND m.published AND p.available LIMIT 1"`));
    const target = rows?.[0];
    if (!target) throw new Error("No se encontró comercio/producto publicado para resistencia.");
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "UPDATE orders SET status='entregado' WHERE branch_id='${target.branchId}' AND status IN ('recibido','aceptado','en_preparacion','listo','en_camino'); UPDATE branches SET capacity_active=100, orders_paused=false, pause_kind=NULL, pause_reason='', auto_busy_extra_minutes=0 WHERE id='${target.branchId}';"`);

    const postConReintento = async (url, body, ip) => {
      const reqOpts = { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) };
      let reintentos = 0;
      let res;
      try {
        res = await fetchHttpsConCa(url, reqOpts, caPem);
        if (res.status === 502 || res.status === 503) {
          reintentos += 1;
          await new Promise(r => setTimeout(r, 350));
          res = await fetchHttpsConCa(url, reqOpts, caPem);
        }
      } catch {
        reintentos += 1;
        await new Promise(r => setTimeout(r, 350));
        res = await fetchHttpsConCa(url, reqOpts, caPem);
      }
      return { res, reintentos };
    };

    const comprarResistencia = async (idx) => {
      const ip = `198.18.20.${idx + 1}`;
      let totalReintentos = 0;
      const c = await postConReintento(`${baseUrl}/api/v1/carritos`, { branchId: target.branchId, entryToken: target.tok }, ip);
      totalReintentos += c.reintentos;
      if (!c.res.ok) return { ok: false, status: c.res.status, reintentos: totalReintentos };
      const { cartToken } = await c.res.json();

      const r = await postConReintento(`${baseUrl}/api/v1/carritos/revisar`, {
        cartToken, items: [{ productId: target.prodId, quantity: 1 }], medioPago: "efectivo",
      }, ip);
      totalReintentos += r.reintentos;
      if (!r.res.ok) return { ok: false, status: r.res.status, reintentos: totalReintentos };
      const { revision } = await r.res.json();

      const intento = `res-${idx}-${randomUUID()}`;
      const p = await postConReintento(`${baseUrl}/api/v1/pedidos`, {
        cartToken, revision, intento, nombre: `Resistencia ${idx}`, contacto: "987651" + String(idx).padStart(3, "0"), aceptaTerminos: true,
      }, ip);
      totalReintentos += p.reintentos;
      if (!p.res.ok) return { ok: false, status: p.res.status, reintentos: totalReintentos };
      const ped = await p.res.json();
      return { ok: true, status: p.res.status, ref: ped.reference, reintentos: totalReintentos };
    };

    const antesOrders = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    const tRes = performance.now();
    const stopProm = new Promise(resolveStop => setTimeout(() => {
      exec("docker compose -f docker-compose.ensayo.yml stop -t 1 app1", { env: envExec }, () => resolveStop());
    }, 100));
    let pgDurante = "";
    const diagTimer = setTimeout(() => {
      try {
        pgDurante = run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "SELECT pid, state, wait_event_type, wait_event, pg_blocking_pids(pid) AS blockers, left(query, 90) FROM pg_stat_activity WHERE datname='${dbPg}' AND state <> 'idle';"`);
      } catch {}
    }, 3000);
    const [res50] = await Promise.all([Promise.all(Array.from({ length: 50 }, (_, i) => comprarResistencia(i))), stopProm]);
    clearTimeout(diagTimer);
    const despuesOrders = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    const ok50 = res50.filter(r => r.ok);
    const refs50 = new Set(ok50.map(r => r.ref));
    const desgloseEstados = res50.reduce((m, r) => {
      const k = String(r.status);
      return { ...m, [k]: (m[k] ?? 0) + 1 };
    }, {});
    const comprasConReintento = res50.filter(r => r.reintentos > 0).length;
    if (ok50.length !== 50 || refs50.size !== 50 || (despuesOrders - antesOrders) !== 50) {
      let diag = pgDurante ? "PG_DURANTE:\n" + pgDurante + "\n" : "";
      try { diag += run(`docker compose -f docker-compose.ensayo.yml logs --tail=15 app2 caddy`); } catch {}
      throw new Error(`Resistencia esperada 50/50: ok=${ok50.length}, refs=${refs50.size}, deltaOrders=${despuesOrders - antesOrders}, desglose=${JSON.stringify(desgloseEstados)}\n${diag}`);
    }
    run(`docker compose -f docker-compose.ensayo.yml start app1`);
    for (let i = 0; i < 30; i += 1) {
      const cid = run("docker compose -f docker-compose.ensayo.yml ps -q app1").trim();
      const st = cid ? run(`docker inspect --format "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}" ${cid}`).trim() : "";
      if (st === "healthy") break;
      await new Promise(r => setTimeout(r, 1000));
    }

    // 5b. A1: Parada normal (SIGTERM sin -t 1) en medio de 50 compras simultáneas
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "UPDATE orders SET status='entregado' WHERE branch_id='${target.branchId}' AND status IN ('recibido','aceptado','en_preparacion','listo','en_camino'); UPDATE branches SET capacity_active=100, orders_paused=false, pause_kind=NULL, pause_reason='', auto_busy_extra_minutes=0 WHERE id='${target.branchId}';"`);
    const antesNormal = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    let stopNormalMs = 0;
    const stopNormalProm = new Promise(resolveStop => setTimeout(() => {
      const tStop = performance.now();
      exec("docker compose -f docker-compose.ensayo.yml stop app1", { env: envExec }, () => {
        stopNormalMs = Math.round(performance.now() - tStop);
        resolveStop();
      });
    }, 100));
    const [resNormal50] = await Promise.all([
      Promise.all(Array.from({ length: 50 }, (_, i) => comprarResistencia(i + 50))),
      stopNormalProm,
    ]);
    const despuesNormal = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    const okNormal50 = resNormal50.filter(r => r.ok);
    const refsNormal50 = new Set(okNormal50.map(r => r.ref));
    if (okNormal50.length !== 50 || refsNormal50.size !== 50 || (despuesNormal - antesNormal) !== 50) {
      const desgloseNormal = resNormal50.reduce((m, r) => ({ ...m, [String(r.status)]: (m[String(r.status)] ?? 0) + 1 }), {});
      throw new Error(`Parada normal 50/50 falló: ok=${okNormal50.length}, refs=${refsNormal50.size}, deltaOrders=${despuesNormal - antesNormal}, desglose=${JSON.stringify(desgloseNormal)}`);
    }
    if (stopNormalMs >= 20_000) {
      throw new Error(`Parada normal de app1 tardó ${stopNormalMs} ms (>= 20 000 ms).`);
    }
    run(`docker compose -f docker-compose.ensayo.yml start app1`);
    await new Promise(r => setTimeout(r, 4000));

    // 5c. B3: Despliegue sin cortes (scripts/desplegar.mjs) durante 50 compras + ensayo de rollback
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "UPDATE orders SET status='entregado' WHERE branch_id='${target.branchId}' AND status IN ('recibido','aceptado','en_preparacion','listo','en_camino'); UPDATE branches SET capacity_active=100, orders_paused=false, pause_kind=NULL, pause_reason='', auto_busy_extra_minutes=0 WHERE id='${target.branchId}';"`);
    const antesDespl = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    const [resDespl50, resultadoDespliegue] = await Promise.all([
      Promise.all(Array.from({ length: 50 }, (_, i) => comprarResistencia(i + 100))),
      ejecutarDespliegue({ composeFiles: ["docker-compose.ensayo.yml", "docker-compose.carga.yml"], envFile, esperaS: 60, sinBuild: true, simularFalloSalud: false, permitirEnsayo: true }),
    ]);
    const despuesDespl = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM orders"`).trim());
    const okDespl50 = resDespl50.filter(r => r.ok);
    const refsDespl50 = new Set(okDespl50.map(r => r.ref));
    if (!resultadoDespliegue.ok || okDespl50.length !== 50 || refsDespl50.size !== 50 || (despuesDespl - antesDespl) !== 50) {
      throw new Error(`Despliegue sin cortes falló: despl=${JSON.stringify(resultadoDespliegue)}, ok=${okDespl50.length}, refs=${refsDespl50.size}, deltaOrders=${despuesDespl - antesDespl}`);
    }
    const resultadoRollback = await ejecutarDespliegue({ composeFiles: ["docker-compose.ensayo.yml"], envFile, esperaS: 10, sinBuild: true, simularFalloSalud: true, permitirEnsayo: true });
    if (resultadoRollback.ok || !resultadoRollback.rollback) {
      throw new Error(`Rollback esperado tras fallo simulado: ${JSON.stringify(resultadoRollback)}`);
    }

    // 5d. B2: Restaurar postgres sin docker-compose.carga.yml y verificar TLS activo y sin puertos publicados al host
    run(`docker compose -f docker-compose.ensayo.yml --env-file "${envFile}" up -d --wait --force-recreate postgres`, { stdio: "inherit" });
    let pgPuertoPublicado = "";
    try { pgPuertoPublicado = run("docker compose -f docker-compose.ensayo.yml port postgres 5432").trim(); } catch {}
    if (pgPuertoPublicado && pgPuertoPublicado !== ":0") {
      throw new Error(`PostgreSQL no debe publicar puertos fuera del compose: ${pgPuertoPublicado}`);
    }
    const pgSslOn = run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SHOW ssl"`).trim();
    const pgSslConns = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "SELECT count(*) FROM pg_stat_ssl WHERE ssl"`).trim());
    if (pgSslOn !== "on" || pgSslConns < 1) {
      throw new Error(`PostgreSQL TLS no activo: ssl=${pgSslOn}, conns=${pgSslConns}`);
    }

    const tPg = performance.now();
    run(`docker compose -f docker-compose.ensayo.yml restart postgres`);
    let pgOk = false;
    for (let i = 0; i < 30; i += 1) {
      try { const r = await fetchHttpsConCa(`${baseUrl}/api/v1/salud/lista`, {}, caPem); if (r.ok) { pgOk = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }
    const pgMs = Math.round(performance.now() - tPg);

    const tApp2 = performance.now();
    run(`docker compose -f docker-compose.ensayo.yml stop app2`);
    const app2StopMs = Math.round(performance.now() - tApp2);
    run(`docker compose -f docker-compose.ensayo.yml start app2`);

    informe.pasos.resistencia = {
      caidaApp1: {
        total: 50,
        exitosas: ok50.length,
        errores: 50 - ok50.length,
        referenciasUnicas: refs50.size,
        deltaOrders: despuesOrders - antesOrders,
        desgloseEstados,
        comprasConReintento,
        duracionMs: Math.round(performance.now() - tRes),
      },
      paradaNormalApp1: {
        total: 50,
        exitosas: okNormal50.length,
        referenciasUnicas: refsNormal50.size,
        deltaOrders: despuesNormal - antesNormal,
        apagadoMs: stopNormalMs,
      },
      despliegueSinCortes: {
        ...resultadoDespliegue,
        exitosas: okDespl50.length,
        referenciasUnicas: refsDespl50.size,
        deltaOrders: despuesDespl - antesDespl,
      },
      rollbackDespliegue: resultadoRollback,
      postgresTls: { ssl: pgSslOn, conexionesTls: pgSslConns, puertoPublicado: false },
      reinicioPostgres: { recuperado: pgOk, tiempoMs: pgMs },
      paradaApp2: { sigtermMs: app2StopMs },
    };

    // 6. Restaurar configuración normal (sin Caddyfile.carga ni QATU_PROXIES_CONFIABLES=2) y comprobar rechazo XFF falsificado
    run(`docker compose -f docker-compose.ensayo.yml --env-file "${envFile}" up -d --force-recreate app1 app2 caddy`, { stdio: "inherit" });
    let normalOk = false;
    for (let i = 0; i < 30; i += 1) {
      try { const r = await fetchHttpsConCa(`${baseUrl}/api/v1/salud`, {}, caPem); if (r.ok) { normalOk = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }
    if (!normalOk) throw new Error("El stack restaurado a configuración normal no respondió /api/v1/salud.");

    let ultimoStatusXff = 0;
    for (let i = 0; i < 31; i += 1) {
      const r = await fetchHttpsConCa(`${baseUrl}/api/v1/gestion/sesion`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${i + 1}` },
        body: JSON.stringify({ login: `xff.postcarga.${i}`, password: "mal" }),
      }, caPem);
      ultimoStatusXff = r.status;
      if (r.status === 429) break;
    }
    if (ultimoStatusXff !== 429) {
      throw new Error(`Tras restaurar configuración normal, XFF falsificado debió dar 429 y dio ${ultimoStatusXff}.`);
    }
    informe.pasos.verificacionXffNormal = { ok: true, status: ultimoStatusXff };

    // 7. Respaldo y restauración con comparación de todas las tablas principales
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres pg_dump -U ${uPg} -d ${dbPg} -Fc -f /tmp/ensayo-039.dump`);
    const dumpBytes = Number(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres wc -c /tmp/ensayo-039.dump`).trim().split(/\s+/)[0]);
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "DROP DATABASE IF EXISTS ensayo_restore;" -c "CREATE DATABASE ensayo_restore;"`);
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres pg_restore -U ${uPg} -d ensayo_restore --no-owner --no-privileges /tmp/ensayo-039.dump`);
    const conteosSql = `SELECT json_build_object('orders',(SELECT count(*) FROM orders),'merchants',(SELECT count(*) FROM merchants),'products',(SELECT count(*) FROM products),'delivery_riders',(SELECT count(*) FROM delivery_riders),'platform_admins',(SELECT count(*) FROM platform_admins),'admin_audit',(SELECT count(*) FROM admin_audit))`;
    const origCounts = JSON.parse(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -tAc "${conteosSql}"`));
    const restCounts = JSON.parse(run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ensayo_restore -tAc "${conteosSql}"`));
    run(`docker compose -f docker-compose.ensayo.yml exec -T postgres psql -U ${uPg} -d ${dbPg} -c "DROP DATABASE ensayo_restore;"`);
    if (JSON.stringify(origCounts) !== JSON.stringify(restCounts)) {
      throw new Error(`Conteos distintos tras restaurar: orig=${JSON.stringify(origCounts)} rest=${JSON.stringify(restCounts)}`);
    }
    informe.pasos.respaldo = { ok: true, dumpBytes, conteos: origCounts };
    informe.ok = true;
  } finally {
    if (!conservar) {
      try { run(`docker compose -f docker-compose.ensayo.yml down -v`, { stdio: "inherit" }); } catch {}
    }
    mkdirSync(".ayp-local/ensayo-docker", { recursive: true });
    const nombre = `.ayp-local/ensayo-docker/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(nombre, JSON.stringify(informe, null, 2));
    console.log("INFORME_ENSAYO_DOCKER", resolve(nombre));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
