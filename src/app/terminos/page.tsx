import { MARCA } from '../../marca';
import { PaginaLegal } from "../../webs/legal";

export const metadata = { title: "Términos y condiciones" };

export default function Terminos() {
  return <PaginaLegal titulo="Términos y condiciones">
    <h2>1. Quiénes somos</h2>
    <p>{MARCA.nombre} es una plataforma que permite a comercios de Huamanga mostrar su carta y recibir pedidos
      para recojo o delivery. Los datos de identificación de {MARCA.nombre} (razón social, RUC y domicilio) se publicarán aquí al
      completarse su constitución.</p>
    <h2>2. Quién vende</h2>
    <p>Cada pedido es una compra al comercio que elegiste. El comercio es responsable de los productos, sus precios, su
      preparación, la información de alérgenos y los comprobantes de pago. {MARCA.nombre} es responsable del funcionamiento de la
      plataforma y, cuando {MARCA.nombre} coordina el reparto, del servicio de entrega.</p>
    <h2>3. Pedidos y precios</h2>
    <p>Los precios se muestran en soles e incluyen impuestos. Antes de confirmar verás el detalle del pedido, el costo de
      envío y el total. El comercio puede rechazar un pedido si no puede atenderlo; en ese caso te avisaremos en la página de
      seguimiento.</p>
    <h2>4. Pagos</h2>
    <p>Los medios de pago disponibles dependen de cada comercio (efectivo, Yape, Plin u otros que se indiquen). Si pagas por
      adelantado y el pedido no se entrega por causa del comercio o de {MARCA.nombre}, corresponde la devolución del importe.</p>
    <h2>5. Entrega</h2>
    <p>Los tiempos son estimados. La cobertura y el costo de envío dependen de la sede y de tu dirección. Si no estás
      disponible al momento de la entrega, el comercio puede contactarte por el teléfono que indicaste.</p>
    <h2>6. Cancelaciones y reclamos</h2>
    <p>Puedes registrar un reclamo o una queja en el <a href="/libro-de-reclamaciones">Libro de Reclamaciones</a>. Se responde en
      un plazo máximo de 15 días hábiles. Esto no te impide acudir al INDECOPI.</p>
    <h2>7. Uso adecuado</h2>
    <p>No se permite registrar pedidos falsos, suplantar a otra persona ni intentar afectar el funcionamiento de la plataforma.</p>
    <h2>8. Cambios</h2>
    <p>Si cambian estos términos, publicaremos la nueva versión con su fecha. Los pedidos ya confirmados se rigen por la versión
      vigente al momento de la compra.</p>
    <h2>9. Ley aplicable</h2>
    <p>Se aplican las leyes de la República del Perú, en particular el Código de Protección y Defensa del Consumidor (Ley 29571).</p>
  </PaginaLegal>;
}
