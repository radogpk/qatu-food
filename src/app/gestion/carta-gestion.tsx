"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { nuevoIntento } from "../../compra/carrito";
import { soles, type Personal, type ProductoGestion } from "../../gestion/modelo";
import { validarGruposOpciones, type GrupoOpciones } from "../../lib/variantes";
import { api, Fallo } from "./peticiones";
import s from "./panel.module.css";

type Foto = { ruta: string; nombre: string };
type Ficha = Pick<ProductoGestion, "nombre" | "precioCentimos" | "disponible" | "imagen" | "gruposOpciones">;
type Alta = Ficha & { intento: string };
type Editor = ProductoGestion | "nuevo" | null;
type OpcionEdicion = { clave: string; id?: string; nombre: string; delta: string; disponible: boolean };
type GrupoEdicion = { clave: string; id?: string; nombre: string; min: string; max: string; opciones: OpcionEdicion[] };

function parsearCentimos(texto: string): number {
  const limpio = texto.trim().replace(",", ".");
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!match) throw new Error("Usa un monto en soles válido (por ejemplo 4 o 4.00).");
  const signo = match[1] ? -1 : 1;
  const valor = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return signo * valor;
}

function convertirEdicionInicial(grupos: GrupoOpciones[] | undefined, siguienteClave: () => string): GrupoEdicion[] {
  return (grupos ?? []).map(g => ({
    clave: siguienteClave(),
    id: g.id,
    nombre: g.nombre,
    min: String(g.min),
    max: String(g.max),
    opciones: g.opciones.map(o => ({
      clave: siguienteClave(),
      id: o.id,
      nombre: o.nombre,
      delta: (o.deltaCentimos / 100).toFixed(2),
      disponible: o.disponible,
    })),
  }));
}

