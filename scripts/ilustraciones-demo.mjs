// 026 · Ilustraciones vectoriales propias para la semilla de demostración (sin fotos descargadas).
// Genera public/imagenes/demo/{productos,portadas,logos}/*.jpg con Chromium local (Playwright).
// Uso: node scripts/ilustraciones-demo.mjs   (lee db/seed/huamanga-demo.json para portadas y logos)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const raiz = resolve(".");
const salida = resolve("public/imagenes/demo");

// ---------- piezas básicas ----------
const sombra = (cx, cy, rx, ry = rx * 0.18) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#1d1b2f" opacity=".12"/>`;
const plato = (cx = 200, cy = 220, r = 150) =>
  sombra(cx, cy + r * 0.62, r * 0.95) +
  `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.62}" fill="#fff"/><ellipse cx="${cx}" cy="${cy}" rx="${r * 0.78}" ry="${r * 0.48}" fill="#f3efe9"/>`;
const tazon = (cx = 200, cy = 210, r = 130, interior = "#f3efe9", exterior = "#fff") =>
  sombra(cx, cy + r * 0.95, r * 0.9) +
  `<path d="M${cx - r} ${cy} A${r} ${r * 0.95} 0 0 0 ${cx + r} ${cy} Z" fill="${exterior}"/>` +
  `<path d="M${cx - r} ${cy} A${r} ${r * 0.95} 0 0 0 ${cx + r} ${cy}" fill="none" stroke="#e3e0db" stroke-width="3"/>` +
  `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.32}" fill="${exterior}"/><ellipse cx="${cx}" cy="${cy}" rx="${r * 0.9}" ry="${r * 0.26}" fill="${interior}"/>`;
const puntos = (lista, color, r = 6) => lista.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`).join("");
const botella = (color, etiqueta, { ancho = 70, alto = 250, cuello = 26, tapa = "#3d3a4a", x = 200 } = {}) => {
  const base = 330, top = base - alto;
  return sombra(x, base + 4, ancho * 0.8, 10) +
    `<rect x="${x - cuello / 2}" y="${top - 10}" width="${cuello}" height="22" rx="4" fill="${tapa}"/>` +
    `<path d="M${x - cuello / 2} ${top + 10} L${x - cuello / 2} ${top + 50} Q${x - ancho} ${top + 80} ${x - ancho} ${top + 120} L${x - ancho} ${base - 12} Q${x - ancho} ${base} ${x - ancho + 12} ${base} L${x + ancho - 12} ${base} Q${x + ancho} ${base} ${x + ancho} ${base - 12} L${x + ancho} ${top + 120} Q${x + ancho} ${top + 80} ${x + cuello / 2} ${top + 50} L${x + cuello / 2} ${top + 10} Z" fill="${color}"/>` +
    `<rect x="${x - ancho}" y="${top + 140}" width="${ancho * 2}" height="70" fill="${etiqueta}"/>` +
    `<rect x="${x - ancho + 14}" y="${top + 125}" width="10" height="${alto - 150}" rx="5" fill="#fff" opacity=".25"/>`;
};
const caja = (color, franja, { x = 110, y = 110, w = 180, h = 210 } = {}) =>
  sombra(x + w / 2, y + h + 4, w * 0.6, 10) +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${color}"/>` +
  `<rect x="${x}" y="${y + h * 0.42}" width="${w}" height="${h * 0.3}" fill="${franja}"/>` +
  `<rect x="${x + 14}" y="${y + 12}" width="10" height="${h - 24}" rx="5" fill="#fff" opacity=".22"/>`;
const bolsa = (color, franja, icono = "") =>
  sombra(200, 334, 120, 12) +
  `<path d="M95 110 L305 110 L320 325 Q320 335 310 335 L90 335 Q80 335 80 325 Z" fill="${color}"/>` +
  `<path d="M95 110 L305 110 L300 135 L100 135 Z" fill="#000" opacity=".12"/>` +
  `<rect x="88" y="190" width="224" height="80" fill="${franja}"/>` + icono;

