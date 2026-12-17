"use client";

import { useEffect, useState, type FormEvent } from "react";

type MensajeChat = {
  id: string;
  emisor: "comprador" | "local" | "repartidor";
  mensaje: string;
  creadoEn: string;
};

type RespuestaChat = {
  abierto: boolean;
  canal: "comprador_local" | "comprador_repartidor";
  mensajes: MensajeChat[];
  rapidos: string[];
};

const ETIQUETA_EMISOR: Record<string, string> = {
  comprador: "Comprador",
  local: "Local",
  repartidor: "Repartidor",
};

/** 032 · Chat operativo acotado por pedido o envío, sin teléfonos ni enlaces. */
export function ChatPedido({
  endpoint,
  canal,
  titulo,
  emisorActual,
}: {
  endpoint: string;
  canal: "comprador_local" | "comprador_repartidor";
  titulo: string;
  emisorActual: "comprador" | "local" | "repartidor";
}) {
  const [abiertoPanel, setAbiertoPanel] = useState(false);
  const [datos, setDatos] = useState<RespuestaChat | null>(null);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function cargar() {
    try {
      const sep = endpoint.includes("?") ? "&" : "?";
      const r = await fetch(`${endpoint}${sep}canal=${encodeURIComponent(canal)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setError(d?.error ?? "No se pudo cargar el chat.");
        return;
      }
      setDatos(d as RespuestaChat);
      setError("");
    } catch {
      setError("No se pudo conectar con el chat.");
    }
  }

  useEffect(() => {
    if (!abiertoPanel) return;
    void cargar();
    const reloj = setInterval(() => void cargar(), 6000);
    return () => clearInterval(reloj);
  }, [abiertoPanel, endpoint, canal]);

  async function enviarMensaje(contenido: string) {
    const limpio = contenido.trim();
    if (!limpio) return;
    setEnviando(true);
    setError("");
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ canal, mensaje: limpio }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setError(d?.error ?? "No se pudo enviar el mensaje.");
      } else {
        setTexto("");
        await cargar();
      }
    } catch {
      setError("No se pudo enviar el mensaje.");
    }
    setEnviando(false);
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault();
    void enviarMensaje(texto);
  }

  return (
    <section className="ayp-caja" aria-label={titulo} data-testid={`chat-${canal}`}>
      <div className="ayp-seccion-fila">
        <strong>{titulo}</strong>
        <button
          type="button"
          className="ayp-boton secundaria"
          data-testid={`toggle-chat-${canal}`}
          onClick={() => setAbiertoPanel(v => !v)}
        >
          {abiertoPanel ? "Ocultar chat" : "Abrir chat"}
        </button>
      </div>
      {abiertoPanel && (
        <div style={{ marginTop: "0.75rem" }}>
          {error && <p role="alert" className="ayp-aviso">{error}</p>}
          {!datos && !error && <p className="ayp-pago">Cargando mensajes…</p>}
          {datos && (
            <>
              {datos.mensajes.length === 0 ? (
                <p className="ayp-pago">Aún no hay mensajes en este chat.</p>
              ) : (
                <ul className="ayp-resumen-productos" data-testid={`lista-chat-${canal}`}>
                  {datos.mensajes.map(m => (
                    <li key={m.id} style={{ display: "block" }}>
                      <small style={{ opacity: 0.75 }}>
                        {m.emisor === emisorActual ? "Tú" : ETIQUETA_EMISOR[m.emisor] ?? m.emisor}
                      </small>
                      <p style={{ margin: "0.15rem 0 0" }}>{m.mensaje}</p>
                    </li>
                  ))}
                </ul>
              )}
              {datos.abierto ? (
                <>
                  {datos.rapidos.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", margin: "0.6rem 0" }}>
                      {datos.rapidos.map(q => (
                        <button
                          key={q}
                          type="button"
                          className="ayp-boton secundaria"
                          style={{ fontSize: "0.85rem", padding: "0.35rem 0.65rem" }}
                          disabled={enviando}
                          onClick={() => void enviarMensaje(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                  <form onSubmit={alEnviar} style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                    <label className="ayp-solo-lector" htmlFor={`input-chat-${canal}`}>
                      Escribe un mensaje
                    </label>
                    <input
                      id={`input-chat-${canal}`}
                      data-testid={`input-chat-${canal}`}
                      type="text"
                      maxLength={400}
                      placeholder="Escribe un mensaje (sin teléfonos ni enlaces)…"
                      value={texto}
                      onChange={e => setTexto(e.target.value)}
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    <button
                      type="submit"
                      className="ayp-boton principal"
                      data-testid={`enviar-chat-${canal}`}
                      disabled={enviando || !texto.trim()}
                    >
                      Enviar
                    </button>
                  </form>
                </>
              ) : (
                <p className="ayp-pago" data-testid={`chat-cerrado-${canal}`}>
                  Este chat se cerró al finalizar la atención.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
