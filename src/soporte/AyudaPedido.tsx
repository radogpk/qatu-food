"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { soles } from "../webs/identidad";

export type CasoSoporteResumen = {
  id: string;
  referencia: string;
  motivo: string;
  estado: string;
  aprobadoCentimos: number;
  formaDevolucion: string | null;
  autoResuelto: boolean;
  creadoEn: string;
};

type ItemPedido = {
  lineKey?: string;
  productId: string;
  name: string;
  quantity: number;
  unitCents: number;
};

const MOTIVOS_PEDIDO = [
  { clave: "falta_producto", nombre: "Falta un producto" },
  { clave: "producto_equivocado", nombre: "Producto equivocado" },
  { clave: "danado", nombre: "Llegó dañado o derramado" },
  { clave: "mal_estado", nombre: "Llegó frío o en mal estado" },
  { clave: "no_llego", nombre: "No llegó" },
  { clave: "demora_excesiva", nombre: "Demora excesiva" },
  { clave: "cobro_incorrecto", nombre: "Cobro incorrecto o vuelto mal dado" },
  { clave: "problema_repartidor", nombre: "Problema con el repartidor" },
  { clave: "otro", nombre: "Otro" },
];

const MOTIVOS_ENVIO = [
  { clave: "paquete_danado", nombre: "Paquete dañado" },
  { clave: "no_recogido", nombre: "No recogido" },
  { clave: "no_entregado", nombre: "No entregado" },
  { clave: "demora_excesiva", nombre: "Demora excesiva" },
  { clave: "cobro_incorrecto", nombre: "Cobro incorrecto o vuelto mal dado" },
  { clave: "problema_repartidor", nombre: "Problema con el repartidor" },
  { clave: "otro", nombre: "Otro" },
];

const MOTIVOS_CON_FOTO = new Set(["danado", "mal_estado", "producto_equivocado", "paquete_danado"]);
const MOTIVOS_POR_ITEM = new Set(["falta_producto", "producto_equivocado", "danado", "mal_estado"]);

const ETIQUETA_ESTADO: Record<string, string> = {
  abierto: "Abierto",
  en_revision: "En revisión",
  esperando_comprador: "Esperando respuesta",
  resuelto: "Resuelto",
  rechazado: "No procede",
};

function leerArchivoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

