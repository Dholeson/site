// The encrypted vault that carries Rut Breaker between devices.
//
// One secret (16 random bytes, written as 26 Crockford base32 characters) is
// all a device needs. It lives in the page's URL fragment (#k=...), which
// browsers never send to a server, and in this device's localStorage. From it,
// HKDF-SHA-256 derives:
//   - the vault id (sent to the server, names the row),
//   - a write key (sent with writes; the server keeps only its hash),
//   - an AES-GCM-256 key (never leaves the device).
// The server stores ciphertext it can't read: see functions/api/rut/[[path]].js.
//
// Sync is offline-first. Every change is saved to localStorage at once and
// pushed shortly after. If another device wrote first, the server answers 409
// with its copy; the two are merged (state.js) and pushed again.

import { merge, normalize } from "./state.js";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford: no I, L, O, U
const SALT = new TextEncoder().encode("dhole.dev/rut-breaker/v1");
const API = "/api/rut/vault/";
const enc = s => new TextEncoder().encode(s);

// ---------- secret ----------

export function encodeSecret(bytes) {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// Accepts a code typed loosely (lower case, dashes, spaces, O for 0, I/L for 1)
// or a whole link. Returns the canonical 26-character secret, or null.
export function normalizeSecret(input) {
  if (typeof input !== "string") return null;
  let s = input.trim();
  const m = /[#&?]k=([0-9A-Za-z-]+)/.exec(s);
  if (m) s = m[1];
  s = s.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(s)) return null;
  const bytes = decodeSecret(s);
  return bytes && encodeSecret(bytes) === s ? s : null;
}

export function decodeSecret(s) {
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    value = ((value << 5) | v) & 0xffff; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return out.length === 16 ? new Uint8Array(out) : null;
}

export function newSecret() {
  return encodeSecret(crypto.getRandomValues(new Uint8Array(16)));
}

export function formatSecret(s) {
  return s.match(/.{1,4}/g).join("-");
}

// ---------- keys and ciphertext ----------

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");

function b64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function deriveKeys(secret) {
  const bytes = decodeSecret(secret);
  if (!bytes) throw new Error("Not a valid Rut Breaker code.");
  const ikm = await crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveBits", "deriveKey"]);
  const params = info => ({ name: "HKDF", hash: "SHA-256", salt: SALT, info: enc(info) });
  const id = hex(await crypto.subtle.deriveBits(params("vault-id"), ikm, 256));
  const write = hex(await crypto.subtle.deriveBits(params("write-key"), ikm, 256));
  const key = await crypto.subtle.deriveKey(params("aes-gcm-key"), ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id, write, key };
}

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const canGzip = typeof CompressionStream === "function" && typeof DecompressionStream === "function";

// Format: base64url( version byte | 12-byte IV | AES-GCM ciphertext ). Version
// 2 is gzip'd JSON, version 1 plain JSON. The vault id is bound in as
// additional data, so a blob can't be replayed into another vault.
export async function encryptState(keys, state) {
  let data = enc(JSON.stringify(state));
  let version = 1;
  if (canGzip) { data = await pipe(data, new CompressionStream("gzip")); version = 2; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc(keys.id) }, keys.key, data));
  const out = new Uint8Array(1 + 12 + ct.length);
  out[0] = version; out.set(iv, 1); out.set(ct, 13);
  return b64url(out);
}

export async function decryptState(keys, blob) {
  const raw = unb64url(blob);
  const version = raw[0];
  const iv = raw.subarray(1, 13);
  let data = new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: enc(keys.id) }, keys.key, raw.subarray(13)));
  if (version === 2) data = await pipe(data, new DecompressionStream("gzip"));
  else if (version !== 1) throw new Error("Unknown vault format.");
  return normalize(JSON.parse(new TextDecoder().decode(data)));
}

// ---------- the server ----------

export async function fetchVault(keys, base = "") {
  const r = await fetch(base + API + keys.id, { cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`The vault server said ${r.status}.`);
  return r.json();
}

export async function putVault(keys, rev, blob, base = "", keepalive = false) {
  const r = await fetch(base + API + keys.id, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Vault-Key": keys.write },
    body: JSON.stringify({ rev, blob }),
    keepalive
  });
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  return { status: r.status, body };
}

export async function deleteVault(keys, base = "") {
  const r = await fetch(base + API + keys.id, { method: "DELETE", headers: { "X-Vault-Key": keys.write } });
  return r.ok;
}

// JSON with object keys sorted, so two merges that agree compare equal even
// when they built their objects in a different order.
export function canonical(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]))
      : v);
}

// ---------- the device side ----------

const SECRET_KEY = "rut.secret";
const cacheKey = id => `rut.v1.${id}`;

