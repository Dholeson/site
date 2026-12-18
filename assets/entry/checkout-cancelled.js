// Stripe's back link lands here: cancel the checkout the buyer left, so its
// units are back on sale before they return to the cart.
import { cancelPendingCheckout, mountCartBadge } from "../cart.js";
mountCartBadge();
cancelPendingCheckout();
