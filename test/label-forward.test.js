// Tests for /u/* (functions/u/[[path]].js): RefurbOS label QR codes. A buyer
// goes to the listing; a phone paired with the bench goes to the bench. The
// pairing signature is the one RefurbOS makes (Dholeson/command-center
// src/domain/store.js pairUrl), recomputed here with node:crypto.
//
// Run with:  npm test

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { onRequest as labels } from "../functions/u/[[path]].js";
import { harness } from "./support/harness.js";
import { TOKEN, call } from "./support/store-fixtures.js";

const { section, test, run } = harness();
const env = (over = {}) => ({ BENCH_TOKEN: TOKEN, ...over });
const BENCH = "http://192.168.1.20:3030";
const sign = (b, e, key = TOKEN) => createHmac("sha256", key).update(`refurbos-pair\n${b}\n${e}`).digest("hex");
const soon = () => Math.floor(Date.now() / 1000) + 600;
const pairPath = (b, e, s) => `/u/pair?${new URLSearchParams({ b, e: String(e), s })}`;

// Pairs and returns the cookie pair "rfb_bench=..." the response set.
async function paired(b = BENCH) {
  const e = soon();
  const r = await call(labels, env(), "GET", pairPath(b, e, sign(b, e)));
  assert.equal(r.status, 200, r.text);
  const set = r.res.headers.get("Set-Cookie");
  return set.split(";")[0];
}

section("label QR: /u/<id>");

test("no cookie: 302 to the unit's product page, never cached", async () => {
  for (const id of ["RO-0003", "ro-0003", "RO-123456"]) {
    const r = await call(labels, env(), "GET", `/u/${id}`);
    assert.equal(r.status, 302, id);
    assert.equal(r.res.headers.get("Location"), `/product?id=${id.toLowerCase()}`);
    assert.equal(r.res.headers.get("Cache-Control"), "no-store, private");
  }
});

test("not a label id: 404 page, no redirect", async () => {
  for (const p of ["/u/", "/u/RO-12", "/u/RO-0003/x", "/u/%E0%A4%A", "/u/ro-0003.jpg", "/u/<script>"]) {
    const r = await call(labels, env(), "GET", p);
    assert.equal(r.status, 404, p);
    assert.equal(r.res.headers.get("Location"), null);
    assert.doesNotMatch(r.text, /<script>/);
  }
});

test("only GET and HEAD", async () => {
  const r = await call(labels, env(), "POST", "/u/RO-0003");
  assert.equal(r.status, 405);
});

section("label QR: pairing");

test("a signed, fresh link sets a Secure HttpOnly cookie on /u and links back to the bench", async () => {
  const e = soon();
  const r = await call(labels, env(), "GET", pairPath(BENCH, e, sign(BENCH, e)));
  assert.equal(r.status, 200);
  const set = r.res.headers.get("Set-Cookie");
  assert.match(set, /^rfb_bench=v1~[0-9a-f]{64}~http%3A%2F%2F192\.168\.1\.20%3A3030; Path=\/u; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax$/);
  assert.match(r.text, /<a href="http:\/\/192\.168\.1\.20:3030\/labels\/phone\?paired=1">Back to RefurbOS<\/a>/);
  assert.match(r.res.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.equal(r.res.headers.get("Cache-Control"), "no-store, private");
});

test("a paired phone goes to the bench page for the unit (id upper-cased)", async () => {
  const cookie = await paired();
  const r = await call(labels, env(), "GET", "/u/ro-0003", { headers: { Cookie: `other=1; ${cookie}` } });
  assert.equal(r.status, 302);
  assert.equal(r.res.headers.get("Location"), `${BENCH}/u/RO-0003`);
  assert.equal(r.res.headers.get("Cache-Control"), "no-store, private");
  // A bench address with a path keeps it.
  const withPath = await paired("https://bench.example/refurbos");
  const r2 = await call(labels, env(), "GET", "/u/RO-0004", { headers: { Cookie: withPath } });
  assert.equal(r2.res.headers.get("Location"), "https://bench.example/refurbos/u/RO-0004");
});

test("wrong, expired, too-far-ahead or reshaped links: 403, no cookie", async () => {
  const e = soon();
  const now = Math.floor(Date.now() / 1000);
  const cases = [
    pairPath(BENCH, e, sign(BENCH, e, "w".repeat(40))),          // another key
    pairPath(BENCH, e, sign(BENCH, e + 1)),                         // another expiry
    pairPath("http://evil.example", e, sign(BENCH, e)),             // another bench
    pairPath(BENCH, now - 1, sign(BENCH, now - 1)),                 // expired
    pairPath(BENCH, now + 7200, sign(BENCH, now + 7200)),           // too far ahead
    pairPath(`${BENCH}/`, e, sign(`${BENCH}/`, e)),                 // not normalized
    pairPath("javascript:alert(1)", e, sign("javascript:alert(1)", e)),
    pairPath("http://user:pw@192.168.1.20:3030", e, sign("http://user:pw@192.168.1.20:3030", e)),
    `/u/pair?b=${encodeURIComponent(BENCH)}&e=${e}`,                // no signature
    "/u/pair"
  ];
  for (const p of cases) {
    const r = await call(labels, env(), "GET", p);
    assert.equal(r.status, 403, p);
    assert.equal(r.res.headers.get("Set-Cookie"), null, p);
  }
});

test("BENCH_TOKEN unset or short: pairing refuses, and no cookie forwards anyone", async () => {
  const cookie = await paired();
  for (const BENCH_TOKEN of [undefined, "", "x".repeat(31)]) {
    const e = soon();
    const r = await call(labels, env({ BENCH_TOKEN }), "GET", pairPath(BENCH, e, sign(BENCH, e, BENCH_TOKEN || "")));
    assert.equal(r.status, 503);
    const go = await call(labels, env({ BENCH_TOKEN }), "GET", "/u/RO-0003", { headers: { Cookie: cookie } });
    assert.equal(go.res.headers.get("Location"), "/product?id=ro-0003");
  }
});

test("a forged or stale cookie is ignored: the phone goes to the listing", async () => {
  const good = await paired();
  const forged = [
    `rfb_bench=v1~${"0".repeat(64)}~${encodeURIComponent("http://evil.example")}`,
    good.replace(/~http%3A%2F%2F192\.168\.1\.20%3A3030$/, `~${encodeURIComponent("http://evil.example")}`),
    "rfb_bench=http://evil.example",
    "rfb_bench="
  ];
  for (const cookie of forged) {
    const r = await call(labels, env(), "GET", "/u/RO-0003", { headers: { Cookie: cookie } });
    assert.equal(r.res.headers.get("Location"), "/product?id=ro-0003", cookie);
  }
  // A new BENCH_TOKEN retires every cookie made with the old one.
  const r = await call(labels, env({ BENCH_TOKEN: "n".repeat(40) }), "GET", "/u/RO-0003", { headers: { Cookie: good } });
  assert.equal(r.res.headers.get("Location"), "/product?id=ro-0003");
});

test("/u/unpair clears the cookie", async () => {
  const r = await call(labels, env(), "GET", "/u/unpair");
  assert.equal(r.status, 200);
  assert.equal(r.res.headers.get("Set-Cookie"), "rfb_bench=; Path=/u; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
});

test("_routes.json sends /u/* to Functions (Pages runs nothing else outside /api/*)", () => {
  const routes = JSON.parse(readFileSync(new URL("../_routes.json", import.meta.url), "utf8"));
  assert.ok(routes.include.includes("/u/*"), JSON.stringify(routes));
  assert.ok(routes.include.includes("/api/*"));
});

await run();
