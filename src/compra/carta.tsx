"use client";

import { useEffect, useRef, useState } from "react";
import type { Comercio, Producto } from "../catalogo/catalogo";
import { describirPago, ETIQUETA_MEDIO_PAGO, type MedioPago } from "../lib/pagos";
import { VERTICALES } from "../catalogo/verticales";
import { MARCA } from "../marca";
import { Icono, Marco, soles } from "../webs/identidad";
import { type Canal, type Carrito, type Destino, type Linea, type Revision, ErrorCompra, guardarCarrito, leerCarrito, nuevoIntento, pedir, revisarCarrito, urlComun } from "./carrito";
import { type DireccionGuardada, fechaCorta, OpcionesDeEntrega } from "./entrega";
import { Opiniones } from "./opiniones";
import { OpcionesDePago } from "./pago";
import { type ConfiguracionVariante, ConfiguradorVariantes } from "./variantes";
import "./local.css";

type Props = { comercio: Comercio; productos: Producto[]; canal: Canal; entryToken: string };

function disponibilidadLinea(l: Linea, carta: Producto[]): { disponible: boolean; motivo: string } {
  const p = carta.find(item => item.id === l.productId);
  if (!p || !p.available) return { disponible: false, motivo: "Agotado · retira este producto" };
  const seleccion = new Map((l.options ?? []).map(g => [g.grupoId, g.opcionIds]));
  for (const [grupoId, opIds] of seleccion) {
    const grupo = p.optionGroups.find(g => g.id === grupoId);
    if (!grupo) return { disponible: false, motivo: "Opción retirada · retira esta línea" };
    for (const opId of opIds) {
      const op = grupo.opciones.find(o => o.id === opId);
      if (!op) return { disponible: false, motivo: "Opción retirada · retira esta línea" };
      if (!op.disponible) return { disponible: false, motivo: `${op.nombre} agotado · retira esta línea` };
    }
  }
  for (const grupo of p.optionGroups) {
    const elegidas = seleccion.get(grupo.id)?.length ?? 0;
    if (elegidas < grupo.min || elegidas > grupo.max) {
      return { disponible: false, motivo: "Opciones cambiaron · retira esta línea" };
    }
  }
  return { disponible: true, motivo: "" };
}

function solesACentimos(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!limpio) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) {
    throw new Error("Ingresa un monto en soles válido (por ejemplo 50 o 50.00).");
  }
  const [entero, decimales = ""] = limpio.split(".");
  return Number(entero) * 100 + Number(decimales.padEnd(2, "0"));
}

