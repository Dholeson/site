// Host routing for the store, and redirects for retired addresses.
//
// The store is a second custom domain on this Pages project
// (store.dhole.dev). Its pages live in /store/ and use relative links, so the
// same files work at the store's root and at /store/ on a preview or under
// `npm run dev`. This file runs only for the paths _routes.json includes.
//
//   store.<domain>   /, /product, /cart, /order-complete, /checkout-cancelled,
//                    /returns, /privacy, /robots.txt and /sitemap.xml are
//                    served from /store/.
//                    Old spellings (/product.html, /store/cart, /shop) get a
//                    301 to the tidy path on the same host.
//   main domain      Every old store address (/store, /store.html, /shop,
//                    /product?id=, /cart, ...) gets a 301 to the same page on
//                    STORE_URL, query kept. RefurbOS labels land here:
//                    /u/RO-0042 sends a buyer to /product?id=ro-0042, which
//                    this forwards to the store.
//   previews, dev    The same old addresses go to /store/ on the same host.
//   any host         /case?id=<id> (the retired case-study page) goes to
//                    /work/<id>.
//
// /api/* and /u/* pass straight through: the store's APIs answer on either
// host, and their contracts don't change here.

import { findWork } from "../data/work.js";

const STORE_PAGES = new Set([
  "/", "/product", "/cart", "/order-complete", "/checkout-cancelled",
  "/returns", "/privacy", "/robots.txt", "/sitemap.xml"
]);

// Top-level paths that belonged to the store before it moved.
const OLD_STORE = new Set([
  "/store", "/store.html", "/shop",
  "/product", "/product.html", "/cart", "/cart.html",
  "/order-complete", "/order-complete.html",
  "/checkout-cancelled", "/checkout-cancelled.html"
]);

// The store page an old address means, or null if it isn't one.
export function storePath(path) {
  let p;
  if (path.startsWith("/store/")) p = path.slice("/store".length);
  else if (path.startsWith("/shop/")) p = "/";
  else if (OLD_STORE.has(path)) p = path;
  else return null;
  p = p.replace(/\.html$/, "").replace(/\/index$/, "/");
  if (p === "/store" || p === "/shop") p = "/";
  return STORE_PAGES.has(p) ? p : "/";
}

const isStoreHost = host => host.startsWith("store.");
const isPreviewHost = host =>
  host === "localhost" || host === "127.0.0.1" || host.endsWith(".pages.dev");

const moved = location => new Response(null, {
  status: 301,
  headers: { Location: location, "Cache-Control": "public, max-age=3600" }
});

function caseRedirect(url) {
  const work = findWork(url.searchParams.get("id") || "");
  return moved(work ? `/work/${work.id}` : "/#projects");
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (path.startsWith("/api/") || path.startsWith("/u/")) return next();
  if (path === "/case" || path === "/case.html") return caseRedirect(url);

  if (isStoreHost(url.hostname)) {
    if (STORE_PAGES.has(path)) {
      const inner = new URL(`/store${path}${url.search}`, url);
      return env.ASSETS.fetch(new Request(inner, request));
    }
    const tidy = storePath(path);
    if (tidy) return moved(`${tidy}${url.search}`);
    return next();
  }

  const page = storePath(path);
  if (!page) return next();

  if (isPreviewHost(url.hostname)) {
    // Already a /store/ address: the files are there.
    if (path.startsWith("/store/") && !path.endsWith(".html")) return next();
    return moved(`/store${page}${url.search}`);
  }

  const store = (env.STORE_URL || "https://store.dhole.dev").replace(/\/$/, "");
  return moved(`${store}${page}${url.search}`);
}
