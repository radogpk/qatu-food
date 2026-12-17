import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Recuadro de Huamanga metropolitana: Ayacucho, Carmen Alto, San Juan Bautista, Jesús Nazareno y Andrés Avelino Cáceres.
const BBOX = "-13.20,-74.26,-13.12,-74.17";
const QUERY = `[out:json][timeout:90];
(
  way["highway"](${BBOX});
  way["leisure"](${BBOX});
  way["landuse"](${BBOX});
  way["waterway"](${BBOX});
  way["natural"="water"](${BBOX});
  node["name"](${BBOX});
  way["name"](${BBOX});
);
(._;>;);
out body;`;

await mkdir("datos/mapa", { recursive: true });
console.log("Descargando extracto OpenStreetMap de Huamanga desde Overpass API...");
const res = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": "QatuFood-LocalBuild/0.1",
    Accept: "application/json",
  },
  body: "data=" + encodeURIComponent(QUERY),
});
if (!res.ok) {
  throw new Error(`Error HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
const buf = Buffer.from(await res.arrayBuffer());
await writeFile("datos/mapa/huamanga-osm.json", buf);
const sha256 = createHash("sha256").update(buf).digest("hex");
console.log(`Guardado datos/mapa/huamanga-osm.json (${(buf.length / 1024 / 1024).toFixed(2)} MB, sha256=${sha256})`);
