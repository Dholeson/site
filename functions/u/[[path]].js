// RefurbOS label QR codes: every label printed since 2026-12 encodes
// https://dhole.dev/u/<RO-####>. A buyer who scans one in a listing photo
// lands on that unit's listing; the shop owner's phone, paired once, is sent
// to the unit's page in RefurbOS on the shop's Wi-Fi instead.
//
//   GET /u/<RO-####>   paired phone (cookie rfb_bench, valid) -> 302 to
//                      <bench>/u/<RO-####>; anyone else -> 302 to
//                      /product?id=<ro-####> (the product page says when a
//                      unit has sold or isn't listed). A malformed id -> 404.
//   GET /u/pair?b=<bench>&e=<expiry>&s=<signature>
//                      from RefurbOS's "Pair this phone" (/labels/phone). b is
//                      the bench address ("http://192.168.1.20:3030": http(s),
//                      no login, ? or #, no trailing slash), e unix seconds (in
//                      the future, at most an hour ahead), s the hex
//                      HMAC-SHA256 of "refurbos-pair\n<b>\n<e>" keyed with
//                      BENCH_TOKEN (RefurbOS signs with STORE_TOKEN, the same
//                      secret: Dholeson/command-center src/domain/store.js
//                      pairUrl). Sets the cookie and shows a page with a link
//                      back to <bench>/labels/phone?paired=1. A wrong or
//                      expired link -> 403 page, no cookie.
//   GET /u/unpair      clears the cookie.
//
// The cookie is "v1~<HMAC of 'refurbos-cookie\n<b>'>~<encoded b>", Path=/u,
// Secure, HttpOnly, SameSite=Lax, 400 days (browsers' cap): a cookie made
// without the token is ignored, and so is every cookie once BENCH_TOKEN
// changes. BENCH_TOKEN unset or under 32 characters: pairing refuses (503)
// and /u/<id> always goes to the listing.
//
// Nothing here is cached (the same URL redirects differently per phone), and
// _headers doesn't reach Function responses, so each response sets its own
// headers. _routes.json must include /u/* for Pages to run this.

import { utf8, timingSafeEqualBytes, bytesToHex } from "../../lib/http.js";
import { INVENTORY_ID, productUrl } from "../../lib/store-db.js";

const MIN_TOKEN_LENGTH = 32;
const COOKIE = "rfb_bench";
const MAX_AGE = 400 * 24 * 60 * 60;
const PAIR_MAX_AHEAD = 60 * 60;
const BENCH_MAX = 200;

const NO_CACHE = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
};

function token(env) {
  const t = typeof env.BENCH_TOKEN === "string" ? env.BENCH_TOKEN.trim() : "";
  return t.length >= MIN_TOKEN_LENGTH ? t : "";
}

async function hmacHex(key, message) {
  const k = await crypto.subtle.importKey("raw", utf8(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return bytesToHex(await crypto.subtle.sign("HMAC", k, utf8(message)));
}

async function sameHex(a, b) {
  return typeof a === "string" && typeof b === "string" && timingSafeEqualBytes(utf8(a.toLowerCase()), utf8(b));
}

// The bench address as RefurbOS sends it, or null.
function benchAddress(raw) {
  if (typeof raw !== "string" || !raw || raw.length > BENCH_MAX) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  const clean = `${u.origin}${u.pathname}`.replace(/\/+$/, "");
  return clean === raw ? clean : null;
}

function readCookie(request) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}

// The paired bench address from the cookie, or null when there's none or it doesn't verify.
async function pairedBench(request, env) {
  const key = token(env);
  const v = readCookie(request);
  if (!key || !v) return null;
  const m = /^v1~([0-9a-f]{64})~(.+)$/.exec(v);
  if (!m) return null;
  let b;
  try { b = benchAddress(decodeURIComponent(m[2])); } catch { return null; }
  if (!b) return null;
  return (await sameHex(m[1], await hmacHex(key, `refurbos-cookie\n${b}`))) ? b : null;
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, ...NO_CACHE } });
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// A small page of its own: no scripts, no styles, nothing loaded.
function page(status, title, text, { link = null, headers = {} } = {}) {
  const a = link ? `<p><a href="${esc(link.href)}">${esc(link.text)}</a></p>` : "";
  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title></head>
<body><h1>${esc(title)}</h1><p>${esc(text)}</p>${a}</body></html>`;
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      ...NO_CACHE,
      ...headers
    }
  });
}

async function pair(url, env, nowMs) {
  const key = token(env);
  if (!key) return page(503, "Not set up", "Pairing isn't set up on this site yet.");
  const b = benchAddress(url.searchParams.get("b"));
  const e = url.searchParams.get("e") || "";
  const s = url.searchParams.get("s") || "";
  const now = Math.floor(nowMs / 1000);
  const exp = /^\d{1,12}$/.test(e) ? Number(e) : 0;
  const fresh = exp > now && exp <= now + PAIR_MAX_AHEAD;
  const signed = b && /^[0-9a-fA-F]{64}$/.test(s) && (await sameHex(s, await hmacHex(key, `refurbos-pair\n${b}\n${e}`)));
  if (!b || !fresh || !signed) {
    return page(403, "That pairing link didn't work",
      "It's wrong or more than 10 minutes old. In RefurbOS, open Labels, then Pair this phone, and tap Pair this phone again.");
  }
  const value = `v1~${await hmacHex(key, `refurbos-cookie\n${b}`)}~${encodeURIComponent(b)}`;
  return page(200, "Paired", "Labels you scan with this phone now open the console's page in RefurbOS.", {
    link: { href: `${b}/labels/phone?paired=1`, text: "Back to RefurbOS" },
    headers: { "Set-Cookie": `${COOKIE}=${value}; Path=/u; Max-Age=${MAX_AGE}; Secure; HttpOnly; SameSite=Lax` }
  });
}

export async function onRequest({ request, env }, { now = Date.now } = {}) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD", ...NO_CACHE } });
  }
  const url = new URL(request.url);
  const rest = url.pathname.replace(/^\/u\/?/, "");

  if (rest === "pair") return pair(url, env, now());
  if (rest === "unpair") {
    return page(200, "Unpaired", "Labels you scan with this phone open the dhole.dev listing again.", {
      headers: { "Set-Cookie": `${COOKIE}=; Path=/u; Max-Age=0; Secure; HttpOnly; SameSite=Lax` }
    });
  }

  let id = "";
  try { id = decodeURIComponent(rest); } catch { id = ""; }
  if (!INVENTORY_ID.test(id.toUpperCase())) {
    return page(404, "Not a label", "That isn't a dhole.dev console label.", { link: { href: "/store", text: "dhole.dev store" } });
  }
  const unit = id.toUpperCase();
  const bench = await pairedBench(request, env);
  if (bench) return redirect(`${bench}/u/${unit}`);
  return redirect(productUrl(unit.toLowerCase()));
}
