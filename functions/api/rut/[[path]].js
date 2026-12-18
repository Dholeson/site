// /api/rut/* — the sync vault behind Rut Breaker (/rut/), so one person's
// program follows them between phone, laptop and PC.
//
//   GET    /api/rut/vault/<id>   200 { rev, blob, updatedAt }   | 404
//   PUT    /api/rut/vault/<id>   body { rev, blob }, header X-Vault-Key
//                                200 { rev, updatedAt }
//                                409 { error, rev, blob, updatedAt } (someone else wrote first)
//   DELETE /api/rut/vault/<id>   header X-Vault-Key            200 { deleted: true }
//
// The browser derives three values from one secret that never reaches this
// server (it lives in the page's URL fragment and in the device's storage):
// the vault id, a write key, and an AES-GCM key. `blob` is base64url AES-GCM
// ciphertext, so this Function stores data it cannot read.
//
// The SHA-256 of the write key is stored on a vault's first write, and every
// later write or delete must present the key itself. Ids appear in request
// logs; knowing one is enough to fetch ciphertext, never to change or erase it.
//
// `rev` is optimistic concurrency. A PUT names the rev it was based on (0 for
// a vault that doesn't exist yet). If another device wrote in between, the
// PUT gets 409 with the current copy; the browser merges and retries.
//
// Every error is JSON { error: "<a sentence>" }. Responses are never cached.

import {
  json, methodNotAllowed, readBody, parseJson, timingSafeEqualBytes, sha256Hex, utf8
} from "../../../lib/http.js";

const HEX64 = /^[0-9a-f]{64}$/;
const BLOB = /^[A-Za-z0-9_-]+$/;
const MIN_BLOB = 16;
const MAX_BLOB = 600_000;
const MAX_BODY = MAX_BLOB + 1024;

const nowIso = () => new Date().toISOString();

async function writeHash(key) {
  return sha256Hex(utf8(`rut-write:${key}`));
}

function current(row) {
  return { rev: row.rev, blob: row.blob, updatedAt: row.updated_at };
}

async function getRow(db, id) {
  return db.prepare("SELECT id, write_hash, rev, blob, updated_at FROM rut_vault WHERE id = ?")
    .bind(id).first();
}

// null when the caller holds the vault's write key, else the Response to send.
async function checkKey(request, row) {
  const key = (request.headers.get("X-Vault-Key") || "").trim().toLowerCase();
  if (!HEX64.test(key)) {
    return json({ error: "Missing the vault's write key." }, 401);
  }
  const ok = timingSafeEqualBytes(utf8(await writeHash(key)), utf8(row.write_hash));
  return ok ? null : json({ error: "That write key doesn't open this vault." }, 403);
}

async function put(request, db, id) {
  const read = await readBody(request, MAX_BODY);
  if (read.tooLarge) return json({ error: "The vault is too large to store." }, 413);
  const body = parseJson(read.bytes);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Send JSON { rev, blob }." }, 400);
  }
  const { rev, blob } = body;
  if (!Number.isSafeInteger(rev) || rev < 0) {
    return json({ error: "rev must be the whole number the update was based on (0 for a new vault)." }, 400);
  }
  if (typeof blob !== "string" || blob.length < MIN_BLOB || blob.length > MAX_BLOB || !BLOB.test(blob)) {
    return json({ error: "blob must be base64url ciphertext." }, 400);
  }

  const key = (request.headers.get("X-Vault-Key") || "").trim().toLowerCase();
  if (!HEX64.test(key)) return json({ error: "Missing the vault's write key." }, 401);

  const row = await getRow(db, id);
  const at = nowIso();

  if (!row) {
    if (rev !== 0) return json({ error: "This vault doesn't exist (yet). Create it with rev 0." }, 404);
    const r = await db.prepare(
      "INSERT INTO rut_vault (id, write_hash, rev, blob, updated_at) VALUES (?, ?, 1, ?, ?) ON CONFLICT(id) DO NOTHING"
    ).bind(id, await writeHash(key), blob, at).run();
    if (r.meta.changes === 1) return json({ rev: 1, updatedAt: at });
    // Another device created it in the meantime.
    const now = await getRow(db, id);
    return json({ error: "Another device wrote first.", ...current(now) }, 409);
  }

  const denied = await checkKey(request, row);
  if (denied) return denied;

  if (row.rev !== rev) {
    return json({ error: "Another device wrote first.", ...current(row) }, 409);
  }
  const r = await db.prepare(
    "UPDATE rut_vault SET rev = rev + 1, blob = ?, updated_at = ? WHERE id = ? AND rev = ?"
  ).bind(blob, at, id, rev).run();
  if (r.meta.changes === 1) return json({ rev: rev + 1, updatedAt: at });
  const now = await getRow(db, id);
  return json({ error: "Another device wrote first.", ...current(now) }, 409);
}

// A thrown error would make Pages fall back to the static 404 page, which the
// browser can't read. Database errors (for example the table not yet
// migrated) come back as JSON 503 instead; the app keeps working on the
// device and retries.
export async function onRequest(context) {
  try {
    return await handle(context);
  } catch (err) {
    console.error("rut vault:", err && err.message);
    return json({ error: "The vault store isn't available right now. Your changes are safe on this device." }, 503);
  }
}

async function handle({ request, env }) {
  const db = env.DB;
  if (!db) return json({ error: "The vault database (D1 binding DB) is not configured." }, 503);

  const parts = new URL(request.url).pathname.split("/").filter(Boolean); // api, rut, vault, <id>
  if (parts.length !== 4 || parts[2] !== "vault") return json({ error: "Not found." }, 404);
  const id = parts[3];
  if (!HEX64.test(id)) return json({ error: "A vault id is 64 lower-case hex characters." }, 400);

  switch (request.method) {
    case "GET": {
      const row = await getRow(db, id);
      return row ? json(current(row)) : json({ error: "No vault with that id." }, 404);
    }
    case "PUT":
      return put(request, db, id);
    case "DELETE": {
      const row = await getRow(db, id);
      if (!row) return json({ deleted: true });
      const denied = await checkKey(request, row);
      if (denied) return denied;
      await db.prepare("DELETE FROM rut_vault WHERE id = ?").bind(id).run();
      return json({ deleted: true });
    }
    default:
      return methodNotAllowed(["GET", "PUT", "DELETE"]);
  }
}
