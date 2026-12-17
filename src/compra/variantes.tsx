"use client";

import { useEffect, useRef, useState } from "react";
import type { Producto } from "../catalogo/catalogo";
import {
  precioVarianteCentimos,
  resolverOpciones,
  type GrupoOpciones,
  type SeleccionGrupo,
} from "../lib/variantes";
import { Icono, soles } from "../webs/identidad";

export type ConfiguracionVariante = {
  lineKey: string;
  name: string;
  unitCents: number;
  options: SeleccionGrupo[];
};

type Props = {
  producto: Producto | null;
  ocupado: boolean;
  cerrar: () => void;
  confirmar: (producto: Producto, configuracion: ConfiguracionVariante) => Promise<void> | void;
};

function reglaGrupo(grupo: GrupoOpciones): string {
  if (grupo.min === grupo.max) {
    return grupo.min === 1 ? "Obligatorio · elige 1" : `Obligatorio · elige ${grupo.min}`;
  }
  if (grupo.min === 0) return `Opcional · hasta ${grupo.max}`;
  return `Elige entre ${grupo.min} y ${grupo.max}`;
}

export function ConfiguradorVariantes({ producto, ocupado, cerrar, confirmar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [seleccion, setSeleccion] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    setSeleccion({});
    setError("");
    if (producto && !dialogo.current?.open) dialogo.current?.showModal();
    if (!producto && dialogo.current?.open) dialogo.current.close();
  }, [producto]);

  function elegirUnica(grupoId: string, opcionId: string) {
    setError("");
    setSeleccion(prev => ({ ...prev, [grupoId]: [opcionId] }));
  }

  function alternarMultiple(grupo: GrupoOpciones, opcionId: string) {
    setError("");
    setSeleccion(prev => {
      const actuales = prev[grupo.id] ?? [];
      if (actuales.includes(opcionId)) {
        return { ...prev, [grupo.id]: actuales.filter(id => id !== opcionId) };
      }
      if (actuales.length >= grupo.max) {
        setError(`El grupo "${grupo.nombre}" admite como máximo ${grupo.max} opción(es).`);
        return prev;
      }
      return { ...prev, [grupo.id]: [...actuales, opcionId] };
    });
  }

  const precioActual = producto
    ? precioVarianteCentimos(producto.priceCents, producto.optionGroups, seleccion)
    : 0;

  function enviar() {
    if (!producto) return;
    setError("");
    const entrada: SeleccionGrupo[] = producto.optionGroups
      .map(g => ({ grupoId: g.id, opcionIds: seleccion[g.id] ?? [] }))
      .filter(g => g.opcionIds.length > 0);
    try {
      const resuelto = resolverOpciones(
        producto.id,
        producto.name,
        producto.priceCents,
        producto.optionGroups,
        entrada,
        (_codigo, mensaje) => new Error(mensaje),
      );
      void confirmar(producto, {
        lineKey: resuelto.lineKey,
        name: resuelto.name,
        unitCents: resuelto.unitCents,
        options: resuelto.options,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revisa las opciones seleccionadas.");
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="ayp-dialogo ayp-variantes"
      onCancel={cerrar}
      aria-labelledby="titulo-variantes"
    >
      {producto && (
        <form
          onSubmit={e => {
            e.preventDefault();
            enviar();
          }}
        >
          <div className="ayp-variantes-cabecera">
            <div>
              <h2 id="titulo-variantes">{producto.name}</h2>
              <p className="ayp-variantes-base">Precio base {soles(producto.priceCents)}</p>
            </div>
            <button
              type="button"
              className="ayp-boton secundaria"
              disabled={ocupado}
              onClick={cerrar}
            >
              Cerrar
            </button>
          </div>
          {producto.optionGroups.map(grupo => {
            const unicaObligatoria = grupo.min === 1 && grupo.max === 1;
            const elegidas = seleccion[grupo.id] ?? [];
            return (
              <fieldset key={grupo.id} className="ayp-grupo-opciones">
                <legend>
                  {grupo.nombre} <span>({reglaGrupo(grupo)})</span>
                </legend>
                {grupo.opciones.map(op => {
                  const marcada = elegidas.includes(op.id);
                  const limiteAlcanzado = !unicaObligatoria && !marcada && elegidas.length >= grupo.max;
                  return (
                    <label key={op.id} className="ayp-opcion-item">
                      <span className="ayp-opcion-control">
                        <input
                          type={unicaObligatoria ? "radio" : "checkbox"}
                          name={`grupo-${grupo.id}`}
                          value={op.id}
                          checked={marcada}
                          disabled={ocupado || !op.disponible || limiteAlcanzado}
                          onChange={() =>
                            unicaObligatoria ? elegirUnica(grupo.id, op.id) : alternarMultiple(grupo, op.id)
                          }
                        />
                        <span>{op.nombre}</span>
                      </span>
                      <span className="ayp-opcion-precio">
                        {!op.disponible
                          ? "Agotado"
                          : op.deltaCentimos > 0
                            ? `+ ${soles(op.deltaCentimos)}`
                            : "Incluido"}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
          {error && (
            <p className="ayp-error" role="alert">
              {error}
            </p>
          )}
          <div className="ayp-variantes-pie">
            <button
              type="submit"
              className="ayp-boton principal"
              data-testid={`confirmar-variantes-${producto.id}`}
              disabled={ocupado}
            >
              <Icono tipo="suma" size={17} /> Agregar · {soles(precioActual)}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