export function Carta({ comercio, productos, canal, entryToken }: Props) {
  const [mediosHabilitados, setMediosHabilitados] = useState<MedioPago[]>(() =>
    comercio.paymentMethods.length ? comercio.paymentMethods : (["efectivo"] as MedioPago[]),
  );
  const medioInicial: MedioPago = mediosHabilitados.includes("efectivo") ? "efectivo" : mediosHabilitados[0];
  const [carta, setCarta] = useState(productos);
  const [atencion, setAtencion] = useState(comercio.attention);
  const [actual, setActual] = useState<Carrito | null>(null);
  const [revision, setRevision] = useState<Revision | null>(null);
  const [intento, setIntento] = useState("");
  const [nombre, setNombre] = useState("");
  const [contacto, setContacto] = useState("");
  const [pagaCon, setPagaCon] = useState("");
  const [cupon, setCupon] = useState("");
  const [codigoReferido, setCodigoReferido] = useState("");
  const [codigoInvitacion, setCodigoInvitacion] = useState("");
  const [ensayoPublico, setEnsayoPublico] = useState(false);
  const [ingresoApagado, setIngresoApagado] = useState(false);
  const [saldoDisponible, setSaldoDisponible] = useState(0);
  const [usarSaldo, setUsarSaldo] = useState(false);
  const [aceptaLegal, setAceptaLegal] = useState(true);
  const [franjasProg, setFranjasProg] = useState<Array<{ inicioIso: string; etiquetaDia: string; hora: string; disponible: boolean; ocupados: number; capacidad: number }>>([]);
  const [infoTiempos, setInfoTiempos] = useState<{ etaRango: string; altaDemanda: boolean; pausedUntil: string | null } | null>(null);
  const [modoTiempo, setModoTiempo] = useState<"asap" | "programado">("asap");
  const [programadoPara, setProgramadoPara] = useState("");
  const [cambio, setCambio] = useState<{ producto: Producto; configuracion?: ConfiguracionVariante } | null>(null);
  const [configurando, setConfigurando] = useState<Producto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [respuestaIncierta, setRespuestaIncierta] = useState(false);
  const [cargado, setCargado] = useState(false);
  // 026 · Buscador dentro del local y confirmación de mayoría de edad en licorerías.
  const [enLocal, setEnLocal] = useState("");
  const [mayorDeEdad, setMayorDeEdad] = useState<boolean | null>(null);
  const [guardadas, setGuardadas] = useState<DireccionGuardada[]>([]);
  const [recargaFranjas, setRecargaFranjas] = useState(0);
  const bloqueo = useRef(false);
  const confirmaRef = useRef<HTMLFormElement>(null);
  const dialogoCambio = useRef<HTMLDialogElement>(null);
  const esPropio = actual?.branchId === comercio.branchId && actual?.canal === canal;
  const lineas = esPropio && actual ? actual.items : [];
  const destino = (esPropio && actual?.entrega) || null;
  const medioActivo: MedioPago = esPropio && actual?.medioPago && mediosHabilitados.includes(actual.medioPago)
    ? actual.medioPago : medioInicial;
  const cantidad = lineas.reduce((n, p) => n + p.quantity, 0);
  const total = lineas.reduce((n, p) => n + p.quantity * p.unitCents, 0);
  const [familia, version] = comercio.design.split("-v");
  const portada = canal === "directo" && ((familia === "polleria" && version === "1") || (familia === "pizzeria" && version === "2"));
  const estilo = canal === "marketplace" ? "comun" : familia === "pizzeria" ? "pizzas" : familia === "polleria" ? "brasas" : "general";
  const destacado = carta[0];
  const vertical = VERTICALES.find(v => v.slug === comercio.vertical);
  const pideEdad = comercio.vertical === "licoreria";
  useEffect(() => { try { setMayorDeEdad(localStorage.getItem("ayp.mayor") === "1"); } catch { setMayorDeEdad(false); } }, []);
  useEffect(() => {
    fetch(`/api/v1/comercios/${encodeURIComponent(comercio.slug)}/franjas?sede=${encodeURIComponent(comercio.branchId)}`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d) return;
        setInfoTiempos({ etaRango: d.etaRango, altaDemanda: Boolean(d.altaDemanda), pausedUntil: d.pausedUntil ?? null });
        setFranjasProg(Array.isArray(d.franjas) ? d.franjas : []);
      })
      .catch(() => {});
  }, [comercio.slug, comercio.branchId]);
  useEffect(() => {
    if (modoTiempo === "programado" && !programadoPara && franjasProg.length > 0) {
      const primera = franjasProg.find(f => f.disponible);
      if (primera) setProgramadoPara(primera.inicioIso);
    }
  }, [modoTiempo, programadoPara, franjasProg]);
  const sinTilde = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtrada = enLocal.trim().length >= 2 ? carta.filter(p => sinTilde(`${p.name} ${p.description ?? ""}`).includes(sinTilde(enLocal.trim()))) : carta;
  const pasillos = new Map<string, Producto[]>();
  for (const p of filtrada) { const n = p.aisle?.trim() || (estilo === "pizzas" ? "Pizzas" : "La carta"); pasillos.set(n, [...(pasillos.get(n) ?? []), p]); }
  const muchos = carta.length >= 6 && enLocal.trim().length < 2;
  const destacados = muchos ? carta.filter(p => p.featured && p.available).slice(0, 8) : [];
  const masPedidos = muchos ? carta.filter(p => (p.sold ?? 0) > 0 && p.available).sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0)).slice(0, 8) : [];
  const idPasillo = (n: string) => `pasillo-${sinTilde(n).replace(/[^a-z0-9]+/g, "-")}`;
  const horario = atencion.horarioHoy as { abierta?: boolean; apertura?: string; cierre?: string } | undefined;

  useEffect(() => {
    let vigente = true;
    const token = new URLSearchParams(window.location.hash.substring(1)).get("carrito");
    if (!token) {
      const guardado = leerCarrito();
      setActual(guardado);
      if (guardado?.branchId === comercio.branchId && guardado.canal === canal) {
        if (guardado.pagaConCentimos != null) setPagaCon((guardado.pagaConCentimos / 100).toFixed(2));
        if (guardado.pendiente) {
          const p = guardado.pendiente;
          setNombre(p.nombre); setContacto(p.contacto); setIntento(p.intento); setRevision(p.revision);
          setRespuestaIncierta(true);
          setAviso("La respuesta anterior quedó pendiente. Reintenta para recuperar la referencia del pedido.");
        }
      }
      setCargado(true);
      return;
    }
    pedir<Omit<Carrito, "slug" | "canal">>(`/api/v1/carritos/${encodeURIComponent(token)}`).then(datos => {
      if (!vigente) return;
      if (datos.branchId !== comercio.branchId) throw new Error("El carrito pertenece a otra sede. Abre su enlace original.");
      const nuevo: Carrito = { ...datos, cartToken: token, slug: comercio.slug, canal };
      guardarCarrito(nuevo);
      setActual(nuevo);
      if (datos.pagaConCentimos != null) setPagaCon((datos.pagaConCentimos / 100).toFixed(2));
      let omitidos = "";
      try { omitidos = sessionStorage.getItem("ayp.repetir.omitidos") ?? ""; sessionStorage.removeItem("ayp.repetir.omitidos"); } catch { /* sin almacenamiento */ }
      setAviso(omitidos ? `Tu carrito está listo para continuar. No se agregaron, por no estar disponibles: ${omitidos}.` : "Tu carrito está listo para continuar.");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }).catch(e => { if (vigente) setError(e.message); }).finally(() => { if (vigente) setCargado(true); });
    return () => { vigente = false; };
  }, [canal, comercio.branchId, comercio.slug]);

  // 015: con sesión de comprador se proponen su nombre, su celular y sus direcciones; sin sesión se compra como invitado.
  useEffect(() => {
    let vigente = true;
    fetch("/api/v1/cuenta/sesion", { cache: "no-store", credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(datos => {
      if (!vigente || !datos) return;
      if (datos.ingresoApagado) { setIngresoApagado(true); return; }
      if (!datos.comprador) return;
      setNombre(n => n || datos.comprador.nombre || "");
      setContacto(c => c || datos.comprador.telefono);
      setGuardadas(datos.direcciones ?? []);
      if (typeof datos.saldoCentimos === "number") setSaldoDisponible(datos.saldoCentimos);
    }).catch(() => {});
    fetch("/api/v1/piloto", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => {
      if (vigente && d?.ensayoPublico) setEnsayoPublico(true);
    }).catch(() => {});
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (cambio && !dialogoCambio.current?.open) dialogoCambio.current?.showModal();
    if (!cambio && dialogoCambio.current?.open) dialogoCambio.current.close();
  }, [cambio]);

  async function operacion(accion: () => Promise<void>) {
    if (bloqueo.current) return;
    bloqueo.current = true;
    setOcupado(true);
    setError("");
    try { await accion(); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo completar la operación."); }
    finally { bloqueo.current = false; setOcupado(false); }
  }

  function conservar(nuevo: Carrito) {
    guardarCarrito(nuevo);
    setActual(nuevo);
  }

  function editar() {
    setRevision(null); setIntento(""); setError(""); setRespuestaIncierta(false);
  }

  async function agregar(p: Producto, reemplazar = false, configuracion?: ConfiguracionVariante) {
    if (!reemplazar && !configuracion && p.optionGroups.length > 0) {
      setConfigurando(p);
      return;
    }
    if (actual?.items.length && !esPropio && !reemplazar) {
      setConfigurando(null);
      setCambio({ producto: p, configuracion });
      return;
    }
    await operacion(async () => {
      const base = esPropio && actual && !reemplazar ? actual : {
        ...await pedir<{ cartToken: string; branchId: string; origin: Canal }>("/api/v1/carritos", { branchId: comercio.branchId, entryToken }),
        slug: comercio.slug, canal, items: [] as Linea[],
      };
      const lineKey = configuracion?.lineKey ?? p.id;
      const lineName = configuracion?.name ?? p.name;
      const lineUnitCents = configuracion?.unitCents ?? p.priceCents;
      const lineOptions = configuracion?.options;
      const existente = base.items.find(l => (l.lineKey ?? l.productId) === lineKey);
      const items = existente
        ? base.items.map(l => (l.lineKey ?? l.productId) === lineKey ? { ...l, quantity: l.quantity + 1 } : l)
        : [
            ...base.items,
            {
              productId: p.id,
              lineKey,
              name: lineName,
              quantity: 1,
              unitCents: lineUnitCents,
              ...(lineOptions?.length ? { options: lineOptions } : {}),
            },
          ];
      editar(); conservar({ ...base, items }); setCambio(null); setConfigurando(null);
      setAviso(`${lineName} se agregó al carrito.`);
    });
  }

  function cambiarCantidad(lineKey: string, diferencia: number) {
    if (!esPropio || !actual || ocupado || respuestaIncierta) return;
    const items = actual.items
      .map(l => (l.lineKey ?? l.productId) === lineKey ? { ...l, quantity: l.quantity + diferencia } : l)
      .filter(l => l.quantity > 0);
    editar(); conservar({ ...actual, items });
    setAviso("Cantidad actualizada.");
  }

  async function actualizarCarta() {
    const datos = await pedir<{ comercio?: { paymentMethods?: MedioPago[]; attention?: Comercio["attention"] }; productos: Producto[] }>(
      `/api/v1/comercios/${encodeURIComponent(comercio.slug)}?sede=${encodeURIComponent(comercio.branchId)}`,
    );
    setCarta(datos.productos);
    if (datos.comercio?.paymentMethods?.length) setMediosHabilitados(datos.comercio.paymentMethods);
    if (datos.comercio?.attention) setAtencion(datos.comercio.attention);
  }

  async function revisar(continuar = false) {
    if (!actual || !esPropio || !lineas.length) return;
    await operacion(async () => {
      let resultado: Revision;
      const pagaConCentimos = medioActivo === "efectivo" ? solesACentimos(pagaCon) : null;
      const carritoPreparado: Carrito = {
        ...actual,
        medioPago: medioActivo,
        pagaConCentimos,
        cupon: cupon.trim() || undefined,
        codigoReferido: codigoReferido.trim() || undefined,
        usarSaldo,
        programadoPara: modoTiempo === "programado" ? programadoPara : undefined,
      };
      try {
        if (destino && (!destino.direccion.trim() || !destino.zona || !destino.fecha || !destino.franja)) {
          throw new Error("Indica la dirección, la zona y un turno de entrega antes de cotizar.");
        }
        resultado = await revisarCarrito(carritoPreparado, destino && { ...destino, direccion: destino.direccion.trim() });
      }
      catch (e) {
        if (e instanceof ErrorCompra && ["AGOTADO", "PRECIO_CAMBIO", "OPCIONES_INVALIDAS", "SEDE_PAUSADA", "SEDE_CERRADA", "DELIVERY_PAUSADO"].includes(e.code)) await actualizarCarta();
        if (e instanceof ErrorCompra && destino && e.status === 409) setRecargaFranjas(v => v + 1);
        throw e;
      }
      conservar({ ...carritoPreparado, items: resultado.items, entrega: resultado.entrega ?? destino,
        medioPago: resultado.medioPago ?? medioActivo, pagaConCentimos: resultado.pagaConCentimos ?? pagaConCentimos });
      if (continuar) {
        const url = urlComun(`/vitrina/${encodeURIComponent(comercio.slug)}`);
        url.searchParams.set("sede", actual.branchId);
        url.hash = new URLSearchParams({carrito: actual.cartToken}).toString();
        if (url.origin !== window.location.origin) guardarCarrito(null);
        window.location.assign(url.toString());
        return;
      }
      setRevision(resultado); setIntento(nuevoIntento()); setRespuestaIncierta(false);
      setAviso("Revisa el importe y confirma tu pedido.");
      requestAnimationFrame(() => confirmaRef.current?.scrollIntoView({ block: "nearest" }));
    });
  }

  async function confirmar() {
    if (!actual || !revision || !intento) return;
    await operacion(async () => {
      guardarCarrito({ ...actual, pendiente: { intento, revision, nombre: nombre.trim(), contacto: contacto.trim() } });
      try {
        const pedido = await pedir<{ trackingToken: string }>("/api/v1/pedidos", {
          cartToken: actual.cartToken, revision: revision.revision, intento, nombre: nombre.trim(), contacto: contacto.trim(),
          aceptaTerminos: aceptaLegal,
          ...(codigoInvitacion.trim() ? { codigoInvitacion: codigoInvitacion.trim() } : {}),
          ...(usarSaldo ? { usarSaldo: true } : {}),
          ...(modoTiempo === "programado" && programadoPara ? { programadoPara } : {}),
        });
        guardarCarrito(null);
        window.location.assign(`/seguimiento/${encodeURIComponent(pedido.trackingToken)}`);
      } catch (e) {
        if (e instanceof ErrorCompra && e.code === "ACEPTAR_TERMINOS") {
          setAceptaLegal(false);
          setAviso("Acepta los Términos y la Política de privacidad vigentes para confirmar.");
        } else if (e instanceof ErrorCompra && ["PRECIO_CAMBIO", "AGOTADO", "OPCIONES_INVALIDAS", "REVISION_INVALIDA", "SIN_CUPO", "COBERTURA_NO_DISPONIBLE", "COTIZACION_VENCIDA", "TARIFA_CAMBIO", "MEDIO_PAGO_NO_DISPONIBLE", "SEDE_PAUSADA", "SEDE_CERRADA", "DELIVERY_PAUSADO"].includes(e.code)) {
          editar();
          conservar({ ...actual, pendiente: undefined, items: e.items || actual.items });
          if (destino) setRecargaFranjas(v => v + 1);
          await actualizarCarta();
          setAviso("Revisa de nuevo el carrito antes de confirmar.");
        } else if (e instanceof ErrorCompra && (e.status >= 500 || ["RED", "RESPUESTA"].includes(e.code))) {
          setRespuestaIncierta(true);
        } else {
          conservar({ ...actual, pendiente: undefined }); setRespuestaIncierta(false);
        }
        throw e;
      }
    });
  }

  const agregarProducto = (p: Producto) => {
    const sinOpciones = p.optionGroups.some(g => g.min > 0 && g.opciones.filter(o => o.disponible).length < g.min);
    const pedible = atencion.abierta && p.available && !sinOpciones;
    const conOpciones = pedible && p.optionGroups.length > 0;
    return <button type="button" className="ayp-agregar" aria-label={pedible ? (conOpciones ? `Elegir opciones para ${p.name}` : `Agregar ${p.name} al carrito`) : (!atencion.abierta ? `${p.name}, sede cerrada o pausada` : `${p.name}, agotado`)} data-agotado={!pedible || undefined} data-testid={`agregar-${p.id}`} disabled={!cargado || ocupado || !pedible || respuestaIncierta} onClick={() => void agregar(p)}><Icono tipo={pedible ? "suma" : "no"} size={17}/>{!atencion.abierta ? "Pausado" : !pedible ? "Agotado" : conOpciones ? "Elegir opciones" : "Agregar"}</button>;
  };
  function tarjeta(p: Producto) {
    return <article className="ayp-producto" key={p.id} data-producto={p.id}>{p.image && <img src={p.image} alt={p.name}/>}<div className="ayp-plato-datos"><h3>{p.name}</h3>{p.description && <span className="ayp-descripcion">{p.description}</span>}<span className="ayp-precio">{soles(p.priceCents)}{p.unit && <small> · {p.unit}</small>}</span>{p.featured && <span className="ayp-marca-plato">Recomendado</span>}{p.optionGroups.length > 0 && <span className="ayp-opciones-nota">{p.optionGroups.length} {p.optionGroups.length === 1 ? "grupo de opciones" : "grupos de opciones"}</span>}</div>{agregarProducto(p)}</article>;
  }
  return <Marco comercio={comercio.slug}><main id="principal" className={`ayp-limite ayp-comercio ${estilo} ${portada ? "con-portada" : "con-catalogo"}`} data-design={canal === "directo" ? comercio.design : "vitrina"} data-testid="pagina-comercio">
    <div className="ayp-volver"><a href="/#restaurantes" onClick={e => { e.preventDefault(); window.location.assign(urlComun("/#restaurantes").toString()); }}><Icono tipo="volver" size={17}/> Restaurantes</a><a href="#carrito"><Icono tipo="bolsa" size={17}/> Carrito ({cantidad})</a></div>
    <header className="ayp-tienda-portada">{!portada && canal !== "directo" && comercio.coverImage && <div className="ayp-tienda-foto"><img src={comercio.coverImage} alt=""/>{comercio.logo && <img className="ayp-tienda-logo" src={comercio.logo} alt=""/>}</div>}<div><h1>{comercio.name}</h1>{comercio.tagline && <p className="ayp-tipo">{comercio.tagline}</p>}
      {canal === "marketplace" && <ul className="ayp-servicio-local" aria-label="Servicio">{comercio.rating != null && <li><Icono tipo="estrella" size={16}/> <b>{comercio.rating.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b> ({comercio.reviews ?? 0} reseñas)</li>}
        <li><Icono tipo="reloj" size={16}/> {comercio.prepMinutes ?? 25}–{(comercio.prepMinutes ?? 25) + 15} min</li>
        <li><Icono tipo="moto" size={16}/> {comercio.deliveryFeeCents == null ? "Solo recojo" : comercio.deliveryFeeCents === 0 ? "Envío gratis" : `Envío desde ${soles(comercio.deliveryFeeCents)}`}</li>
        {(comercio.minOrderCents ?? 0) > 0 && <li>Pedido mínimo {soles(comercio.minOrderCents!)}</li>}
        {horario?.apertura && <li>Hoy {horario.apertura}–{horario.cierre}</li>}
        {comercio.promo && <li className="promo"><Icono tipo="etiqueta" size={16}/> {comercio.promo.kind === "porcentaje" ? `${comercio.promo.value}%` : soles(comercio.promo.value)} con {comercio.promo.code}</li>}</ul>}<p className="ayp-direccion"><Icono tipo="pin"/>{comercio.branchName} · {comercio.address}</p>
      <ul className="ayp-chips" aria-label="Atención y medios de pago"><li className="canal">{canal === "directo" ? "Web del comercio" : "Vitrina común"}</li><li className={atencion.abierta ? "abierto" : "cerrado"}>{atencion.abierta ? "Abierto" : "Cerrado ahora"}</li>
        {mediosHabilitados.map(m => <li key={m}>{ETIQUETA_MEDIO_PAGO[m]}</li>)}</ul>
      {portada && destacado && <a className="ayp-boton principal" href="#carta">Ver la carta <Icono tipo="flecha"/></a>}</div>
      {portada && destacado && <div className="ayp-tienda-hero-img">{destacado.image && <img src={destacado.image} alt={destacado.name}/>}<span>{destacado.name} · {soles(destacado.priceCents)}</span></div>}
    </header>
    <div className="ayp-compra-columnas"><section id="carta" className="ayp-carta"><h2>{estilo === "pizzas" ? "Nuestras pizzas" : "La carta"}</h2>
      {(!atencion.abierta || atencion.deliveryPausado) && <p className="ayp-aviso" role="status" data-testid="estado-atencion">{atencion.mensaje}</p>}
      {!carta.length && <p>La sede todavía no tiene productos publicados.</p>}
      {vertical?.aviso && <p className="ayp-aviso legal" role="note">{vertical.aviso}</p>}
      {pideEdad && mayorDeEdad === false ? <div className="ayp-edad" role="group" aria-labelledby="pregunta-edad"><h3 id="pregunta-edad">¿Eres mayor de edad?</h3><p>Para ver y comprar bebidas alcohólicas debes tener 18 años o más. Al recibir tu pedido se te puede pedir tu DNI.</p>
        <div><button type="button" className="ayp-boton principal" onClick={() => { setMayorDeEdad(true); try { localStorage.setItem("ayp.mayor", "1"); } catch { /* sin almacenamiento */ } }}>Sí, tengo 18 o más</button><a className="ayp-boton secundaria" href="/">No, volver</a></div></div> :
      portada && estilo === "brasas" ? <>{destacado && <section><h3 className="ayp-seccion-carta">{destacado.id === "A-P01" ? "De la brasa" : "Plato destacado"}</h3>{tarjeta(destacado)}</section>}{carta.length > 1 && <section><h3 className="ayp-seccion-carta">{carta.length === 2 && carta[1].id === "A-P02" ? "Acompañamientos" : "Más de la carta"}</h3>{carta.slice(1).map(tarjeta)}</section>}</> : <>
        {carta.length >= 6 && <label className="ayp-busqueda ayp-busca-local"><Icono tipo="busca"/><input type="search" aria-label={`Buscar en ${comercio.name}`} placeholder={`Buscar en ${comercio.name}`} value={enLocal} onChange={e => setEnLocal(e.target.value)}/></label>}
        {pasillos.size > 1 && <nav className="ayp-pasillos" aria-label="Secciones de la carta">{[...pasillos.keys()].map(n => <a key={n} href={`#${idPasillo(n)}`}>{n}</a>)}</nav>}
        {destacados.length >= 2 && <section className="ayp-destacados" aria-labelledby="titulo-destacados"><h3 id="titulo-destacados" className="ayp-seccion-carta">Destacados</h3><div className="ayp-riel-productos">{destacados.map(p => <div key={p.id} className="ayp-mini">{tarjeta(p)}</div>)}</div></section>}
        {masPedidos.length >= 2 && <section className="ayp-destacados" aria-labelledby="titulo-mas-pedidos"><h3 id="titulo-mas-pedidos" className="ayp-seccion-carta">Más pedidos</h3><div className="ayp-riel-productos">{masPedidos.map(p => <div key={p.id} className="ayp-mini">{tarjeta(p)}</div>)}</div></section>}
        {!filtrada.length && enLocal && <p role="status">No encontramos «{enLocal.trim()}» aquí.</p>}
        {[...pasillos.entries()].map(([n, lista]) => pasillos.size > 1
          ? <section key={n} id={idPasillo(n)} className="ayp-pasillo" aria-labelledby={`t-${idPasillo(n)}`}><h3 id={`t-${idPasillo(n)}`} className="ayp-seccion-carta">{n}</h3><div className={vertical?.tienda ? "ayp-productos tienda" : "ayp-productos"}>{lista.map(tarjeta)}</div></section>
          : <div key={n} className={vertical?.tienda ? "ayp-productos tienda" : "ayp-productos"}>{lista.map(tarjeta)}</div>)}
      </>}
    </section>
    <aside id="carrito" className="ayp-carrito" aria-labelledby="titulo-carrito"><h2 id="titulo-carrito"><Icono tipo="bolsa"/> Tu carrito</h2>
      {!lineas.length ? <p>Agrega un plato de esta carta para preparar tu pedido.</p> : <><ul className="ayp-lineas">{lineas.map(l => {
        const claveLinea = l.lineKey ?? l.productId;
        const estado = disponibilidadLinea(l, carta);
        return <li key={claveLinea}><div><strong>{l.name}</strong><span>{soles(l.unitCents)} c/u</span></div><div className="ayp-cantidad"><button type="button" aria-label={`Reducir cantidad de ${l.name}`} disabled={ocupado || respuestaIncierta} onClick={() => cambiarCantidad(claveLinea, -1)}><Icono tipo="resta" size={16}/></button><span aria-label={`Cantidad ${l.quantity}`}>{l.quantity}</span><button type="button" aria-label={`Aumentar cantidad de ${l.name}`} disabled={ocupado || respuestaIncierta || !estado.disponible} onClick={() => cambiarCantidad(claveLinea, 1)}><Icono tipo="suma" size={16}/></button></div>{!estado.disponible && <span className="ayp-agotado"><Icono tipo="no" size={16}/> {estado.motivo}</span>}</li>;
      })}</ul>
      <OpcionesDeEntrega sede={comercio.branchId} destino={destino} bloqueado={ocupado || respuestaIncierta} recarga={recargaFranjas}
        deliveryPausado={atencion.deliveryPausado} motivoDelivery={atencion.deliveryPausado ? atencion.mensaje : undefined} guardadas={guardadas}
        cambiar={(entrega: Destino | null) => { if (actual) { editar(); conservar({ ...actual, pendiente: undefined, entrega }); setAviso(""); } }}/>
      <OpcionesDePago habilitados={mediosHabilitados} medio={medioActivo} pagaCon={pagaCon} bloqueado={ocupado || respuestaIncierta}
        cambiarMedio={(medioPago) => { if (actual) { editar(); if (medioPago !== "efectivo") setPagaCon(""); conservar({ ...actual, pendiente: undefined, medioPago, pagaConCentimos: null }); setAviso(""); } }}
        cambiarPagaCon={(valor) => { setPagaCon(valor); if (actual) { editar(); conservar({ ...actual, pendiente: undefined, medioPago: "efectivo", pagaConCentimos: null }); setAviso(""); } }}/>
      <fieldset style={{ marginTop: "0.65rem", display: "grid", gap: "0.4rem" }}>
        <legend>¿Cuándo lo quieres?</legend>
        {infoTiempos && (
          <p className="ayp-pago" data-testid="info-tiempos-carrito" style={{ margin: 0 }}>
            Estimado: <strong>{revision?.etaRango ?? infoTiempos.etaRango}</strong>
            {(revision?.altaDemanda ?? infoTiempos.altaDemanda) && (
              <> · <span data-testid="etiqueta-alta-demanda">Alta demanda</span></>
            )}
          </p>
        )}
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
            <input type="radio" name="modoTiempo" data-testid="modo-tiempo-asap" checked={modoTiempo === "asap"}
              disabled={ocupado || respuestaIncierta}
              onChange={() => { setModoTiempo("asap"); setProgramadoPara(""); if (revision) editar(); }}/>
            <span>Lo antes posible</span>
          </label>
          <label style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
            <input type="radio" name="modoTiempo" data-testid="modo-tiempo-programar" checked={modoTiempo === "programado"}
              disabled={ocupado || respuestaIncierta}
              onChange={() => {
                setModoTiempo("programado");
                const primera = franjasProg.find(f => f.disponible);
                if (primera && !programadoPara) setProgramadoPara(primera.inicioIso);
                if (revision) editar();
              }}/>
            <span>Programar</span>
          </label>
        </div>
        {modoTiempo === "programado" && (
          <label>
            Elige día y hora
            <select data-testid="select-franja-programada" value={programadoPara} disabled={ocupado || respuestaIncierta}
              onChange={e => { setProgramadoPara(e.target.value); if (revision) editar(); }}>
              <option value="">Selecciona una franja</option>
              {franjasProg.map(f => (
                <option key={f.inicioIso} value={f.inicioIso} disabled={!f.disponible}>
                  {f.etiquetaDia} {f.hora} {f.disponible ? `(${f.capacidad - f.ocupados} disp.)` : "(Llena)"}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>
      <label className="ayp-cupon">Cupón de descuento (opcional)<input name="cupon" autoComplete="off" maxLength={24} value={cupon} disabled={ocupado || respuestaIncierta}
        onChange={e => { setCupon(e.target.value.toUpperCase()); if (revision) editar(); }}/></label>
      {!ingresoApagado && <label className="ayp-cupon">Código de referido (opcional)<input name="codigoReferido" autoComplete="off" maxLength={24} value={codigoReferido} disabled={ocupado || respuestaIncierta}
        onChange={e => { setCodigoReferido(e.target.value.toUpperCase()); if (revision) editar(); }}/></label>}
      {!ingresoApagado && saldoDisponible > 0 && <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginTop: "0.5rem" }}>
        <input type="checkbox" data-testid="usar-saldo" checked={usarSaldo} disabled={ocupado || respuestaIncierta}
          onChange={e => { setUsarSaldo(e.target.checked); if (revision) editar(); }}/>
        <span>Usar mi saldo Qatu ({soles(saldoDisponible)})</span>
      </label>}
      <dl className="ayp-totales">{revision?.promo && <div data-testid="descuento-promo"><dt>Promo del local · {revision.promo.nombre}</dt><dd>−{soles(revision.promo.descuentoProductosCentimos + revision.promo.descuentoEnvioCentimos)}</dd></div>}
        {revision?.sello && <div data-testid="descuento-sello"><dt>Tarjeta de sellos ({revision.sello.descuentoPct}%)</dt><dd>−{soles(revision.sello.descuentoCentimos)}</dd></div>}
        {revision?.cupon && <div data-testid="descuento-cupon"><dt>Cupón {revision.cupon.codigo}</dt><dd>−{soles(revision.cupon.descuentoCentimos)}</dd></div>}
        {revision?.referido && <div data-testid="descuento-referido"><dt>Referido {revision.referido.codigo}</dt><dd>−{soles(revision.referido.descuentoCentimos)}</dd></div>}
        {!!revision?.saldoUsadoCentimos && <div data-testid="descuento-saldo"><dt>Saldo Qatu aplicado</dt><dd>−{soles(revision.saldoUsadoCentimos)}</dd></div>}
        <div><dt>Productos</dt><dd>{soles(revision?.productosCentimos ?? total)}</dd></div>
        <div><dt>Envío</dt><dd>{destino && !revision ? "Por cotizar" : revision?.envioPromocion
          ? <><s aria-label={"Precio de lista " + soles(revision.envioPromocion.listaCentimos)}>{soles(revision.envioPromocion.listaCentimos)}</s> {revision.envioCentimos ? soles(revision.envioCentimos) : "Gratis"}</>
          : soles(revision?.envioCentimos ?? 0)}</dd></div>
        {revision?.envioPromocion && <div className="ayp-promo-envio" data-testid="promocion-envio"><dt>{revision.envioCentimos ? "Descuento en el envío" : "Envío gratis"}</dt>
          <dd>Lo paga {MARCA.nombre} · {revision.envioPromocion.nombre}: −{soles(revision.envioPromocion.centimos)}</dd></div>}
        {revision?.envioDetalle && <div className="ayp-desglose" data-testid="desglose-envio"><dt>Detalle del envío</dt><dd>
          {soles(revision.envioDetalle.baseCentimos)} base · {(revision.envioDetalle.distanciaM / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })} km
          {revision.envioDetalle.kmAdicionales > 0 && <> · {revision.envioDetalle.kmAdicionales} km adicionales × {soles(revision.envioDetalle.porKmCentimos)}</>}
          {revision.envioDetalle.recargos.map(r => <span key={r.nombre}> · {r.nombre} +{soles(r.centimos)}</span>)}</dd></div>}
        {(!destino || revision) && <div className="ayp-total"><dt>Total</dt><dd>{soles(revision?.totalCents ?? total)}</dd></div>}</dl>
      {destino ? <>{revision?.entrega && <div className="ayp-lugar"><Icono tipo="pin"/><div><strong>{revision.entrega.direccion}</strong><span>{revision.entrega.zona} · {fechaCorta(revision.entrega.fecha)} · {revision.entrega.franja}{revision.etaMin != null ? ` · Llega en ~${revision.etaMin} min` : ""}</span></div></div>}
        <p className="ayp-pago"><Icono tipo="pago"/> Pago contra entrega</p></> :
        <><div className="ayp-lugar"><Icono tipo="pin"/><div><strong>{comercio.branchName}</strong><span>{comercio.address}</span></div></div><p className="ayp-pago"><Icono tipo="pago"/> Pago al recojo</p></>}
      <p className="ayp-direccion">Medio: {revision
        ? describirPago(revision.medioPago ?? medioActivo, revision.pagaConCentimos ?? null, revision.totalCents)
        : ETIQUETA_MEDIO_PAGO[medioActivo]}</p>
      {revision ? <form ref={confirmaRef} className="ayp-formulario" onSubmit={e => { e.preventDefault(); void confirmar(); }}>
        <label>Nombre<input name="nombre" autoComplete="given-name" required maxLength={120} value={nombre} disabled={respuestaIncierta} onChange={e => setNombre(e.target.value)}/></label>
        <label>Contacto<input name="contacto" required maxLength={160} value={contacto} disabled={respuestaIncierta} onChange={e => setContacto(e.target.value)}/></label>
        {ensayoPublico && <div className="ayp-aviso legal" role="note">
          <strong>Ensayo cerrado.</strong> Los comercios son ficticios y los pedidos no se entregan.
          <label style={{ display: "block", marginTop: "0.4rem" }}>Código de invitación
            <input name="codigoInvitacion" required maxLength={40} value={codigoInvitacion} disabled={respuestaIncierta} onChange={e => setCodigoInvitacion(e.target.value)} placeholder="Ingresa tu código" />
          </label>
        </div>}
        <label className="ayp-casilla-legal"><input type="checkbox" data-testid="acepta-terminos" checked={aceptaLegal} onChange={e => setAceptaLegal(e.target.checked)}/> <span>Acepto los <a href="/legales#terminos-compradores" target="_blank" rel="noreferrer">Términos</a> y la <a href="/legales#privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>.</span></label>
        <button data-testid="confirmar-pedido" className="ayp-boton principal" disabled={ocupado} type="submit">{respuestaIncierta ? "Reintentar confirmación" : "Confirmar pedido"} <Icono tipo="flecha"/></button>
      </form> : <button data-testid="revisar-carrito" className="ayp-boton principal" disabled={ocupado} onClick={() => void revisar()} type="button">{destino ? "Cotizar envío" : "Revisar pedido"} <Icono tipo="flecha"/></button>}
      {canal === "directo" && !respuestaIncierta && <button type="button" className="ayp-enlace continuar" disabled={ocupado} onClick={() => void revisar(true)}>Continuar en la vitrina común</button>}</>}
      <p role="status" className="ayp-anuncio">{aviso}</p>
    </aside></div>
    {cantidad > 0 && !revision && <a className="ayp-barra-carrito" href="#carrito"><span className="cuenta">{cantidad}</span>{soles(total)}<span className="ir">Ver carrito <Icono tipo="flecha" size={17}/></span></a>}
    <Opiniones slug={comercio.slug}/>
    {error && <div className="ayp-error" role="alert"><strong>Revisa tu pedido.</strong> {error}</div>}
    <ConfiguradorVariantes producto={configurando} ocupado={ocupado} cerrar={() => setConfigurando(null)}
      confirmar={(p, configuracion) => agregar(p, false, configuracion)}/>
    <dialog ref={dialogoCambio} className="ayp-dialogo" onCancel={() => setCambio(null)} aria-labelledby="pregunta-cambio"><h2 id="pregunta-cambio">¿Empezar otro carrito?</h2><p>Tu carrito actual pertenece a otra tienda o entrada. Puedes conservarlo o cambiarlo por un pedido de {comercio.name}.</p><div><button type="button" className="ayp-boton secundaria" onClick={() => { setCambio(null); if (actual) window.location.assign(`/${actual.canal === "directo" ? "tienda" : "vitrina"}/${encodeURIComponent(actual.slug)}?sede=${encodeURIComponent(actual.branchId)}#carrito`); }}>Conservar mi carrito</button><button type="button" className="ayp-boton principal" disabled={ocupado} onClick={() => { if (cambio) void agregar(cambio.producto, true, cambio.configuracion); }}>Empezar otro</button></div></dialog>
  </main></Marco>;
}