function Formulario({ producto, alta, fotos, bloqueado, guardar, subir, cancelar }: {
  producto: ProductoGestion | null; alta: Alta | null; fotos: Foto[]; bloqueado: boolean;
  guardar: (ficha: Ficha) => void; subir: (archivo: File, nombre: string) => Promise<Foto | null>; cancelar: () => void;
}) {
  const inicial = alta ?? producto;
  const seq = useRef(0);
  const siguienteClave = useCallback(() => {
    seq.current += 1;
    return `var-${seq.current}`;
  }, []);
  const [imagen, setImagen] = useState(inicial?.imagen ?? "");
  const [grupos, setGrupos] = useState<GrupoEdicion[]>(() => convertirEdicionInicial(inicial?.gruposOpciones, siguienteClave));
  const nombre = useRef<HTMLInputElement>(null);
  const [errorFoto, setErrorFoto] = useState("");
  const [errorVariantes, setErrorVariantes] = useState("");
  useEffect(() => { if (!alta) nombre.current?.focus(); }, [alta]);
  function agregarGrupo() {
    setErrorVariantes("");
    setGrupos(prev => [
      ...prev,
      {
        clave: siguienteClave(),
        nombre: "",
        min: "1",
        max: "1",
        opciones: [{ clave: siguienteClave(), nombre: "", delta: "0.00", disponible: true }],
      },
    ]);
  }
  function quitarGrupo(claveGrupo: string) {
    setErrorVariantes("");
    setGrupos(prev => prev.filter(g => g.clave !== claveGrupo));
  }
  function actualizarGrupo(claveGrupo: string, cambio: Partial<Omit<GrupoEdicion, "clave" | "opciones">>) {
    setErrorVariantes("");
    setGrupos(prev => prev.map(g => g.clave === claveGrupo ? { ...g, ...cambio } : g));
  }
  function agregarOpcion(claveGrupo: string) {
    setErrorVariantes("");
    setGrupos(prev => prev.map(g => g.clave === claveGrupo
      ? { ...g, opciones: [...g.opciones, { clave: siguienteClave(), nombre: "", delta: "0.00", disponible: true }] }
      : g));
  }
  function quitarOpcion(claveGrupo: string, claveOpcion: string) {
    setErrorVariantes("");
    setGrupos(prev => prev.map(g => g.clave === claveGrupo
      ? { ...g, opciones: g.opciones.filter(o => o.clave !== claveOpcion) }
      : g));
  }
  function actualizarOpcion(claveGrupo: string, claveOpcion: string, cambio: Partial<Omit<OpcionEdicion, "clave">>) {
    setErrorVariantes("");
    setGrupos(prev => prev.map(g => g.clave === claveGrupo
      ? { ...g, opciones: g.opciones.map(o => o.clave === claveOpcion ? { ...o, ...cambio } : o) }
      : g));
  }
  function publicar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (alta) { guardar(alta); return; }
    setErrorVariantes("");
    const campos = new FormData(e.currentTarget);
    const disponible = campos.has("disponible");
    try {
      const precioCentimos = parsearCentimos(String(campos.get("precio")));
      const entradaGrupos = grupos.map(g => ({
        ...(g.id ? { id: g.id } : {}),
        nombre: g.nombre,
        min: Number(g.min),
        max: Number(g.max),
        opciones: g.opciones.map(o => ({
          ...(o.id ? { id: o.id } : {}),
          nombre: o.nombre,
          deltaCentimos: parsearCentimos(o.delta),
          disponible: o.disponible,
        })),
      }));
      const gruposOpciones = validarGruposOpciones(entradaGrupos, disponible);
      guardar({
        nombre: String(campos.get("nombre")).trim(),
        precioCentimos,
        disponible,
        imagen: imagen || null,
        gruposOpciones,
      });
    } catch (err) {
      setErrorVariantes(err instanceof Error ? err.message : "Revisa los grupos de opciones.");
    }
  }
  async function elegirArchivo(input: HTMLInputElement) {
    const archivo = input.files?.[0];
    input.value = "";
    if (!archivo) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type) || archivo.size > 5 * 1024 * 1024 || archivo.size === 0) {
      setErrorFoto("Elige un archivo JPG, PNG o WebP de hasta 5 MiB."); return;
    }
    setErrorFoto("");
    const foto = await subir(archivo, (nombre.current?.value.trim() || archivo.name).slice(0, 120));
    if (foto) setImagen(foto.ruta);
  }
  return <form className={s.editorCarta} onSubmit={publicar} aria-label={producto ? "Editar producto" : "Nuevo producto"}>
    <h3>{producto ? "Editar " + producto.nombre : "Nuevo producto"}</h3>
    <fieldset disabled={bloqueado || !!alta} className={s.camposCarta}>
      <label>Nombre en la carta<input name="nombre" ref={nombre} required maxLength={160} defaultValue={inicial?.nombre ?? ""} /></label>
      <label>Precio en soles<input name="precio" required inputMode="decimal" maxLength={12} pattern="[0-9]+([.,][0-9]{1,2})?" defaultValue={inicial ? (inicial.precioCentimos / 100).toFixed(2) : ""} /></label>
      <label>Foto del producto<select value={imagen} onChange={e => setImagen(e.target.value)}>
        <option value="">Sin foto</option>{fotos.map(f => <option key={f.ruta} value={f.ruta}>{f.nombre}</option>)}
      </select></label>
      {imagen && <img className={s.vistaFoto} src={imagen} alt="Vista previa de la foto del producto" />}
      <label>Subir foto propia<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void elegirArchivo(e.currentTarget)} /></label>
      <p className={s.aux}>JPG, PNG o WebP, hasta 5 MiB.</p>
      {errorFoto && <p role="alert" className={s.error}>{errorFoto}</p>}
      <label className={s.check}><input type="checkbox" name="disponible" defaultChecked={inicial?.disponible ?? true} /> Disponible para pedir</label>
      <div className={s.variantesCarta}>
        <div className={s.variantesCabecera}>
          <strong>Variantes y adicionales</strong>
          <button type="button" className={s.secundario} onClick={agregarGrupo}>Agregar grupo</button>
        </div>
        {grupos.map((g, gi) => (
          <fieldset key={g.clave} className={s.grupoOpciones}>
            <legend>Grupo {gi + 1}</legend>
            <label>Nombre del grupo<input value={g.nombre} required maxLength={80} placeholder="Tamaño o Adicionales"
              onChange={e => actualizarGrupo(g.clave, { nombre: e.target.value })} /></label>
            <div className={s.grupoLimites}>
              <label>Mínimo<input type="number" min={0} max={30} required value={g.min}
                onChange={e => actualizarGrupo(g.clave, { min: e.target.value })} /></label>
              <label>Máximo<input type="number" min={1} max={30} required value={g.max}
                onChange={e => actualizarGrupo(g.clave, { max: e.target.value })} /></label>
            </div>
            {g.opciones.map(o => (
              <div key={o.clave} className={s.opcionFila}>
                <label>Opción<input value={o.nombre} required maxLength={80} placeholder="Regular, Grande o Queso"
                  onChange={e => actualizarOpcion(g.clave, o.clave, { nombre: e.target.value })} /></label>
                <label>Recargo (S/)<input inputMode="decimal" maxLength={12} required value={o.delta}
                  onChange={e => actualizarOpcion(g.clave, o.clave, { delta: e.target.value })} /></label>
                <label className={s.check}><input type="checkbox" checked={o.disponible}
                  onChange={e => actualizarOpcion(g.clave, o.clave, { disponible: e.target.checked })} /> Disponible</label>
                <button type="button" className={s.secundario} disabled={g.opciones.length <= 1}
                  onClick={() => quitarOpcion(g.clave, o.clave)}>Quitar opción</button>
              </div>
            ))}
            <div className={s.botones}>
              <button type="button" className={s.secundario} onClick={() => agregarOpcion(g.clave)}>Agregar opción</button>
              <button type="button" className={s.secundario} onClick={() => quitarGrupo(g.clave)}>Quitar grupo</button>
            </div>
          </fieldset>
        ))}
        {errorVariantes && <p role="alert" className={s.error}>{errorVariantes}</p>}
      </div>
    </fieldset>
    {alta && !bloqueado && <p>Vuelve a enviar la misma publicación para confirmar si se guardó.</p>}
    <div className={s.botones}>
      <button disabled={bloqueado} className={s.primario}>{alta ? "Reintentar publicación" : producto ? "Publicar cambios" : "Publicar producto"}</button>
      {!alta && <button type="button" disabled={bloqueado} className={s.secundario} onClick={cancelar}>Volver</button>}
    </div>
  </form>;
}

