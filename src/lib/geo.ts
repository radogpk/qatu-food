// Cálculos geográficos sin dependencias, compartidos por el servidor y el navegador (016).
export type Punto = { lat: number; lng: number };
export type Vertice = [number, number];

/** Factor de recorrido: la distancia en línea recta se multiplica para estimar el trayecto por calles. */
export const FACTOR_RECORRIDO = 1.3;

/** Distancia por calles estimada en metros (haversine × factor de recorrido). */
export function recorridoM(a: Punto, b: Punto) {
  const rad = (g: number) => g * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)) * FACTOR_RECORRIDO);
}

/** Punto dentro del polígono (trazado de rayos). Los vértices son [lat, lng]. */
export function dentro(poligono: Vertice[], p: Punto) {
  let adentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [yi, xi] = poligono[i], [yj, xj] = poligono[j];
    if ((yi > p.lat) !== (yj > p.lat) && p.lng < (xj - xi) * (p.lat - yi) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}
