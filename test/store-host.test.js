// Tests for functions/_middleware.js: the store answers on its own host
// (store.dhole.dev), old store addresses on the main site move there with a
// 301, previews keep the store under /store/, and the retired case-study page
// forwards to /work/<id>. Also checks that _routes.json sends every one of
// those paths to Functions, since Pages runs nothing it doesn't list.
//
// Run with:  npm test

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { onRequest, storePath } from "../functions/_middleware.js";
import { harness } from "./support/harness.js";

const { section, test, run } = harness();
const STORE_URL = "https://store.dhole.dev";

// Calls the middleware the way Pages does. ASSETS records what it was asked
// for; next() answers "next" so a pass-through is visible.
async function hit(url, { env = {} } = {}) {
  const asked = [];
  const ctx = {
    request: new Request(url),
    env: {
      STORE_URL,
      ASSETS: { fetch: async req => { asked.push(new URL(req.url)); return new Response("asset"); } },
      ...env
    },
    next: async () => new Response("next"),
    params: {}, data: {}, waitUntil() {}
  };
  const res = await onRequest(ctx);
  return { res, status: res.status, location: res.headers.get("Location"), text: await res.text(), asked };
}

section("store host");

test("serves each store page from /store/, query kept", async () => {
  const cases = {
    "/": "/store/", "/product?id=ro-0042": "/store/product?id=ro-0042", "/cart": "/store/cart",
    "/order-complete?session_id=cs_1": "/store/order-complete?session_id=cs_1",
    "/checkout-cancelled": "/store/checkout-cancelled", "/returns": "/store/returns", "/privacy": "/store/privacy",
    "/robots.txt": "/store/robots.txt", "/sitemap.xml": "/store/sitemap.xml"
  };
  for (const [path, inner] of Object.entries(cases)) {
    const r = await hit(`https://store.dhole.dev${path}`);
    assert.equal(r.status, 200, path);
    assert.equal(r.asked.length, 1, path);
    assert.equal(r.asked[0].pathname + r.asked[0].search, inner, path);
    assert.equal(r.asked[0].host, "store.dhole.dev");
  }
});

test("old spellings on the store host get a 301 to the tidy path", async () => {
  const cases = {
    "/product.html?id=ro-0042": "/product?id=ro-0042", "/cart.html": "/cart",
    "/store/cart": "/cart", "/store/": "/", "/store.html": "/", "/shop/x": "/",
    "/store/product.html?id=n64-console-charcoal": "/product?id=n64-console-charcoal"
  };
  for (const [path, to] of Object.entries(cases)) {
    const r = await hit(`https://store.dhole.dev${path}`);
    assert.equal(r.status, 301, path);
    assert.equal(r.location, to, path);
  }
});

test("the store's APIs and label links pass through on either host", async () => {
  for (const host of ["store.dhole.dev", "dhole.dev", "x.dhole-dev.pages.dev"]) {
    for (const path of ["/api/checkout", "/api/store/listings", "/u/RO-0042"]) {
      const r = await hit(`https://${host}${path}`);
      assert.equal(r.text, "next", `${host}${path}`);
    }
  }
});

section("main site");

test("every old store address moves to STORE_URL, query kept", async () => {
  const cases = {
    "/store": "/", "/store/": "/", "/store.html": "/", "/shop": "/", "/shop/consoles": "/",
    "/product?id=ro-0042": "/product?id=ro-0042", "/product.html?id=ro-0042": "/product?id=ro-0042",
    "/cart": "/cart", "/cart.html": "/cart",
    "/order-complete.html?session_id=cs_1": "/order-complete?session_id=cs_1",
    "/checkout-cancelled.html": "/checkout-cancelled",
    "/store/product?id=ro-7": "/product?id=ro-7", "/store/nonsense": "/"
  };
  for (const [path, to] of Object.entries(cases)) {
    const r = await hit(`https://dhole.dev${path}`);
    assert.equal(r.status, 301, path);
    assert.equal(r.location, `${STORE_URL}${to}`, path);
  }
});

test("a label scan (/u/RO-0042 → /product?id=ro-0042) ends on the store", async () => {
  const r = await hit("https://dhole.dev/product?id=ro-0042");
  assert.equal(r.location, "https://store.dhole.dev/product?id=ro-0042");
});

test("the main site's own pages pass through", async () => {
  for (const path of ["/", "/robots.txt", "/sitemap.xml"]) {
    const r = await hit(`https://dhole.dev${path}`);
    assert.equal(r.text, "next", path);
    assert.equal(r.asked.length, 0, path);
  }
});

test("STORE_URL unset: the default store address, never a loop", async () => {
  const r = await hit("https://dhole.dev/cart", { env: { STORE_URL: undefined } });
  assert.equal(r.location, "https://store.dhole.dev/cart");
});

section("previews and local dev");