// ---------- productos ----------
const P = {
  pollo: () => plato() +
    `<path d="M120 200 Q150 120 230 140 Q290 160 270 220 Q250 270 180 262 Q120 255 120 200Z" fill="#c8731f"/>` +
    `<path d="M140 200 Q160 150 225 160 Q265 172 255 212" fill="none" stroke="#e39a3b" stroke-width="10" stroke-linecap="round"/>` +
    `<rect x="262" y="230" width="60" height="12" rx="6" transform="rotate(-25 262 230)" fill="#f2d39b"/>` +
    [0, 1, 2, 3, 4].map(i => `<rect x="${250 + i * 12}" y="${180 + (i % 2) * 10}" width="11" height="70" rx="4" fill="#f5c542" transform="rotate(${18 + i * 4} 260 220)"/>`).join("") +
    `<path d="M100 240 Q120 220 150 236 Q130 262 100 240Z" fill="#4c9a3f"/>`,
  "pollo-entero": () => plato() +
    `<ellipse cx="200" cy="205" rx="105" ry="70" fill="#b8641a"/><ellipse cx="185" cy="190" rx="70" ry="40" fill="#d9822b"/>` +
    `<ellipse cx="290" cy="235" rx="34" ry="20" fill="#b8641a"/><ellipse cx="110" cy="235" rx="34" ry="20" fill="#b8641a"/>` +
    `<path d="M150 185 Q185 165 230 180" stroke="#f0a64a" stroke-width="9" fill="none" stroke-linecap="round"/>`,
  papas: () => sombra(200, 335, 90, 12) +
    [0, 1, 2, 3, 4, 5, 6].map(i => `<rect x="${130 + i * 20}" y="${70 + (i % 3) * 18}" width="16" height="150" rx="5" fill="${i % 2 ? "#f5c542" : "#f2b632"}" transform="rotate(${-12 + i * 4} 200 220)"/>`).join("") +
    `<path d="M110 170 L290 170 L265 335 L135 335 Z" fill="#d6084c"/><path d="M110 170 L290 170 L285 200 L115 200Z" fill="#a8063c"/>` +
    `<circle cx="200" cy="265" r="28" fill="#fff" opacity=".9"/>`,
  pizza: () => sombra(200, 330, 150, 16) +
    `<circle cx="200" cy="200" r="150" fill="#d99a4e"/><circle cx="200" cy="200" r="128" fill="#e8473a"/><circle cx="200" cy="200" r="122" fill="#f7d774"/>` +
    puntos([[150, 150], [240, 140], [200, 210], [130, 240], [270, 230], [210, 290], [160, 300], [290, 170]], "#c2312b", 17) +
    puntos([[180, 120], [260, 270], [110, 190], [230, 180]], "#3f8f3a", 9) +
    [30, 90, 150, 210, 270, 330].map(a => `<line x1="200" y1="200" x2="${200 + 128 * Math.cos(a * Math.PI / 180)}" y2="${200 + 128 * Math.sin(a * Math.PI / 180)}" stroke="#c98d43" stroke-width="3" opacity=".6"/>`).join(""),
  hamburguesa: () => sombra(200, 330, 140, 14) +
    `<path d="M70 190 Q70 70 200 70 Q330 70 330 190 Z" fill="#e0a04a"/>` + puntos([[150, 110], [200, 95], [250, 115], [175, 140], [230, 140]], "#fbe6b8", 5) +
    `<path d="M60 195 Q100 180 130 200 Q160 180 200 200 Q240 180 270 200 Q300 180 340 195 L340 210 L60 210Z" fill="#5fae4a"/>` +
    `<rect x="65" y="205" width="270" height="26" rx="10" fill="#f6c443"/>` +
    `<rect x="70" y="228" width="260" height="42" rx="20" fill="#6b3a1f"/>` +
    `<rect x="80" y="262" width="240" height="14" rx="6" fill="#d6084c" opacity=".85"/>` +
    `<path d="M75 278 L325 278 Q325 320 200 320 Q75 320 75 278Z" fill="#d9944a"/>`,
  salchipapa: () => plato() + [0, 1, 2, 3, 4, 5].map(i => `<rect x="${120 + i * 26}" y="${170 + (i % 3) * 14}" width="14" height="80" rx="5" fill="#f5c542" transform="rotate(${-30 + i * 12} 200 210)"/>`).join("") +
    puntos([[150, 230], [190, 245], [235, 232], [265, 210], [175, 200], [220, 190]], "#c2502d", 15) + puntos([[150, 230], [190, 245], [235, 232]], "#e07a50", 6),
  chaufa: () => plato() + `<ellipse cx="200" cy="210" rx="115" ry="62" fill="#f1cf7a"/>` +
    puntos([[150, 200], [180, 225], [220, 195], [250, 225], [200, 240], [170, 185], [240, 205], [130, 222], [270, 200]], "#d6084c", 6) +
    puntos([[160, 215], [205, 210], [235, 240], [185, 195], [260, 218], [145, 238]], "#3f8f3a", 5) + puntos([[190, 222], [225, 225], [165, 238]], "#fff8d8", 7),
  tallarin: () => tazon(200, 190, 135, "#f4d58d") +
    [0, 1, 2, 3, 4].map(i => `<path d="M${110 + i * 30} 190 q15 -20 30 0 t30 0" stroke="#e7b75a" stroke-width="7" fill="none"/>`).join("") +
    puntos([[170, 180], [235, 185], [205, 195]], "#3f8f3a", 7) + puntos([[150, 190], [260, 192]], "#c2502d", 8) +
    `<rect x="250" y="60" width="9" height="160" rx="4" fill="#8a5a2b" transform="rotate(25 250 60)"/><rect x="272" y="60" width="9" height="160" rx="4" fill="#8a5a2b" transform="rotate(30 272 60)"/>`,
  wantan: () => tazon(200, 190, 135, "#f6e1b0") + [[150, 185], [210, 178], [255, 190], [180, 198]].map(([x, y]) =>
    `<path d="M${x - 30} ${y} Q${x} ${y - 40} ${x + 30} ${y} Q${x} ${y + 14} ${x - 30} ${y}Z" fill="#f2c46d" stroke="#d69c3f" stroke-width="3"/>`).join(""),
  "puca-picante": () => plato() +
    `<path d="M90 215 Q100 150 190 160 Q220 200 190 260 Q110 265 90 215Z" fill="#b5321f"/>` + puntos([[120, 200], [150, 225], [165, 190], [130, 235]], "#d97a2f", 9) +
    `<ellipse cx="250" cy="200" rx="60" ry="38" fill="#fff"/>` + puntos([[225, 195], [255, 210], [270, 190], [245, 185]], "#f1ede5", 6) +
    `<ellipse cx="248" cy="252" rx="42" ry="22" fill="#fff"/><circle cx="252" cy="250" r="13" fill="#f2a71b"/>` + puntos([[140, 165], [175, 172]], "#3f8f3a", 5),
  qapchi: () => tazon(200, 190, 135, "#f3ecd6") + puntos([[150, 185], [180, 195], [210, 178], [240, 192], [265, 182], [170, 172], [225, 198]], "#4c9a3f", 5) +
    [[95, 280], [305, 280]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="34" ry="24" fill="#d9a05b"/><ellipse cx="${x - 6}" cy="${y - 6}" rx="12" ry="7" fill="#e9bd80"/>`).join(""),
  chicharron: () => plato() + [[140, 200], [185, 185], [230, 205], [165, 235], [215, 240], [260, 225]].map(([x, y]) =>
    `<path d="M${x - 26} ${y} Q${x - 20} ${y - 26} ${x + 6} ${y - 22} Q${x + 30} ${y - 8} ${x + 22} ${y + 16} Q${x} ${y + 26} ${x - 26} ${y}Z" fill="#a8551f"/><path d="M${x - 14} ${y - 8} Q${x} ${y - 16} ${x + 12} ${y - 6}" stroke="#d98a45" stroke-width="5" fill="none"/>`).join("") +
    puntos([[110, 230], [285, 190], [120, 205]], "#f6e7b8", 9) + `<path d="M270 255 q20 -20 40 0" stroke="#a8063c" stroke-width="6" fill="none"/>`,
  caldo: () => tazon(200, 190, 135, "#f4cf6f") + `<ellipse cx="180" cy="190" rx="30" ry="12" fill="#e6b45a"/><ellipse cx="235" cy="188" rx="22" ry="9" fill="#fff6dc"/>` +
    puntos([[150, 182], [210, 198], [260, 185], [195, 180]], "#4c9a3f", 5),
  ceviche: () => tazon(200, 190, 135, "#f6f1e6") + puntos([[150, 185], [185, 178], [220, 192], [250, 180], [170, 198], [235, 200]], "#ffffff", 14) +
    [0, 1, 2].map(i => `<path d="M${140 + i * 50} ${170 + i * 6} q15 -12 30 0" stroke="#a8063c" stroke-width="6" fill="none"/>`).join("") +
    `<circle cx="285" cy="270" r="30" fill="#8bc34a"/><circle cx="285" cy="270" r="22" fill="#c5e1a5"/>` +
    `<ellipse cx="110" cy="275" rx="30" ry="22" fill="#e2a04a"/>` + puntos([[110, 275], [100, 268], [120, 282]], "#f2c46d", 6),
  anticucho: () => plato() + [0, 1, 2].map(i => `<line x1="80" y1="${170 + i * 35}" x2="330" y2="${150 + i * 35}" stroke="#a37a4a" stroke-width="5"/>` +
    [0, 1, 2, 3].map(j => `<rect x="${110 + j * 50}" y="${150 + i * 35 - j * 4}" width="40" height="30" rx="8" fill="#8a3a1c"/>`).join("")).join("") +
    puntos([[300, 260], [280, 270]], "#f2d39b", 14),
  parrilla: () => plato() + `<path d="M100 200 Q110 150 190 160 Q240 170 230 220 Q200 260 140 250 Q100 240 100 200Z" fill="#7a2e14"/>` +
    [0, 1, 2].map(i => `<line x1="${120 + i * 30}" y1="175" x2="${150 + i * 30}" y2="245" stroke="#4d1c0b" stroke-width="5"/>`).join("") +
    `<rect x="230" y="190" width="100" height="34" rx="17" fill="#a8452a"/><rect x="225" y="235" width="95" height="30" rx="15" fill="#8a3a1c"/>` + puntos([[260, 170], [290, 180]], "#5fae4a", 10),
  ensalada: () => tazon(200, 190, 135, "#dfeecf") + puntos([[150, 185], [205, 175], [250, 190], [180, 198], [230, 200]], "#5fae4a", 18) +
    puntos([[165, 178], [240, 182], [210, 196]], "#e8473a", 11) + puntos([[190, 186], [225, 186], [150, 198], [265, 196]], "#f4e4b8", 5),
  bowl: () => tazon(200, 190, 135, "#f3ead2") + `<path d="M110 190 A90 26 0 0 1 200 166 L200 190Z" fill="#5fae4a"/><path d="M200 166 A90 26 0 0 1 290 190 L200 190Z" fill="#f2a71b"/>` +
    puntos([[150, 200], [175, 205], [225, 205], [250, 200]], "#e9d8a8", 7) + `<circle cx="200" cy="195" r="16" fill="#8a3a8c"/>`,
  torta: () => sombra(200, 320, 130, 14) + `<path d="M70 200 L330 160 L330 290 L70 320Z" fill="#f7d8e4"/><path d="M70 200 L330 160 L330 190 L70 232Z" fill="#6b3a1f"/>` +
    `<path d="M70 255 L330 220 L330 238 L70 274Z" fill="#6b3a1f"/><path d="M60 195 Q200 130 340 155 L330 165 L70 205Z" fill="#fff"/>` + puntos([[120, 175], [200, 160], [280, 152]], "#d6084c", 13),
  "torta-entera": () => sombra(200, 330, 140, 14) + `<rect x="70" y="160" width="260" height="160" rx="16" fill="#f7d8e4"/><ellipse cx="200" cy="160" rx="130" ry="34" fill="#fff"/>` +
    `<rect x="70" y="230" width="260" height="20" fill="#d6084c" opacity=".7"/>` + puntos([[140, 150], [200, 140], [260, 150], [170, 165], [230, 165]], "#d6084c", 11),
  pan: () => sombra(200, 320, 140, 14) + [[140, 230], [260, 230], [200, 180]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="80" ry="58" fill="#d99a4e"/><ellipse cx="${x}" cy="${y - 8}" rx="62" ry="40" fill="#e9b66c"/>` +
    `<path d="M${x - 40} ${y - 10} q40 -24 80 0" stroke="#c98235" stroke-width="5" fill="none"/>`).join(""),
  wawa: () => sombra(200, 330, 90, 12) + `<circle cx="200" cy="110" r="52" fill="#e0a55c"/><path d="M130 160 Q200 140 270 160 L290 320 Q200 340 110 320Z" fill="#d99a4e"/>` +
    `<circle cx="182" cy="105" r="7" fill="#6b3a1f"/><circle cx="218" cy="105" r="7" fill="#6b3a1f"/><path d="M185 128 q15 10 30 0" stroke="#6b3a1f" stroke-width="4" fill="none"/>` +
    `<rect x="140" y="200" width="120" height="16" rx="8" fill="#d6084c"/><rect x="150" y="240" width="100" height="16" rx="8" fill="#26704f"/><rect x="160" y="280" width="80" height="16" rx="8" fill="#f28c1b"/>`,
  empanada: () => plato() + `<path d="M90 230 Q200 100 310 230 Z" fill="#e0a04a"/>` + [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<circle cx="${100 + i * 30}" cy="${230 - Math.sin(i / 7 * Math.PI) * 18}" r="9" fill="#c98235"/>`).join(""),
  cafe: () => sombra(200, 320, 130, 14) + `<ellipse cx="200" cy="300" rx="130" ry="30" fill="#fff"/><path d="M110 150 L290 150 L270 290 Q200 310 130 290Z" fill="#fff"/>` +
    `<ellipse cx="200" cy="150" rx="90" ry="22" fill="#6b3a1f"/><ellipse cx="190" cy="148" rx="40" ry="8" fill="#a8774f"/>` +
    `<path d="M288 175 q50 0 40 50 q-8 30 -50 30" stroke="#fff" stroke-width="16" fill="none"/>` +
    `<path d="M170 120 q-15 -30 5 -60 M210 120 q-15 -30 5 -60" stroke="#d6cfc8" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  jugo: () => sombra(200, 335, 80, 10) + `<path d="M130 100 L270 100 L250 330 L150 330Z" fill="#fde9c9"/><path d="M137 150 L263 150 L250 325 L150 325Z" fill="#f28c1b"/>` +
    `<rect x="215" y="40" width="12" height="150" rx="6" fill="#d6084c" transform="rotate(12 215 40)"/><circle cx="265" cy="110" r="34" fill="#f5b041"/><circle cx="265" cy="110" r="24" fill="#fbd38d"/>`,
  gaseosa: () => botella("#c0392b", "#fff", { ancho: 62, alto: 260 }) + `<path d="M150 260 q50 -20 100 0" stroke="#c0392b" stroke-width="10" fill="none"/>`,
  agua: () => botella("#a9d6f5", "#2e86c1", { ancho: 58, alto: 260, tapa: "#2e86c1" }),
  cerveza: () => botella("#8a4b12", "#f6e7b8", { ancho: 52, alto: 270, cuello: 22, tapa: "#c9a227" }) + `<circle cx="200" cy="245" r="20" fill="#d6084c"/>`,
  vino: () => botella("#4a1028", "#f3ece1", { ancho: 54, alto: 280, cuello: 22, tapa: "#a8063c" }) + `<rect x="170" y="232" width="60" height="6" fill="#a8063c"/>`,
  pisco: () => botella("#e8f1f5", "#26704f", { ancho: 56, alto: 270, cuello: 24, tapa: "#1d1b2f" }) + `<rect x="160" y="238" width="80" height="6" fill="#f2c46d"/>`,
  ron: () => botella("#6b3a1f", "#f2c46d", { ancho: 64, alto: 250, tapa: "#1d1b2f" }),
  frutas: () => sombra(200, 330, 150, 14) + `<circle cx="140" cy="240" r="70" fill="#d6084c"/><path d="M140 170 q10 -30 30 -35" stroke="#6b3a1f" stroke-width="7" fill="none"/><ellipse cx="170" cy="150" rx="20" ry="10" fill="#5fae4a"/>` +
    `<circle cx="270" cy="250" r="62" fill="#f28c1b"/>` + puntos([[255, 235], [280, 260], [265, 270]], "#f7a94a", 4) +
    `<path d="M120 110 Q200 60 300 140 Q290 160 270 150 Q200 100 140 135Z" fill="#f5d33c"/>`,
  verduras: () => sombra(200, 330, 150, 14) + `<path d="M110 300 L190 130 Q205 120 215 135 L150 315Z" fill="#f28c1b"/>` +
    `<path d="M200 128 q-10 -50 -30 -60 M205 128 q5 -55 25 -62 M210 132 q25 -35 50 -38" stroke="#4c9a3f" stroke-width="9" fill="none" stroke-linecap="round"/>` +
    `<circle cx="270" cy="250" r="60" fill="#e8473a"/><path d="M250 192 l20 12 l20 -12 l-8 18 z" fill="#4c9a3f"/>` + `<ellipse cx="140" cy="230" rx="46" ry="60" fill="#7cc35b" opacity=".85"/>`,
  papa: () => sombra(200, 330, 150, 14) + [[130, 260, "#c98d5b"], [230, 270, "#8a5a8c"], [280, 210, "#e3b97f"], [170, 200, "#d6a067"]].map(([x, y, c]) =>
    `<ellipse cx="${x}" cy="${y}" rx="62" ry="44" fill="${c}"/>` + puntos([[x - 20, y - 8], [x + 18, y + 6], [x, y - 18]], "#000", 3).replace(/fill="#000"/g, 'fill="#000" opacity=".25"')).join(""),
  arroz: () => bolsa("#f6f1e6", "#26704f", puntos([[160, 290], [200, 300], [240, 288], [180, 305], [222, 310]], "#fff", 6)),
  azucar: () => bolsa("#fff", "#2e86c1"),
  fideos: () => bolsa("#f5d33c", "#d6084c", [0, 1, 2].map(i => `<path d="M${130 + i * 40} 300 q10 -20 20 0 t20 0" stroke="#e7b75a" stroke-width="6" fill="none"/>`).join("")),
  aceite: () => botella("#f5c542", "#26704f", { ancho: 60, alto: 260, tapa: "#d6084c" }),
  huevos: () => sombra(200, 320, 150, 14) + `<path d="M60 230 L340 230 L320 310 L80 310Z" fill="#cfc7b8"/>` +
    [0, 1, 2, 3, 4].map(i => `<ellipse cx="${90 + i * 55}" cy="210" rx="25" ry="33" fill="${i % 2 ? "#fff6e6" : "#f0d6b4"}"/>`).join(""),
  leche: () => caja("#fff", "#2e86c1", { x: 130, y: 90, w: 140, h: 240 }) + `<path d="M130 90 L200 50 L270 90Z" fill="#e3e0db"/>`,
  yogur: () => botella("#fce4ec", "#d6084c", { ancho: 56, alto: 230, tapa: "#d6084c" }),
  queso: () => sombra(200, 320, 140, 14) + `<path d="M70 300 L330 300 L330 200 L70 250Z" fill="#f5c542"/><path d="M70 250 L330 200 L250 150 Z" fill="#fbe08a"/>` +
    puntos([[120, 280], [180, 265], [260, 270], [300, 240], [220, 230]], "#e6ab2a", 12),
  galletas: () => sombra(200, 320, 140, 14) + [[150, 230], [250, 230], [200, 170]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="62" fill="#c98d43"/>` + puntos([[x - 20, y - 15], [x + 18, y + 8], [x - 5, y + 25], [x + 22, y - 22]], "#5a2f14", 7)).join(""),
  chocolate: () => sombra(200, 320, 140, 14) + `<rect x="80" y="130" width="240" height="180" rx="12" fill="#5a2f14"/>` +
    [0, 1, 2].map(i => [0, 1, 2, 3].map(j => `<rect x="${92 + j * 57}" y="${142 + i * 56}" width="48" height="46" rx="6" fill="#6f3b1b"/>`).join("")).join("") + `<path d="M80 250 L320 210 L320 310 L80 310Z" fill="#d6084c"/>`,
  snack: () => bolsa("#f28c1b", "#d6084c", puntos([[170, 220], [210, 240], [240, 215]], "#f5d33c", 16)),
  helado: () => sombra(200, 335, 60, 10) + `<path d="M150 190 L250 190 L200 335Z" fill="#e0a04a"/><path d="M160 200 L240 200 M170 230 L230 230 M180 260 L220 260" stroke="#c98235" stroke-width="5"/>` +
    `<circle cx="170" cy="170" r="45" fill="#fce4ec"/><circle cx="230" cy="170" r="45" fill="#8a5a2b"/><circle cx="200" cy="120" r="45" fill="#c5e1a5"/>`,
  detergente: () => botella("#2e86c1", "#fff", { ancho: 72, alto: 240, tapa: "#f28c1b" }),
  papel: () => sombra(200, 330, 140, 14) + [[140, 220], [260, 220], [200, 140]].map(([x, y]) => `<rect x="${x - 55}" y="${y - 60}" width="110" height="130" rx="20" fill="#fff" stroke="#e3e0db" stroke-width="4"/><ellipse cx="${x}" cy="${y - 60}" rx="55" ry="14" fill="#f3efe9"/><circle cx="${x}" cy="${y - 60}" r="12" fill="#d8d2c8"/>`).join(""),
  pastilla: () => sombra(200, 320, 140, 14) + `<rect x="70" y="120" width="260" height="180" rx="18" fill="#e8eef8" stroke="#c7d3e6" stroke-width="4"/>` +
    [0, 1].map(i => [0, 1, 2, 3].map(j => `<ellipse cx="${115 + j * 57}" cy="${175 + i * 70}" rx="22" ry="22" fill="#fff" stroke="#c7d3e6" stroke-width="3"/><ellipse cx="${115 + j * 57}" cy="${175 + i * 70}" rx="13" ry="13" fill="${(i + j) % 2 ? "#2e86c1" : "#d6084c"}"/>`).join("")).join(""),
  jarabe: () => botella("#8a3a1c", "#fff", { ancho: 60, alto: 220, tapa: "#fff" }) + `<path d="M280 300 L340 250" stroke="#bfc5cc" stroke-width="10" stroke-linecap="round"/><ellipse cx="275" cy="305" rx="22" ry="14" fill="#bfc5cc"/>`,
  vitamina: () => sombra(200, 330, 100, 12) + `<rect x="120" y="110" width="160" height="220" rx="20" fill="#f28c1b"/><rect x="128" y="80" width="144" height="45" rx="10" fill="#fff"/>` +
    `<rect x="120" y="190" width="160" height="80" fill="#fff"/><circle cx="200" cy="230" r="24" fill="#26704f"/>`,
  "alcohol-gel": () => botella("#dff1fb", "#26704f", { ancho: 60, alto: 230, tapa: "#fff" }) + `<rect x="190" y="60" width="20" height="40" fill="#fff"/><rect x="190" y="60" width="60" height="14" rx="6" fill="#fff"/>`,
  curitas: () => sombra(200, 320, 140, 14) + [0, 1].map(i => `<rect x="80" y="${150 + i * 80}" width="240" height="64" rx="32" fill="#e8b98c" transform="rotate(${i ? 12 : -10} 200 ${180 + i * 80})"/><rect x="165" y="${158 + i * 80}" width="70" height="48" rx="8" fill="#f6dcc0" transform="rotate(${i ? 12 : -10} 200 ${180 + i * 80})"/>`).join(""),
  croquetas: () => bolsa("#26704f", "#f28c1b", `<path d="M160 230 q-12 -14 2 -24 q12 -8 20 6 l36 0 q8 -14 20 -6 q14 10 2 24 q12 14 -2 24 q-12 8 -20 -6 l-36 0 q-8 14 -20 6 q-14 -10 -2 -24z" fill="#fff"/>`),
  "comida-gato": () => bolsa("#8a3a8c", "#f5d33c", `<path d="M175 250 l10 -30 l15 20 l15 -20 l10 30 q-25 25 -50 0z" fill="#1d1b2f"/>`),
  hueso: () => sombra(200, 300, 130, 12) + `<path d="M110 200 q-30 -40 0 -60 q25 -12 35 20 l110 0 q10 -32 35 -20 q30 20 0 60 q30 40 0 60 q-25 12 -35 -20 l-110 0 q-10 32 -35 20 q-30 -20 0 -60z" fill="#f6efe2" stroke="#e3dccd" stroke-width="5"/>`,
  arena: () => bolsa("#bfc5cc", "#2e86c1"),
  correa: () => sombra(200, 320, 130, 12) + `<path d="M100 120 Q300 100 300 220 Q300 320 160 300" stroke="#d6084c" stroke-width="22" fill="none" stroke-linecap="round"/><rect x="130" y="280" width="50" height="40" rx="8" fill="#bfc5cc"/>`,
  sandwich: () => plato() + `<path d="M100 220 L300 220 L280 170 Q200 140 120 170Z" fill="#e9b66c"/><rect x="95" y="215" width="210" height="18" rx="8" fill="#5fae4a"/><rect x="100" y="230" width="200" height="22" rx="8" fill="#c2502d"/><path d="M100 250 L300 250 L290 280 L110 280Z" fill="#e9b66c"/>`,
  tamal: () => plato() + `<path d="M110 220 L200 140 L290 220 L200 280Z" fill="#7aa35a"/><path d="M150 220 L200 175 L250 220 L200 255Z" fill="#f2c46d"/>`,
  mazamorra: () => tazon(200, 190, 130, "#8a3a8c") + puntos([[160, 185], [210, 192], [245, 182]], "#f2c46d", 8) + `<path d="M150 178 q30 -10 60 4" stroke="#c48ac6" stroke-width="5" fill="none"/>`,
  combo: () => P.pollo() + `<rect x="300" y="80" width="70" height="120" rx="10" fill="#c0392b"/><rect x="300" y="120" width="70" height="40" fill="#fff"/>`,
};

const svg = (contenido, fondo, w = 400, h = 400) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${fondo}"/>${contenido}</svg>`;

const fondos = ["#fdeee3", "#fce4ec", "#e3f2ea", "#feebd3", "#e8eef8", "#f3e8f8", "#fff6d6", "#f7f5f2"];

function portada(m) {
  const [a, b, c] = m.ilustraciones;
  const fondo = m.fondo ?? fondos[0];
  const motivo = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `<g transform="translate(${60 + (i % 3) * 300} ${50 + Math.floor(i / 3) * 160}) scale(.5)" opacity=".08">${flor()}</g>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="${fondo}"/>${motivo}
    <g transform="translate(250 40) scale(.95)">${P[a]()}</g>
    ${b ? `<g transform="translate(20 170) scale(.62)">${P[b]()}</g>` : ""}
    ${c ? `<g transform="translate(560 160) scale(.62)">${P[c]()}</g>` : ""}</svg>`;
}
function flor(color = "#d6084c") {
  return [0, 60, 120, 180, 240, 300].map(a => `<ellipse cx="60" cy="30" rx="16" ry="28" fill="${color}" transform="rotate(${a} 60 60)"/>`).join("") + `<circle cx="60" cy="60" r="14" fill="#f28c1b"/>`;
}
function logo(m) {
  const iniciales = m.name.replace(/\b(de|del|la|el|los|las|y|&)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="${m.colorLogo}"/>
    <g transform="translate(150 12) scale(.62)" opacity=".22">${flor("#fff")}</g>
    <text x="120" y="152" text-anchor="middle" font-family="Barlow Condensed" font-weight="700" font-size="104" fill="#fff">${iniciales}</text></svg>`;
}

async function principal() {
  const { abrirNavegador } = await import("../tests/e2e/navegador.mjs");
  const semilla = JSON.parse(readFileSync(resolve("db/seed/huamanga-demo.json"), "utf8"));
  const usados = new Set();
  for (const m of semilla) for (const p of m.products) if (p.image) usados.add(p.image.replace(/^\/imagenes\/demo\/productos\//, "").replace(/\.jpg$/, ""));
  for (const k of usados) if (!P[k]) throw new Error("Falta la ilustración " + k);
  for (const d of ["productos", "portadas", "logos"]) mkdirSync(resolve(salida, d), { recursive: true });
  const navegador = await abrirNavegador();
  const pagina = await navegador.newPage({ deviceScaleFactor: 1 });
  const fuente = pathToFileURL(resolve("public/fuentes/barlow-condensed-700.woff2")).href;
  async function render(contenido, archivo, w, h) {
    await pagina.setViewportSize({ width: w, height: h });
    await pagina.setContent(`<style>@font-face{font-family:"Barlow Condensed";font-weight:700;src:url("${fuente}")}html,body{margin:0}</style>${contenido}`);
    await pagina.evaluate(() => document.fonts.ready);
    await pagina.screenshot({ path: archivo, type: "jpeg", quality: 84, clip: { x: 0, y: 0, width: w, height: h } });
  }
  let i = 0;
  for (const k of [...usados].sort()) await render(svg(P[k](), fondos[i++ % fondos.length]), resolve(salida, "productos", k + ".jpg"), 400, 400);
  for (const m of semilla) {
    await render(portada(m.arte), resolve(salida, "portadas", m.slug + ".jpg"), 800, 450);
    await render(logo({ name: m.name, colorLogo: m.arte.colorLogo }), resolve(salida, "logos", m.slug + ".jpg"), 240, 240);
  }
  await navegador.close();
  console.log(`ilustraciones: ${usados.size} productos, ${semilla.length} portadas y ${semilla.length} logos`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) principal().catch(e => { console.error(e); process.exit(1); });
export { P };