export const device = {
  secret() { try { return localStorage.getItem(SECRET_KEY); } catch { return null; } },
  setSecret(s) { try { localStorage.setItem(SECRET_KEY, s); } catch { /* private mode */ } },
  forget(id) {
    try { localStorage.removeItem(SECRET_KEY); if (id) localStorage.removeItem(cacheKey(id)); } catch { /* ignore */ }
  }
};

// Keeps one state in step between this device and the server.
// onChange(state) runs when a merge brings in another device's changes;
// onStatus(text, kind) reports "synced", "saving", "offline" and errors.
export class Sync {
  constructor(secret, { onChange = () => {}, onStatus = () => {}, base = "" } = {}) {
    this.secret = secret;
    this.base = base;
    this.onChange = onChange;
    this.onStatus = onStatus;
    this.rev = 0;
    this.dirty = false;
    this.state = null;
    this.timer = null;
    this.pushing = null;
    this.again = false;
    this.lastSynced = 0;
  }

  async open() {
    this.keys = await deriveKeys(this.secret);
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey(this.keys.id)) || "null");
      if (cached && cached.state) {
        this.state = normalize(cached.state);
        this.rev = cached.rev || 0;
        this.dirty = !!cached.dirty;
      }
    } catch { /* corrupt cache: the server copy wins */ }
    return this.state;
  }

  writeCache() {
    try {
      localStorage.setItem(cacheKey(this.keys.id), JSON.stringify({ rev: this.rev, dirty: this.dirty, state: this.state }));
    } catch { /* storage full or private mode: the server still has it */ }
  }

  // Fetch the server's copy and fold it in. Returns true if anything changed here.
  async pull() {
    let remote;
    try {
      remote = await fetchVault(this.keys, this.base);
    } catch {
      this.onStatus("Offline. Changes are saved on this device.", "offline");
      return false;
    }
    if (!remote) {
      // Synced before and now gone: deleted from another device. Don't
      // resurrect it from this device's cache.
      if (this.rev > 0) { this.deleted(); return false; }
      if (this.state) { this.dirty = true; this.writeCache(); await this.push(); }
      return false;
    }
    if (remote.rev === this.rev && !this.dirty) { this.status(); return false; }
    const theirs = await decryptState(this.keys, remote.blob);
    const before = canonical(this.state);
    this.state = this.state ? merge(this.state, theirs) : theirs;
    this.rev = remote.rev;
    const now = canonical(this.state);
    const changed = now !== before;
    if (now !== canonical(theirs)) this.dirty = true;
    this.writeCache();
    if (changed) this.onChange(this.state);
    if (this.dirty) await this.push(); else this.status();
    return changed;
  }

  save(state) {
    this.state = state;
    this.dirty = true;
    this.writeCache();
    this.onStatus("Saving…", "saving");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.push(), 700);
  }

  async push(keepalive = false) {
    if (this.pushing) { this.again = true; return this.pushing; }
    this.pushing = (async () => {
      for (let attempt = 0; attempt < 5 && this.dirty; attempt++) {
        let res;
        try {
          const sent = this.state;
          const blob = await encryptState(this.keys, sent);
          res = await putVault(this.keys, this.rev, blob, this.base, keepalive);
          if (res.status === 200) {
            this.rev = res.body.rev;
            if (this.state === sent) this.dirty = false;
            this.writeCache();
            continue;
          }
        } catch {
          this.onStatus("Offline. Changes are saved on this device.", "offline");
          return;
        }
        if (res.status === 409 && res.body && res.body.blob) {
          const theirs = await decryptState(this.keys, res.body.blob);
          this.state = merge(this.state, theirs);
          this.rev = res.body.rev;
          this.writeCache();
          this.onChange(this.state);
          continue;
        }
        if (res.status === 404) { this.deleted(); return; }
        this.onStatus((res.body && res.body.error) || `Couldn't save (${res.status}).`, "error");
        return;
      }
      this.status();
    })();
    try { await this.pushing; } finally {
      this.pushing = null;
      if (this.again) { this.again = false; if (this.dirty) await this.push(); }
    }
  }

  deleted() {
    clearTimeout(this.timer);
    this.dirty = false;
    try { localStorage.removeItem(cacheKey(this.keys.id)); } catch { /* ignore */ }
    this.onStatus("This program was deleted from another device.", "deleted");
  }

  status() {
    if (this.dirty) return this.onStatus("Saving…", "saving");
    this.lastSynced = Date.now();
    this.onStatus("Synced", "synced");
  }

  // Best effort when the page is being hidden or closed.
  flush() {
    if (this.dirty) { clearTimeout(this.timer); this.push(true); }
  }
}
