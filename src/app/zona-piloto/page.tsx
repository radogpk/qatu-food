"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export default function PaginaZonaPiloto() {
  const [contacto, setContacto] = useState("");
  const [direccion, setDireccion] = useState("");
  const [nota, setNota] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState("");

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/v1/piloto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contacto, direccion, lat: -13.25, lng: -74.35, nota }),
    });
    const d = await res.json();
    if (!res.ok) { setError(d.error || "No se pudo registrar."); return; }
    setEnviado(true);
  }

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "24px 16px 48px", fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <p style={{ margin: 0, fontSize: "0.9rem", color: "#52525b" }}>Cobertura del piloto en Huamanga</p>
      <h1 style={{ margin: "6px 0 8px" }}>Aún no llegamos a tu zona</h1>
      <p style={{ margin: "0 0 16px" }}>
        Por ahora atendemos el centro histórico y alrededores de Huamanga. Déjanos tu celular o correo y tu dirección para avisarte cuando ampliemos la zona.
      </p>
      {error && <p role="alert" style={{ padding: 10, background: "#fef2f2", color: "#991b1b", borderRadius: 8 }}>{error}</p>}
      {enviado ? (
        <section style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 16 }}>
          <h2 style={{ marginTop: 0 }}>¡Anotado en la lista de espera!</h2>
          <p>Te avisaremos apenas abramos cobertura en tu zona.</p>
          <Link href="/">Volver al inicio</Link>
        </section>
      ) : (
        <form onSubmit={enviar} style={{ display: "grid", gap: 12 }}>
          <label>Celular o correo<input required value={contacto} onChange={e => setContacto(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
          <label>Dirección o referencia<input required value={direccion} onChange={e => setDireccion(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
          <label>Nota opcional<input value={nota} onChange={e => setNota(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
          <button type="submit">Anotarme en la lista de espera</button>
        </form>
      )}
    </main>
  );
}
