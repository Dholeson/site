// Single source of truth for the store catalogue.
//
// IMPORTANT: this file is imported by BOTH the browser storefront and the
// Cloudflare Worker that creates Stripe Checkout sessions. The Worker is the
// side that decides what a customer actually pays, so prices here are the real
// prices. Never let the browser send a price to checkout: it only ever sends
// an id and a quantity.
//
// Money is always an integer number of cents. No floats, ever: 0.1 + 0.2 in
// JavaScript is not 0.3, and that turns into mischarged customers.
//
// To add a product: add a block (the shape is below), give it a unique `id`,
// and commit.
//
// Refurbished units from the bench app are NOT here: they live in D1 (see
// lib/store-db.js) under ids like "ro-0042". Never give a product here an id
// of that shape; test/checkout.test.js checks.

export const CURRENCY = "usd";

// Flat-rate shipping per class, in cents. The heaviest class in an order wins
// (lib/checkout-core.js shippingFor, mirrored for display in assets/cart.js)
// rather than summing, so a console plus three controllers ships as one
// console-sized box. Bench units carry the same classes.
export const SHIPPING = {
  small:   { label: "Standard (accessories)", cents: 600 },
  console: { label: "Standard (console box)", cents: 1800 }
};

// Empty for now: the store sells the bench's refurbished units. A hand-made
// item goes here as one block, shaped like this, with a real photo:
//
//   {
//     id: "n64-controller-grey",          // unique; never "ro-" + digits
//     name: "Nintendo 64 controller, grey",
//     platform: "Nintendo 64",
//     category: "accessory",              // "console" or "accessory"
//     condition: "used-good",             // a key of CONDITION_LABELS
//     priceCents: 3200,                   // integer cents: $32.00
//     stock: 4,
//     shippingClass: "small",             // "small" or "console"
//     image: "/assets/store/n64-controller.jpg",
//     blurb: "Original controller, stick tested for drift.",
//     details: ["OEM Nintendo, not a reproduction"]
//   }
export const products = [];

// ---- helpers shared by the browser and the Worker ----

export function findProduct(id) {
  return products.find(p => p.id === id) || null;
}

export function formatMoney(cents, currency = CURRENCY) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase()
  }).format(cents / 100);
}

export const CONDITION_LABELS = {
  "new": "New",
  "refurbished": "Refurbished",
  "used-good": "Used, good",
  "used-fair": "Used, fair"
};
