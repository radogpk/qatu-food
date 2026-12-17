import { MARCA } from '../../marca';
import { PaginaLegal } from "../../webs/legal";

export const metadata = { title: "Tratamiento de datos personales" };

export default function TratamientoDeDatos() {
  return <PaginaLegal titulo="Tratamiento de datos personales">
    <p>Este texto informa cómo {MARCA.nombre} trata tus datos conforme a la Ley 29733, Ley de Protección de Datos Personales, y su
      reglamento.</p>
    <h2>Titular del banco de datos</h2>
    <p>{MARCA.nombre}. Razón social, RUC, domicilio y el número de inscripción del banco de datos ante la Autoridad Nacional de
      Protección de Datos Personales se publicarán aquí antes de operar con clientes reales.</p>
    <h2>Finalidades</h2>
    <ul>
      <li>Gestionar pedidos, entregas y pagos.</li>
      <li>Atender reclamos y quejas del Libro de Reclamaciones.</li>
      <li>Administrar el acceso del personal de los comercios y de los repartidores.</li>
      <li>Cumplir obligaciones legales, contables y tributarias.</li>
    </ul>
    <h2>Consentimiento</h2>
    <p>Los datos que pides para tu pedido o tu reclamo son necesarios para atenderte. Cualquier uso distinto, como
      promociones, se te pedirá por separado y podrás negarte sin afectar tu pedido.</p>
    <h2>Encargados y transferencias</h2>
    <p>Los comercios y repartidores reciben solo los datos del pedido que atienden. Si en el futuro se usan proveedores de
      alojamiento, mensajería o pagos, se listarán aquí con su país de ubicación.</p>
    <h2>Tus derechos ARCO</h2>
    <p>Puedes pedir acceso, rectificación, cancelación u oposición sobre tus datos. El canal de atención y el plazo de
      respuesta se publicarán aquí junto con los datos del titular. Si no estás conforme con la respuesta, puedes acudir a
      la Autoridad Nacional de Protección de Datos Personales.</p>
    <h2>Seguridad</h2>
    <p>Las contraseñas se guardan cifradas, el acceso del personal se limita por rol y los cambios de la administración quedan
      registrados.</p>
  </PaginaLegal>;
}
