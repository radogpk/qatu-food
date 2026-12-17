"use client";

import { useEffect, useState } from "react";

type Opinion = { comida: number; comentario: string; fecha: string; respuesta: string | null };
type Publicas = { total: number; promedio: number | null; opiniones: Opinion[] };

const fecha = (dia: string) => new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(dia + "T12:00:00Z"));
const decimal = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function useResenas(slug: string) {
  const [datos, setDatos] = useState<Publicas | null>(null);
  useEffect(() => {
    let activo = true;
    fetch(`/api/v1/comercios/${encodeURIComponent(slug)}/resenas`).then(r => r.ok ? r.json() : null)
      .then(d => { if (activo) setDatos(d); }).catch(() => {});
    return () => { activo = false; };
  }, [slug]);
  return datos;
}

/** 018 · Promedio (solo con 3 reseñas o más) y opiniones recientes del comercio, sin datos del comprador. */
export function Opiniones({ slug }: { slug: string }) {
  const datos = useResenas(slug);
  if (!datos || (!datos.promedio && !datos.opiniones.length)) return null;
  return <section id="opiniones" className="ayp-opiniones" aria-labelledby="titulo-opiniones">
    <h2 id="titulo-opiniones">Opiniones</h2>
    {datos.promedio !== null && <p className="ayp-calificacion" data-testid="calificacion"><b aria-hidden="true">★</b>{decimal(datos.promedio)} de 5 · {datos.total} reseñas</p>}
    <ul>{datos.opiniones.map((o, i) => <li key={i}>
      <p><span aria-label={`${o.comida} de 5 estrellas`}>{"★".repeat(o.comida)}{"☆".repeat(5 - o.comida)}</span> · {fecha(o.fecha)}</p>
      <p>{o.comentario}</p>
      {o.respuesta && <p className="ayp-respuesta-comercio"><b>Respuesta del comercio:</b> {o.respuesta}</p>}
    </li>)}</ul>
  </section>;
}