/** 032 · Cancelación gratuita previa y reporte de incidencias con fotos y elección de compensación. */
export function AyudaPedido({
  tipo,
  token,
  puedeCancelar = false,
  puedeReportar = false,
  items = [],
  casos = [],
  alActualizar,
}: {
  tipo: "pedido" | "envio";
  token: string;
  puedeCancelar?: boolean;
  puedeReportar?: boolean;
  items?: ItemPedido[];
  casos?: CasoSoporteResumen[];
  alActualizar: () => void;
}) {
  const motivos = tipo === "pedido" ? MOTIVOS_PEDIDO : MOTIVOS_ENVIO;
  const [cancelando, setCancelando] = useState(false);
  const [abiertoForm, setAbiertoForm] = useState(false);
  const [motivo, setMotivo] = useState(motivos[0].clave);
  const [descripcion, setDescripcion] = useState("");
  const [seleccionados, setSeleccionados] = useState<Record<string, boolean>>({});
  const [formaDevolucion, setFormaDevolucion] = useState<"saldo_qatu" | "devolucion_yape" | "devolucion_plin">("saldo_qatu");
  const [fotos, setFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function cancelarPedido() {
    setCancelando(true);
    setError("");
    setMensaje("");
    try {
      const r = await fetch(`/api/v1/seguimiento/${encodeURIComponent(token)}/cancelar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ motivo: "Cancelado por el comprador antes de aceptación" }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setError(d?.error ?? "No se pudo cancelar el pedido.");
      } else {
        setMensaje("Tu pedido fue cancelado sin costo.");
        alActualizar();
      }
    } catch {
      setError("No se pudo cancelar el pedido.");
    }
    setCancelando(false);
  }

  async function alSubirFotos(e: ChangeEvent<HTMLInputElement>) {
    const lista = Array.from(e.target.files ?? []).slice(0, 3 - fotos.length);
    if (!lista.length) return;
    setError("");
    try {
      const nuevas = await Promise.all(lista.map(leerArchivoBase64));
      setFotos(prev => [...prev, ...nuevas].slice(0, 3));
    } catch {
      setError("No se pudo cargar una de las imágenes.");
    }
  }

  async function enviarReporte(e: FormEvent) {
    e.preventDefault();
    setError("");
    setMensaje("");
    if (MOTIVOS_CON_FOTO.has(motivo) && fotos.length === 0) {
      setError("Adjunta al menos 1 foto como evidencia para este motivo.");
      return;
    }
    const itemsAfectados = MOTIVOS_POR_ITEM.has(motivo)
      ? items
          .filter(it => seleccionados[it.lineKey ?? it.productId])
          .map(it => ({ productId: it.productId, name: it.name, quantity: it.quantity, unitCents: it.unitCents }))
      : [];
    setEnviando(true);
    try {
      const url = tipo === "pedido"
        ? `/api/v1/seguimiento/${encodeURIComponent(token)}/soporte`
        : `/api/v1/envios/seguimiento/${encodeURIComponent(token)}/soporte`;
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          motivo,
          descripcion: descripcion.trim() || undefined,
          itemsAfectados,
          formaDevolucion,
          fotos,
        }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setError(d?.error ?? "No se pudo registrar el reporte.");
      } else {
        setMensaje(
          d.autoResuelto
            ? `Caso ${d.referencia} resuelto automáticamente: se abonaron ${soles(d.montoAprobadoCentimos)} a tu saldo Qatu.`
            : `Caso ${d.referencia} registrado. Nuestro equipo lo está revisando.`
        );
        setAbiertoForm(false);
        setDescripcion("");
        setFotos([]);
        setSeleccionados({});
        alActualizar();
      }
    } catch {
      setError("No se pudo registrar el reporte.");
    }
    setEnviando(false);
  }

  return (
    <section className="ayp-caja" aria-label="Ayuda y soporte">
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
        {tipo === "pedido" && puedeCancelar && (
          <button
            type="button"
            className="ayp-boton secundaria"
            data-testid="cancelar-pedido"
            disabled={cancelando}
            onClick={() => void cancelarPedido()}
          >
            {cancelando ? "Cancelando…" : "Cancelar pedido"}
          </button>
        )}
        {puedeReportar && (
          <button
            type="button"
            className="ayp-boton secundaria"
            data-testid="abrir-soporte"
            onClick={() => setAbiertoForm(v => !v)}
          >
            {abiertoForm ? "Cerrar reporte" : tipo === "pedido" ? "¿Problema con tu pedido?" : "¿Problema con tu envío?"}
          </button>
        )}
      </div>

      {mensaje && (
        <p role="status" className="ayp-pago" data-testid="resultado-soporte" style={{ marginTop: "0.65rem" }}>
          <strong>{mensaje}</strong>
        </p>
      )}
      {error && (
        <p role="alert" className="ayp-aviso" style={{ marginTop: "0.65rem" }}>
          {error}
        </p>
      )}

      {abiertoForm && (
        <form onSubmit={enviarReporte} data-testid="form-soporte" style={{ marginTop: "0.9rem", display: "grid", gap: "0.75rem" }}>
          <label>
            Motivo del problema
            <select data-testid="soporte-motivo" value={motivo} onChange={e => setMotivo(e.target.value)}>
              {motivos.map(m => (
                <option key={m.clave} value={m.clave}>{m.nombre}</option>
              ))}
            </select>
          </label>

          {tipo === "pedido" && MOTIVOS_POR_ITEM.has(motivo) && items.length > 0 && (
            <fieldset>
              <legend>Productos afectados (opcional)</legend>
              {items.map(it => {
                const key = it.lineKey ?? it.productId;
                return (
                  <label key={key} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <input
                      type="checkbox"
                      checked={!!seleccionados[key]}
                      onChange={e => setSeleccionados(prev => ({ ...prev, [key]: e.target.checked }))}
                    />
                    <span>{it.quantity} × {it.name} ({soles(it.unitCents * it.quantity)})</span>
                  </label>
                );
              })}
            </fieldset>
          )}

          <label>
            Cuéntanos qué pasó (opcional)
            <textarea
              data-testid="soporte-descripcion"
              rows={3}
              maxLength={600}
              value={descripcion}
              onChange={e => setDescripcion(e.target.value)}
            />
          </label>

          <label>
            Fotos de evidencia {MOTIVOS_CON_FOTO.has(motivo) ? "(obligatorio, máx. 3)" : "(opcional, máx. 3)"}
            <input
              data-testid="soporte-fotos"
              type="file"
              accept="image/*"
              multiple
              onChange={alSubirFotos}
            />
          </label>
          {fotos.length > 0 && (
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {fotos.map((src, idx) => (
                <div key={idx} style={{ display: "grid", gap: "0.25rem" }}>
                  <img src={src} alt={`Evidencia ${idx + 1}`} style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 6 }} />
                  <button
                    type="button"
                    className="ayp-enlace"
                    onClick={() => setFotos(prev => prev.filter((_, i) => i !== idx))}
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          )}

          <label>
            ¿Cómo prefieres tu compensación si corresponde?
            <select
              data-testid="soporte-devolucion"
              value={formaDevolucion}
              onChange={e => setFormaDevolucion(e.target.value as "saldo_qatu" | "devolucion_yape" | "devolucion_plin")}
            >
              <option value="saldo_qatu">Saldo Qatu inmediato</option>
              <option value="devolucion_yape">Devolución por Yape</option>
              <option value="devolucion_plin">Devolución por Plin</option>
            </select>
          </label>

          <button type="submit" className="ayp-boton principal" data-testid="enviar-soporte" disabled={enviando}>
            {enviando ? "Enviando reporte…" : "Enviar reporte"}
          </button>
        </form>
      )}

      {casos.length > 0 && (
        <div style={{ marginTop: "0.85rem" }} data-testid="casos-soporte">
          <strong>Tus reportes</strong>
          <ul className="ayp-resumen-productos">
            {casos.map(c => (
              <li key={c.id}>
                <span>
                  {c.referencia} · {motivos.find(m => m.clave === c.motivo)?.nombre ?? c.motivo} ·{" "}
                  {ETIQUETA_ESTADO[c.estado] ?? c.estado}
                </span>
                {c.aprobadoCentimos > 0 && <strong>{soles(c.aprobadoCentimos)}</strong>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
