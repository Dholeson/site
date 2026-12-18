// The cart is cleared here and nowhere earlier: an abandoned checkout has to
// leave it as it was.
import { clearCart, mountCartBadge } from "../cart.js";
import { SUPPORT_EMAIL } from "../store-config.js";
import { esc } from "../esc.js";

clearCart();
mountCartBadge();
if (SUPPORT_EMAIL) {
  document.getElementById("support").innerHTML =
    `Questions about the order? Email <a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>.`;
}
