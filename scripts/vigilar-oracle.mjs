// 041 §3.11 · Monitoreo local gratuito cada 15 min de /api/v1/salud/lista y vencimiento del certificado TLS.
// Uso: node scripts/vigilar-oracle.mjs --url https://ensayo.<dominio> [--min-dias-cert 14] [--sin-aviso] [--registrar-tarea]
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import https from "node:https";
import { resolve } from "node:path";
import tls from "node:tls";
import { pathToFileURL } from "node:url";

function consultarCertificadoTls(u, opts = {}) {
  return new Promise((resolveCert) => {
    const port = Number(u.port || 443);
    const socket = tls.connect(
      {
        host: u.hostname,
        port,
        servername: u.hostname,
        ...(opts.ca ? { ca: opts.ca } : {}),
        timeout: opts.timeoutMs ?? 8000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const autorizado = socket.authorized;
          const validoHasta = cert?.valid_to ? new Date(cert.valid_to).toISOString() : null;
          const diasRestantes = cert?.valid_to
            ? Math.floor((Date.parse(cert.valid_to) - Date.now()) / 86_400_000)
            : null;
          socket.end();
          resolveCert({ ok: Boolean(autorizado && validoHasta), autorizado, validoHasta, diasRestantes, error: autorizado ? null : socket.authorizationError });
        } catch (err) {
          socket.destroy();
          resolveCert({ ok: false, autorizado: false, validoHasta: null, diasRestantes: null, error: err instanceof Error ? err.message : String(err) });
        }
      },
    );
    socket.on("error", (err) => {
      resolveCert({ ok: false, autorizado: false, validoHasta: null, diasRestantes: null, error: err.message });
    });
    socket.setTimeout(opts.timeoutMs ?? 8000, () => {
      socket.destroy();
      resolveCert({ ok: false, autorizado: false, validoHasta: null, diasRestantes: null, error: "Timeout TLS" });
    });
  });
}

function fetchSalud(urlStr, opts = {}) {
  const u = new URL(urlStr);
  if (u.protocol === "https:" && opts.ca) {
    return new Promise((resolveFetch, rejectFetch) => {
      const req = https.request(
        { hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method: "GET", ca: opts.ca },
        (res) => {
          const chunks = [];
          res.on("data", c => chunks.push(c));
          res.on("end", () => {
            const texto = Buffer.concat(chunks).toString("utf8");
            resolveFetch({ status: res.statusCode ?? 0, ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300, texto });
          });
        },
      );
      req.on("error", rejectFetch);
      req.setTimeout(opts.timeoutMs ?? 8000, () => req.destroy(new Error("Timeout HTTP")));
      req.end();
    });
  }
  return fetch(urlStr, { signal: AbortSignal.timeout(opts.timeoutMs ?? 8000) }).then(async (r) => ({
    status: r.status,
    ok: r.ok,
    texto: await r.text(),
  }));
}

export async function verificarSaludYCertificado(baseUrl, opts = {}) {
  const minDias = opts.minDiasCert ?? 14;
  const u = new URL(baseUrl);
  const urlSalud = new URL("/api/v1/salud/lista", u).toString();
  let salud = { ok: false, status: 0, detalle: null };
  try {
    const r = await fetchSalud(urlSalud, opts);
    let json = null;
    try { json = JSON.parse(r.texto); } catch {}
    salud = { ok: r.ok && Boolean(json?.ok), status: r.status, detalle: json };
  } catch (err) {
    salud = { ok: false, status: 0, detalle: err instanceof Error ? err.message : String(err) };
  }

  let tlsInfo = { ok: true, omitido: true };
  if (u.protocol === "https:") {
    tlsInfo = await consultarCertificadoTls(u, opts);
    if (tlsInfo.ok && (tlsInfo.diasRestantes ?? 0) < minDias) {
      tlsInfo = { ...tlsInfo, ok: false, error: `Certificado vence en ${tlsInfo.diasRestantes} días (< ${minDias})` };
    }
  }

  return {
    fechaUTC: new Date().toISOString(),
    url: u.origin,
    ok: Boolean(salud.ok && tlsInfo.ok),
    salud,
    tls: tlsInfo,
  };
}

function mostrarAvisoWindows(titulo, mensaje) {
  if (process.platform !== "win32") return;
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Warning
$n.BalloonTipTitle = '${titulo.replace(/'/g, "''")}'
$n.BalloonTipText = '${mensaje.replace(/'/g, "''")}'
$n.Visible = $true
$n.ShowBalloonTip(5000)
Start-Sleep -Seconds 2
$n.Dispose()
`;
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps], { stdio: "ignore" });
  } catch {}
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (esPrincipal) {
  const args = process.argv.slice(2);
  const idxUrl = args.indexOf("--url");
  const url = idxUrl >= 0 ? args[idxUrl + 1] : process.env.QATU_ORACLE_URL;
  if (!url) {
    console.error("Uso: node scripts/vigilar-oracle.mjs --url https://ensayo.<dominio> [--min-dias-cert 14] [--sin-aviso] [--registrar-tarea]");
    process.exit(2);
  }
  if (args.includes("--registrar-tarea")) {
    if (process.platform !== "win32") {
      console.error("--registrar-tarea solo aplica en Windows.");
      process.exit(2);
    }
    const scriptAbs = resolve("scripts/vigilar-oracle.mjs");
    const cmd = `powershell.exe -NoProfile -WindowStyle Hidden -Command "node '${scriptAbs}' --url '${url}'"`;
    execFileSync("schtasks.exe", ["/Create", "/TN", "QatuFood-VigilarOracle", "/SC", "MINUTE", "/MO", "15", "/TR", cmd, "/F"], { stdio: "inherit" });
    process.exit(0);
  }

  const idxDias = args.indexOf("--min-dias-cert");
  const minDiasCert = idxDias >= 0 ? Number(args[idxDias + 1]) || 14 : 14;
  const resultado = await verificarSaludYCertificado(url, { minDiasCert });

  mkdirSync(".ayp-local", { recursive: true });
  appendFileSync(".ayp-local/vigilancia-oracle.log", `${JSON.stringify(resultado)}\n`, "utf8");
  console.log(JSON.stringify(resultado, null, 2));

  if (!resultado.ok && !args.includes("--sin-aviso")) {
    const motivo = !resultado.salud.ok
      ? `Salud falló (HTTP ${resultado.salud.status})`
      : `TLS: ${resultado.tls.error ?? "error"}`;
    mostrarAvisoWindows("Alerta Qatu Food Oracle", `${resultado.url}: ${motivo}`);
  }
  process.exit(resultado.ok ? 0 : 1);
}
