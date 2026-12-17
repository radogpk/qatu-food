import Link from "next/link";

export default function PaginaAltaRepartidor() {
  return (
    <main style={{ maxWidth: 680, margin: "0 auto", padding: "24px 16px 48px", fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <header style={{ marginBottom: 20 }}>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "#52525b" }}>Repartidores Qatu Food · Huamanga</p>
        <h1 style={{ margin: "6px 0" }}>Alta y habilitación de repartidores</h1>
        <p style={{ margin: 0 }}><Link href="/aliado">Ir al portal de reparto</Link> · <Link href="/legales#terminos-repartidores">Términos para repartidores</Link></p>
      </header>

      <section aria-labelledby="rep-docs" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <h2 id="rep-docs" style={{ marginTop: 0 }}>1. Documentos obligatorios</h2>
        <p>Los archivos se re-codifican sin metadatos EXIF y se guardan cifrados (AES-256-GCM) accesibles solo para administración:</p>
        <ul>
          <li>DNI vigente (foto nítida)</li>
          <li>Licencia de conducir (si usas moto)</li>
          <li>SOAT vigente y tarjeta de propiedad</li>
          <li>Foto de perfil reciente</li>
        </ul>
      </section>

      <section aria-labelledby="rep-cap" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 16 }}>
        <h2 id="rep-cap" style={{ marginTop: 0 }}>2. Capacitación obligatoria</h2>
        <p>Antes de recibir ofertas de viajes o Envíos debes completar la validación con el equipo:</p>
        <ul>
          <li>Manejo de efectivo, vuelto y tope de S/ 300</li>
          <li>Seguridad vial y protocolo ante incidencias</li>
          <li>Trato respetuoso al comercio y al comprador</li>
        </ul>
      </section>
    </main>
  );
}
