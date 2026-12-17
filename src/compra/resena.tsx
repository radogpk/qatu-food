"use client";

import { useState, type FormEvent } from "react";
import { pedir } from "./carrito";

export type ResenaPedido = { comida: number; reparto: number | null; comentario: string | null };

function Estrellas({ nombre, valor, alCambiar }: { nombre: string; valor: number; alCambiar: (n: number) => void }) {
  return <fieldset className="ayp-estrellas"><legend>{nombre}</legend>
    {[1, 2, 3, 4, 5].map(n => <label key={n}><input type="radio" name={nombre} value={n} checked={valor === n} onChange={() => alCambiar(n)}/>
      <span aria-hidden="true">{n <= valor ? "★" : "☆"}</span><span className="ayp-solo-lector">{n} {n === 1 ? "estrella" : "estrellas"}</span></label>)}
  </fieldset>;
}

/** 018 · Calificar el pedido cerrado desde su seguimiento: comida, reparto (si hubo) y comentario opcional. */
export function CalificarPedido({ token, conReparto, existente }: { token: string; conReparto: boolean; existente?: ResenaPedido }) {
  const [comida, setComida] = useState(0);
  const [reparto, setReparto] = useState(0);
  const [comentario, setComentario] = useState("");
  const [guardada, setGuardada] = useState<ResenaPedido | null>(existente ?? null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  if (guardada) return <section aria-label="Tu reseña" className="ayp-resena">
    <p role="status">Gracias por tu reseña · comida {"★".repeat(guardada.comida)}{guardada.reparto ? ` · reparto ${"★".repeat(guardada.reparto)}` : ""}</p>
    {guardada.comentario && <p>«{guardada.comentario}»</p>}
  </section>;
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!comida) { setError("Elige de 1 a 5 estrellas para la comida."); return; }
    setEnviando(true); setError("");
    try {
      const r = await pedir<{ resena: ResenaPedido }>(`/api/v1/seguimiento/${encodeURIComponent(token)}/resena`,
        { comida, ...(conReparto && reparto ? { reparto } : {}), ...(comentario.trim() ? { comentario } : {}) });
      setGuardada(r.resena);
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar la reseña."); }
    setEnviando(false);
  }
  return <form className="ayp-resena" aria-label="Califica tu pedido" onSubmit={enviar}>
    <h3>¿Qué te pareció tu pedido?</h3>
    <Estrellas nombre="Comida" valor={comida} alCambiar={setComida}/>
    {conReparto && <Estrellas nombre="Reparto" valor={reparto} alCambiar={setReparto}/>}
    <label>Comentario (opcional, público, sin celulares ni correos)
      <textarea maxLength={280} rows={3} value={comentario} onChange={e => setComentario(e.target.value)}/></label>
    {error && <p role="alert" className="ayp-aviso">{error}</p>}
    <button className="ayp-boton principal" disabled={enviando}>Enviar reseña</button>
  </form>;
}
