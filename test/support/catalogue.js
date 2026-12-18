// Two stand-in hand-made items for the tests. data/products.js ships empty
// while the store sells only bench units, but the hand-made path (static
// prices, stock limits, shipping classes) stays live and tested. Importing
// this adds them to the catalogue every module sees.

import { products } from "../../data/products.js";

export const consoleItem = {
  id: "test-console",
  name: "Test console",
  platform: "Test platform",
  category: "console",
  condition: "refurbished",
  priceCents: 14500,
  stock: 3,
  shippingClass: "console",
  image: "/assets/test/console.jpg",
  blurb: "A stand-in console for the tests.",
  details: ["Includes: console, controller"]
};

export const smallItem = {
  id: "test-controller",
  name: "Test controller",
  platform: "Test platform",
  category: "accessory",
  condition: "used-good",
  priceCents: 3200,
  stock: 11,
  shippingClass: "small",
  image: "/assets/test/controller.jpg",
  blurb: "A stand-in accessory for the tests.",
  details: ["OEM"]
};

for (const item of [consoleItem, smallItem]) {
  if (!products.some(p => p.id === item.id)) products.push(item);
}
