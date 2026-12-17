import { openCart } from "../../../../compra-servidor/compras";
import { handleBody } from "../../../../compra-servidor/http";

export const POST = handleBody(openCart);
