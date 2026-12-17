import { PaginaLegal } from "../../webs/legal";

export const metadata = { title: "Política de privacidad" };

export default function Privacidad() {
  return <PaginaLegal titulo="Política de privacidad">
    <h2>Qué datos usamos</h2>
    <ul>
      <li><b>Para tu pedido:</b> nombre, teléfono, dirección y referencia de entrega, y el detalle de lo que compraste.</li>
      <li><b>Para el Libro de Reclamaciones:</b> nombre, documento de identidad, domicilio, correo y, si lo indicas, teléfono.</li>
      <li><b>Para el personal de los comercios y repartidores:</b> usuario, rol y registro de acciones en el sistema.</li>
      <li><b>Datos técnicos mínimos:</b> la dirección de conexión solo para limitar abusos, sin perfiles de navegación.</li>
    </ul>
    <h2>Para qué los usamos</h2>
    <p>Para preparar y entregar tu pedido, avisarte de su estado, atender reclamos y cumplir obligaciones legales y
      tributarias. No vendemos tus datos ni los usamos para publicidad de terceros.</p>
    <h2>Quién los ve</h2>
    <p>El comercio que atiende tu pedido y, si hay delivery, la persona que lo entrega. Solo ven los datos necesarios para
      ese pedido. El enlace de seguimiento es privado.</p>
    <h2>Cookies</h2>
    <p>Usamos solo cookies técnicas para mantener la sesión del personal y de la administración. No usamos cookies de
      publicidad ni de analítica de terceros. Tu carrito se guarda en tu propio navegador.</p>
    <h2>Cuánto tiempo los guardamos</h2>
    <p>Los pedidos se guardan mientras se necesiten para su cierre y las obligaciones tributarias. Las hojas del Libro de
      Reclamaciones se conservan al menos dos años desde su registro, como exige la norma.</p>
    <h2>Tus derechos</h2>
    <p>Consulta cómo ejercerlos en <a href="/tratamiento-de-datos">Tratamiento de datos personales</a>.</p>
  </PaginaLegal>;
}
