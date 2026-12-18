// Cart state.
//
// The cart deliberately stores ONLY { id, qty }. It never stores a price.
// Prices are looked up from the catalogue when rendering, and looked up again
// server-side by the Worker at checkout. That means a stale cart in someone's
// browser can never lock in an old price, and an edited cart in devtools can
// never buy a console for a dollar.
//
// Bench units (ids like "ro-0042") are one of a kind: their quantity is
// always 1. Their lines are kept even while the live listings haven't loaded,
// or when the unit has sold or is on hold, so the cart can say so rather than
// silently dropping them.

import { SHIPPING } from "../data/products.js";
import { findAny, isBenchId, BENCH_LISTING_ID, benchState } from "./catalogue.js";
import { CHECKOUT_ENDPOINT } from "./store-config.js";

const KEY = "dhole_store_cart_v1";

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    // Drop anything malformed or referring to a product that no longer exists.
    return raw
      .filter(l => l && typeof l.id === "string" && Number.isInteger(l.qty) && l.qty > 0)
      .filter(l => isBenchId(l.id) ? BENCH_LISTING_ID.test(l.id) : findAny(l.id))
      .map(l => ({ id: l.id, qty: isBenchId(l.id) ? 1 : l.qty }));
  } catch {
    return [];
  }
}

function write(lines) {
  localStorage.setItem(KEY, JSON.stringify(lines));
  // Let every open page (and other tabs) refresh their badge.
  window.dispatchEvent(new CustomEvent("cart:changed", { detail: lines }));
}

export function getCart() {
  return read();
}

export function countItems() {
  return read().reduce((n, l) => n + l.qty, 0);
}

export function inCart(id) {
  return read().some(l => l.id === id);
}

// Clamps to available stock and returns what actually happened so the UI can
// tell the customer "only 3 left" instead of silently ignoring them.
export function addToCart(id, qty = 1) {
  const product = findAny(id);
  if (!product) return { ok: false, reason: "not-found" };
  if (product.stock < 1) return { ok: false, reason: "out-of-stock" };

  const lines = read();
  const existing = lines.find(l => l.id === id);
  const wanted = (existing ? existing.qty : 0) + qty;
  const allowed = Math.min(wanted, product.stock);

  if (existing) existing.qty = allowed;
  else lines.push({ id, qty: allowed });

  write(lines);
  return { ok: true, clamped: allowed < wanted, qty: allowed, stock: product.stock };
}

export function setQty(id, qty) {
  const lines = read();
  const line = lines.find(l => l.id === id);
  if (!line) return;

  let max;
  if (isBenchId(id)) max = 1;
  else {
    const product = findAny(id);
    if (!product) return;
    max = product.stock;
  }

  const next = Math.max(0, Math.min(Math.floor(qty), max));
  if (next === 0) return removeFromCart(id);
  line.qty = next;
  write(lines);
}

export function removeFromCart(id) {
  write(read().filter(l => l.id !== id));
}

export function clearCart() {
  write([]);
}

// ---------- an open Stripe checkout ----------
//
// Starting checkout holds every bench unit in the cart for about half an hour.
// The session id is kept here while the buyer is on Stripe's page. If they
// come back to the store without paying (Stripe's back link lands on
// checkout-cancelled; the browser's Back button lands on the cart), that page
// cancels the session, which puts the units back on sale at once instead of
// leaving the buyer's own unit "on hold" in their cart. order-complete only
// forgets it.

const PENDING_KEY = "dhole_store_checkout_v1";
// Past this the session has expired on its own and the hold is gone.
const PENDING_MAX_MS = 35 * 60 * 1000;

export function setPendingCheckout(session) {
  if (typeof session !== "string" || !session) return;
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ session, at: Date.now() })); } catch { /* private mode */ }
}

function pendingCheckout() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    return p && typeof p.session === "string" && Number.isFinite(p.at) ? p : null;
  } catch {
    return null;
  }
}

export function forgetPendingCheckout() {
  try { localStorage.removeItem(PENDING_KEY); } catch { /* private mode */ }
}

// Cancels the checkout this browser left open, if any. Resolves to true when
// a cancel was sent (so the caller should reload the live stock), never
// rejects. Forgotten only once the server has answered, so a page that's
// left mid-request leaves it for the next store page to finish.
export async function cancelPendingCheckout() {
  const p = pendingCheckout();
  if (!p) return false;
  if (!CHECKOUT_ENDPOINT || Date.now() - p.at > PENDING_MAX_MS) {
    forgetPendingCheckout();
    return false;
  }
  try {
    const res = await fetch(`${CHECKOUT_ENDPOINT}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: p.session }),
      keepalive: true
    });
    // 5xx: try again on the next store page; anything else is settled.
    if (res.status < 500 && pendingCheckout()?.session === p.session) forgetPendingCheckout();
  } catch {
    // Offline or blocked: the hold still lapses on its own.
  }
  return true;
}

// Resolves the cart into full line items with prices, for display only.
// A line whose product can't be shown is { id, qty, unavailable } with
// unavailable = "checking" (live listings still loading), "unreachable"
// (they failed to load) or "gone" (sold, withdrawn or on hold). Unavailable
// lines count toward nothing.
export function priceCart() {
  const lines = read();
  const items = [];
  const unavailable = [];
  for (const l of lines) {
    const p = findAny(l.id);
    if (p) {
      items.push({ ...p, qty: l.qty, lineTotalCents: p.priceCents * l.qty });
    } else {
      const s = benchState();
      unavailable.push({
        id: l.id,
        qty: l.qty,
        unavailable: s === "failed" ? "unreachable" : s === "ok" ? "gone" : "checking"
      });
    }
  }
  const subtotalCents = items.reduce((n, i) => n + i.lineTotalCents, 0);
  // Largest box in the order sets the rate; the checkout function decides
  // the real amount.
  const shipping = !items.length
    ? { label: "Shipping", cents: 0 }
    : items.some(i => i.shippingClass === "console") ? SHIPPING.console : SHIPPING.small;
  return {
    items,
    unavailable,
    subtotalCents,
    shippingCents: shipping.cents,
    // Sales tax isn't collected yet (ENABLE_AUTOMATIC_TAX is "false"). If it
    // is turned on, Stripe adds it at checkout, and the cart should say so.
    totalCents: subtotalCents + shipping.cents
  };
}

// Keeps the header badge live on every page that includes it.
export function mountCartBadge() {
  const paint = () => {
    const n = countItems();
    document.querySelectorAll("[data-cart-count]").forEach(el => {
      el.textContent = n > 0 ? `(${n})` : "";
    });
  };
  window.addEventListener("cart:changed", paint);
  window.addEventListener("storage", e => { if (e.key === KEY) paint(); });
  paint();
}