export function CartaGestion({ personal, alExpirar }: { personal: Personal; alExpirar: (e: unknown) => void }) {
  const [productos, setProductos] = useState<ProductoGestion[] | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [editor, setEditor] = useState<Editor>(null);
  const [archivados, setArchivados] = useState(false);
  const [alta, setAlta] = useState<Alta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const bloqueo = useRef(false);
  const clave = "ayp:alta-carta:" + JSON.stringify([personal.comercio, personal.sede, personal.login]);
  const mostrarError = useCallback((e: unknown) => {
    if (e instanceof Fallo && e.estado === 401) { alExpirar(e); return; }
    setError(e instanceof Error ? e.message : "No se pudo actualizar la carta.");
  }, [alExpirar]);
  const leer = useCallback(() => Promise.all([api<ProductoGestion[]>("productos"), api<Foto[]>("imagenes")]), []);
  useEffect(() => {
    let activa = true;
    leer().then(([lista, opciones]) => {
      if (!activa) return;
      setProductos(lista); setFotos(opciones);
      const pendiente = sessionStorage.getItem(clave);
      if (pendiente) { setAlta(JSON.parse(pendiente)); setEditor("nuevo"); }
    }).catch(e => { if (activa) mostrarError(e); });
    return () => { activa = false; };
  }, [leer, clave, mostrarError]);

  async function operar(accion: () => Promise<void>) {
    if (bloqueo.current) return;
    bloqueo.current = true;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); } catch (e) { mostrarError(e); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  function incorporar(p: ProductoGestion) {
    setProductos(lista => lista?.some(x => x.id === p.id)
      ? lista.map(x => x.id === p.id ? p : x) : [...(lista ?? []), p]);
  }
  async function subir(archivo: File, nombre: string) {
    let foto: Foto | null = null;
    await operar(async () => {
      const datos = new FormData();
      datos.set("archivo", archivo); datos.set("nombre", nombre);
      const nueva = await api<Foto>("fotos", "POST", datos);
      setFotos(previas => [...previas.filter(f => f.ruta !== nueva.ruta), nueva]);
      foto = nueva;
    });
    return foto;
  }
  async function cambiar(p: ProductoGestion, cambio: Partial<Ficha> & { archivado?: boolean }, mensaje: string) {
    await operar(async () => {
      try {
        incorporar(await api<ProductoGestion>("productos/" + encodeURIComponent(p.id), "PATCH", { ...cambio, versionEsperada: p.version }));
        setEditor(null); setAviso(mensaje);
      } catch (e) {
        if (e instanceof Fallo && e.estado === 409) {
          const [vigentes, opciones] = await leer();
          setProductos(vigentes); setFotos(opciones); setEditor(null);
        }
        throw e;
      }
    });
  }
  async function guardar(ficha: Ficha) {
    if (editor !== "nuevo") {
      if (editor) await cambiar(editor, ficha, "Cambio publicado en la web y la vitrina.");
      return;
    }
    await operar(async () => {
      const solicitud = alta ?? { ...ficha, intento: nuevoIntento() };
      sessionStorage.setItem(clave, JSON.stringify(solicitud));
      setAlta(solicitud);
      try {
        incorporar(await api<ProductoGestion>("productos", "POST", solicitud));
      } catch (e) {
        if (e instanceof Fallo && e.estado >= 400 && e.estado < 500) {
          sessionStorage.removeItem(clave); setAlta(null);
        }
        throw e;
      }
      sessionStorage.removeItem(clave); setAlta(null); setEditor(null); setArchivados(false);
      setAviso("Producto publicado en la web y la vitrina.");
    });
  }
  const lista = productos?.filter(p => p.archivado === archivados);
  return <section aria-labelledby="titulo-carta">
    <div className={s.titulo}><h2 id="titulo-carta">Carta de la sede</h2>
      {!editor && <button className={s.primario} disabled={!productos || ocupado} onClick={() => { setEditor("nuevo"); setError(""); setAviso(""); }}>Agregar producto</button>}</div>
    {error && <p role="alert" className={s.error}>{error}</p>}
    {aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    {editor && <Formulario key={editor === "nuevo" ? "nuevo" : editor.id}
      producto={editor === "nuevo" ? null : editor} alta={alta} fotos={fotos} bloqueado={ocupado}
      guardar={guardar} subir={subir} cancelar={() => { setEditor(null); setError(""); }} />}
    <div className={s.filtros} aria-label="Vista de productos">
      {[false, true].map(archivo => <button type="button" key={String(archivo)} aria-pressed={archivo === archivados}
        disabled={ocupado || !!editor} onClick={() => { setArchivados(archivo); setAviso(""); setError(""); }}>{archivo ? "Archivados" : "En carta"}</button>)}
    </div>
    {lista === undefined && !error && <p role="status">Cargando carta…</p>}
    {lista?.length === 0 && <p className={s.vacio}>{archivados ? "No hay productos archivados." : "Aún no hay productos en la carta."}</p>}
    <div className={s.rejilla}>{lista?.map(p => <article className={s.pedido} key={p.id}>
      <div className={s.fichaPlato}>{p.imagen && <img src={p.imagen} alt="" className={s.miniatura} />}
        <div><h3>{p.nombre}</h3><span className={s.aux}>{soles(p.precioCentimos)}{p.gruposOpciones.length ? ` · ${p.gruposOpciones.length} ${p.gruposOpciones.length === 1 ? "grupo de opciones" : "grupos"}` : ""}</span></div></div>
      <p className={s.estado}>{p.archivado ? "Archivado" : p.disponible ? "Disponible" : "Agotado"}</p>
      <div className={s.botones}>
        {!p.archivado && <><button className={s.secundario} disabled={ocupado || !!editor} onClick={() => { setEditor(p); setAviso(""); setError(""); }}>Editar producto</button>
          <button className={s.secundario} disabled={ocupado || !!editor} onClick={() => void cambiar(p, { disponible: !p.disponible }, "Disponibilidad actualizada.")}>{p.disponible ? "Marcar agotado" : "Marcar disponible"}</button></>}
        <button className={s.secundario} disabled={ocupado || !!editor} onClick={() => void cambiar(p, { archivado: !p.archivado }, p.archivado ? "Producto reactivado en la carta." : "Producto archivado.")}>{p.archivado ? "Reactivar producto" : "Archivar producto"}</button>
      </div>
    </article>)}</div>
  </section>;
}
