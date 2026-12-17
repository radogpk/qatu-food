import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import QRCode from "qrcode";

function detectarIpLan() {
  const interfaces = os.networkInterfaces();
  const candidatas = [];
  for (const [nombre, lista] of Object.entries(interfaces)) {
    for (const iface of lista ?? []) {
      if (iface.family !== "IPv4" || iface.internal) continue;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(iface.address)) {
        const prioridad = /wi-?fi|wlan|ethernet/i.test(nombre) && !/vethernet|virtual|docker|wsl|hyper-v/i.test(nombre) ? 0 : 1;
        candidatas.push({ nombre, ip: iface.address, prioridad });
      }
    }
  }
  candidatas.sort((a, b) => a.prioridad - b.prioridad);
  return candidatas[0]?.ip ?? null;
}

const puerto = process.env.PORT || "3000";
const ip = process.argv[2] || detectarIpLan() || "127.0.0.1";
const base = `http://${ip}:${puerto}`;
const qrUrl = `${base}/r/polleria?sede=A1`;

await mkdir(".ayp-local", { recursive: true });
await Promise.all([
  writeFile(path.join(".ayp-local", "qr-telefono.png"), await QRCode.toBuffer(base, { width: 360, margin: 2 })),
  writeFile(path.join(".ayp-local", "qr-polleria.png"), await QRCode.toBuffer(qrUrl, { width: 360, margin: 2 })),
]);

const qrTexto = await QRCode.toString(base, { type: "terminal", small: true });
console.log("\n=== Visualización en teléfonos (misma red Wi-Fi / LAN, sin instalar app) ===");
console.log(`Vitrina común:      ${base}/`);
console.log(`Web directa (QR):   ${qrUrl}`);
console.log(`Panel del comercio: ${base}/gestion`);
console.log(`Portal del aliado:  ${base}/aliado`);
console.log("QR guardados en .ayp-local/qr-telefono.png y .ayp-local/qr-polleria.png\n");
console.log(qrTexto);
if (ip === "127.0.0.1") {
  console.log("Aviso: No se detectó una IP LAN privada; abre la app desde este equipo o pasa tu IP como argumento.");
}