test("old addresses go to /store/ on the same host", async () => {
  for (const host of ["site-abc.dhole-dev.pages.dev", "localhost:8788", "127.0.0.1:8788"]) {
    const r = await hit(`http://${host}/product.html?id=ro-0042`);
    assert.equal(r.status, 301, host);
    assert.equal(r.location, "/store/product?id=ro-0042", host);
    const s = await hit(`http://${host}/store`);
    assert.equal(s.location, "/store/", host);
  }
});

test("/store/ pages themselves are served as files", async () => {
  for (const path of ["/store/", "/store/product?id=ro-1", "/store/cart"]) {
    const r = await hit(`https://site-abc.dhole-dev.pages.dev${path}`);
    assert.equal(r.text, "next", path);
  }
});

section("retired pages");

test("/case?id= goes to the project's page, aliases included", async () => {
  const cases = {
    "/case?id=discover-cleaner": "/work/discover-cleaner",
    "/case.html?id=spotify-discover-cleaner": "/work/discover-cleaner",
    "/case?id=nope": "/#projects", "/case": "/#projects"
  };
  for (const [path, to] of Object.entries(cases)) {
    for (const host of ["dhole.dev", "store.dhole.dev"]) {
      const r = await hit(`https://${host}${path}`);
      assert.equal(r.status, 301, path);
      assert.equal(r.location, to, path);
    }
  }
});

section("files and routes");

test("storePath maps only store addresses", () => {
  assert.equal(storePath("/"), null);
  assert.equal(storePath("/work/shop"), null);
  assert.equal(storePath("/storefront"), null);
  assert.equal(storePath("/products"), null);
  assert.equal(storePath("/store/index.html"), "/");
});

test("every store page exists under /store/", () => {
  for (const f of ["index.html", "product.html", "cart.html", "order-complete.html", "checkout-cancelled.html", "returns.html", "privacy.html", "robots.txt", "sitemap.xml"]) {
    assert.ok(existsSync(new URL(`../store/${f}`, import.meta.url)), f);
  }
});

test("store pages use relative links to each other", () => {
  for (const f of ["index.html", "product.html", "cart.html", "order-complete.html", "checkout-cancelled.html", "returns.html", "privacy.html"]) {
    const html = readFileSync(new URL(`../store/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /href="\/(store|product|cart|order-complete|checkout-cancelled|returns|privacy)\b/, f);
    assert.match(html, /<footer[^]*href="returns"[^]*<\/footer>/, `${f} links to shipping and returns`);
    assert.match(html, /<footer[^]*href="privacy"[^]*<\/footer>/, `${f} links to privacy`);
  }
});

test("_routes.json sends every path the middleware handles to Functions", () => {
  const routes = JSON.parse(readFileSync(new URL("../_routes.json", import.meta.url), "utf8"));
  for (const p of ["/", "/robots.txt", "/sitemap.xml", "/store", "/store/*", "/store.html", "/shop", "/shop/*",
                   "/product", "/product.html", "/cart", "/cart.html", "/order-complete", "/order-complete.html",
                   "/checkout-cancelled", "/checkout-cancelled.html", "/returns", "/privacy", "/case", "/case.html", "/api/*", "/u/*"]) {
    assert.ok(routes.include.includes(p), p);
  }
  assert.ok(routes.include.length <= 100, "Pages allows at most 100 include/exclude rules");
});

test("no old store page is left at the root", () => {
  for (const f of ["store.html", "product.html", "cart.html", "order-complete.html", "checkout-cancelled.html"]) {
    assert.ok(!existsSync(new URL(`../${f}`, import.meta.url)), f);
  }
});

test("the returns page quotes the shipping rates the checkout charges", async () => {
  const { SHIPPING, formatMoney } = await import("../data/products.js");
  const html = readFileSync(new URL("../store/returns.html", import.meta.url), "utf8");
  for (const [cls, { cents }] of Object.entries(SHIPPING)) {
    assert.ok(html.includes(`<span class="num">${formatMoney(cents)}</span>`), `${cls}: ${formatMoney(cents)} in store/returns.html`);
  }
});

test("_redirects keeps the drift tester's old addresses working and never loops /x to /x.html", () => {
  const rules = readFileSync(new URL("../_redirects", import.meta.url), "utf8")
    .split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#"))
    .map(l => l.split(/\s+/));
  const to = Object.fromEntries(rules.map(([from, dest, code]) => [from, `${dest} ${code}`]));
  // Store listings, labels and old shares link to the drift tester.
  for (const old of ["/projects/drift-tester", "/projects/drift-tester.html"]) {
    assert.equal(to[old], "/projects/controller-tester 301", old);
  }
  for (const old of ["/work/drift-tester", "/work/drift-tester.html"]) {
    assert.equal(to[old], "/work/controller-tester 301", old);
  }
  for (const f of ["projects/controller-tester.html", "work/controller-tester.html"]) {
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
  }
  // Cloudflare already serves /x from x.html and 308s /x.html to /x.
  for (const [from, dest] of rules) assert.notEqual(dest, `${from}.html`, `${from} would redirect forever`);
});

await run();

