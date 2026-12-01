// Tests for Rut Breaker (/rut/): the vault API Function, the browser's
// encryption and sync (run under plain node against the Function itself), the
// program's day logic, and the page's fit with the site's CSP.
//
// Run with:  npm test

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { onRequest as rut } from "../functions/api/rut/[[path]].js";
import { createD1 } from "./support/d1-sqlite.js";
import { harness } from "./support/harness.js";
import * as P from "../rut/program.js";
import * as S from "../rut/state.js";
import * as G from "../rut/game.js";
import * as A from "../rut/agenda.js";
import * as W from "../rut/water.js";
import {
  encodeSecret, decodeSecret, normalizeSecret, newSecret, formatSecret,
  deriveKeys, encryptState, decryptState, deleteVault, Sync
} from "../rut/vault.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { section, test, run } = harness();

const env = () => ({ DB: createD1(join(ROOT, "migrations")) });
const ID = "a".repeat(64);
const KEY = "b".repeat(64);
const BLOB = "QUJDREVGR0hJSktMTU5PUA";

async function call(e, method, path, { body, key } = {}) {
  const headers = new Headers();
  if (key) headers.set("X-Vault-Key", key);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const request = new Request(`https://dhole.dev${path}`, {
    method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
  });
  const res = await rut({ request, env: e, params: {}, data: {}, waitUntil() {}, next() {} });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, res };
}

// Lets the browser modules run under node: localStorage, and fetch routed to
// the Function with a shared D1.
function browserShim(e) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  globalThis.fetch = async (url, init = {}) => {
    const { cache, keepalive, ...rest } = init;
    const request = new Request(new URL(url, "https://dhole.dev"), rest);
    return rut({ request, env: e, params: {}, data: {}, waitUntil() {}, next() {} });
  };
  return store;
}

// ---------- the API ----------

section("vault API");

test("a new vault is created with rev 0 and read back", async () => {
  const e = env();
  assert.equal((await call(e, "GET", `/api/rut/vault/${ID}`)).status, 404);
  const put = await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: BLOB }, key: KEY });
  assert.equal(put.status, 200);
  assert.equal(put.json.rev, 1);
  const get = await call(e, "GET", `/api/rut/vault/${ID}`);
  assert.equal(get.status, 200);
  assert.equal(get.json.blob, BLOB);
  assert.equal(get.json.rev, 1);
  assert.equal(get.res.headers.get("Cache-Control"), "no-store");
});

test("the server stores only a hash of the write key", async () => {
  const e = env();
  await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: BLOB }, key: KEY });
  const row = await e.DB.prepare("SELECT * FROM rut_vault WHERE id = ?").bind(ID).first();
  assert.notEqual(row.write_hash, KEY);
  assert.match(row.write_hash, /^[0-9a-f]{64}$/);
});

test("a stale rev gets 409 with the current copy; the right rev advances", async () => {
  const e = env();
  await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: BLOB }, key: KEY });
  const second = BLOB + "AA";
  assert.equal((await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 1, blob: second }, key: KEY })).json.rev, 2);
  const stale = await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 1, blob: BLOB + "BB" }, key: KEY });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.rev, 2);
  assert.equal(stale.json.blob, second);
  const create = await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: BLOB }, key: KEY });
  assert.equal(create.status, 409, "creating over an existing vault is a conflict, not an overwrite");
});

test("writes and deletes need the vault's own write key", async () => {
  const e = env();
  await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: BLOB }, key: KEY });
  assert.equal((await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 1, blob: BLOB } })).status, 401);
  assert.equal((await call(e, "PUT", `/api/rut/vault/${ID}`, { body: { rev: 1, blob: BLOB }, key: "c".repeat(64) })).status, 403);
  assert.equal((await call(e, "DELETE", `/api/rut/vault/${ID}`, { key: "c".repeat(64) })).status, 403);
  assert.equal((await call(e, "GET", `/api/rut/vault/${ID}`)).status, 200, "still there");
  assert.equal((await call(e, "DELETE", `/api/rut/vault/${ID}`, { key: KEY })).status, 200);
  assert.equal((await call(e, "GET", `/api/rut/vault/${ID}`)).status, 404);
});

test("bad ids, bodies, revs and blobs are refused with JSON errors", async () => {
  const e = env();
  const cases = [
    ["GET", "/api/rut/vault/xyz", undefined, 400],
    ["GET", `/api/rut/vault/${"A".repeat(64)}`, undefined, 400],
    ["GET", "/api/rut/other", undefined, 404],
    ["PUT", `/api/rut/vault/${ID}`, "not json", 400],
    ["PUT", `/api/rut/vault/${ID}`, { rev: -1, blob: BLOB }, 400],
    ["PUT", `/api/rut/vault/${ID}`, { rev: 1.5, blob: BLOB }, 400],
    ["PUT", `/api/rut/vault/${ID}`, { rev: 0, blob: "short" }, 400],
    ["PUT", `/api/rut/vault/${ID}`, { rev: 0, blob: BLOB + "+/=" }, 400],
    ["PUT", `/api/rut/vault/${ID}`, { rev: 3, blob: BLOB }, 404],
    ["POST", `/api/rut/vault/${ID}`, { rev: 0, blob: BLOB }, 405]
  ];
  for (const [method, path, body, status] of cases) {
    const r = await call(e, method, path, { body, key: KEY });
    assert.equal(r.status, status, `${method} ${path} ${JSON.stringify(body)}`);
    assert.equal(typeof r.json.error, "string");
  }
});

test("an oversized vault is refused before it's buffered", async () => {
  const r = await call(env(), "PUT", `/api/rut/vault/${ID}`, { body: { rev: 0, blob: "A".repeat(700_000) }, key: KEY });
  assert.equal(r.status, 413);
});

test("503 JSON when the D1 binding is missing or the table isn't migrated", async () => {
  assert.equal((await call({}, "GET", `/api/rut/vault/${ID}`)).status, 503);
  const bare = { DB: { prepare() { throw new Error("D1_ERROR: no such table: rut_vault"); } } };
  for (const method of ["GET", "PUT", "DELETE"]) {
    const r = await call(bare, method, `/api/rut/vault/${ID}`, { body: method === "PUT" ? { rev: 0, blob: BLOB } : undefined, key: KEY });
    assert.equal(r.status, 503, method);
    assert.equal(typeof r.json.error, "string");
  }
});

// ---------- the secret and the crypto ----------

section("vault: secret and encryption");

test("secrets round-trip, and typed codes are forgiving", () => {
  for (let i = 0; i < 50; i++) {
    const s = newSecret();
    assert.match(s, /^[0-9A-HJKMNP-TV-Z]{26}$/);
    assert.equal(encodeSecret(decodeSecret(s)), s);
    assert.equal(normalizeSecret(formatSecret(s).toLowerCase()), s);
    assert.equal(normalizeSecret(`https://dhole.dev/rut/#k=${s}`), s);
  }
  const s = encodeSecret(new Uint8Array(16).fill(0));
  assert.equal(normalizeSecret(s.replace(/0/g, "O")), s, "O reads as zero");
  assert.equal(normalizeSecret("nope"), null);
  assert.equal(normalizeSecret(newSecret().slice(0, 25)), null);
  assert.equal(normalizeSecret(newSecret().slice(0, 25) + "Z"), null, "non-canonical trailing bits");
});

test("keys are deterministic per secret and differ between secrets", async () => {
  const s = newSecret();
  const a = await deriveKeys(s), b = await deriveKeys(s), c = await deriveKeys(newSecret());
  assert.equal(a.id, b.id);
  assert.equal(a.write, b.write);
  assert.notEqual(a.id, c.id);
  assert.notEqual(a.id, a.write);
  assert.match(a.id, /^[0-9a-f]{64}$/);
});

test("state encrypts and decrypts; the blob is unreadable and bound to its vault", async () => {
  const keys = await deriveKeys(newSecret());
  const state = S.emptyState();
  state.profile.dog = "Biscuit";
  state.safety.reason = "a private sentence";
  const blob = await encryptState(keys, state);
  assert.match(blob, /^[A-Za-z0-9_-]+$/);
  assert.ok(!blob.includes("Biscuit"));
  assert.ok(!Buffer.from(blob, "base64url").toString("latin1").includes("private"));
  const back = await decryptState(keys, blob);
  assert.equal(back.profile.dog, "Biscuit");
  assert.equal(back.safety.reason, "a private sentence");
  const other = await deriveKeys(newSecret());
  await assert.rejects(decryptState(other, blob));
  const tampered = blob.slice(0, -2) + (blob.endsWith("A") ? "BA" : "AA");
  await assert.rejects(decryptState(keys, tampered));
});

// ---------- sync between devices ----------

section("vault: two devices, offline edits, one merge");

test("edits made on two devices both survive a conflict", async () => {
  const e = env();
  browserShim(e);
  const secret = newSecret();
  const start = new Date(2026, 11, 1, 12);

  const phone = new Sync(secret);
  await phone.open();
  phone.save(S.emptyState(start));
  await phone.push();
  assert.equal(phone.rev, 1);

  browserShim(e); // a different device: its own storage
  const pc = new Sync(secret);
  await pc.open();
  await pc.pull();
  assert.equal(pc.rev, 1);

  // Both change something without seeing the other's change.
  const key = S.dayKey(start);
  const a = structuredClone(phone.state);
  S.ensureToday(a, start);
  S.setFloor(a, key, "meds", true, "Meds", new Date(start.getTime() + 1000));
  phone.state = a; phone.dirty = true;
  await phone.push();

  const b = structuredClone(pc.state);
  S.ensureToday(b, start);
  S.setFloor(b, key, "out", true, "Out", new Date(start.getTime() + 2000));
  b.safety = { ...b.safety, reason: "written on the PC", u: start.getTime() + 2000 };
  pc.state = b; pc.dirty = true;
  await pc.push(); // 409, merge, push again

  assert.equal(pc.dirty, false);
  assert.ok(S.floorDone(pc.state.days[key], "meds"), "the phone's tick came over");
  assert.ok(S.floorDone(pc.state.days[key], "out"), "the PC's tick stayed");
  await phone.pull();
  assert.ok(S.floorDone(phone.state.days[key], "out"));
  assert.equal(phone.state.safety.reason, "written on the PC");
  assert.equal(phone.rev, pc.rev);
});

test("a device that was offline keeps its changes and pushes them later", async () => {
  const e = env();
  browserShim(e);
  const sync = new Sync(newSecret());
  await sync.open();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  const statuses = [];
  sync.onStatus = (t, k) => statuses.push(k);
  sync.save(S.emptyState());
  await sync.push();
  assert.ok(statuses.includes("offline"));
  assert.equal(sync.dirty, true);
  globalThis.fetch = realFetch;
  await sync.push();
  assert.equal(sync.dirty, false);
  assert.equal(sync.rev, 1);
});

test("a program deleted on one device isn't resurrected by another's cache", async () => {
  const e = env();
  browserShim(e);
  const secret = newSecret();
  const a = new Sync(secret);
  await a.open();
  a.save(S.emptyState());
  await a.push();
  browserShim(e);
  const b = new Sync(secret);
  await b.open();
  await b.pull();
  assert.equal(b.rev, 1);
  assert.ok(await deleteVault(a.keys));
  const statuses = [];
  b.onStatus = (t, k) => statuses.push(k);
  b.state.profile = { ...b.state.profile, name: "edited after the delete", u: Date.now() };
  b.dirty = true;
  await b.pull();
  assert.deepEqual(statuses, ["deleted"]);
  assert.equal((await call(e, "GET", `/api/rut/vault/${a.keys.id}`)).status, 404, "still gone");
});

// ---------- program and state ----------

section("program: content");

test("28 days, each complete, in four contiguous phases", () => {
  assert.equal(P.DAYS.length, P.PROGRAM_DAYS);
  P.DAYS.forEach((d, i) => {
    assert.equal(d.day, i + 1);
    for (const f of ["title", "order", "time", "done", "floor", "why", "kind"]) assert.ok(d[f], `day ${d.day} needs ${f}`);
    if (d.action) assert.ok(d.action in { safety: 1, prescriber: 1, checkin: 1, anchor: 1, worry: 1, compassion: 1, therapist: 1, runway: 1, keepers: 1 }, `day ${d.day}: unknown tool ${d.action}`);
  });
  let next = 1;
  for (const p of P.PHASES) { assert.equal(p.days[0], next); next = p.days[1] + 1; }
  assert.equal(next, P.PROGRAM_DAYS + 1);
  assert.deepEqual(P.DAYS.filter(d => d.action === "checkin").map(d => d.day), [7, 14, 21, 28]);
});

test("filled cards never show a placeholder, with or without a dog", () => {
  for (const profile of [{}, { dog: "Biscuit", name: "Sam", meds: "x", anchor: "09:30" }]) {
    for (let d = 1; d <= P.PROGRAM_DAYS + 20; d++) {
      const c = P.cardFor(d, profile);
      for (const f of ["title", "order", "time", "done", "floor", "why"]) {
        assert.ok(!/[{}]/.test(c[f]), `day ${d} ${f}: ${c[f]}`);
        if (!profile.dog) assert.ok(!/the dog/.test(c[f]), `day ${d} ${f} mentions a dog nobody has: ${c[f]}`);
      }
    }
    for (const b of P.BANK) assert.ok(!/[{}]/.test(P.cardFor(5, profile, b.id).order));
    for (const f of P.floorFor(30, profile)) assert.ok(!/[{}]/.test(f.label + f.tip), f.label);
  }
});

test("a floor day keeps only the core items", () => {
  const all = P.floorFor(10, { meds: "x", dog: "B", anchor: "09:00" });
  const core = P.floorFor(10, { meds: "x", dog: "B", anchor: "09:00" }, true);
  assert.ok(all.length > core.length);
  assert.deepEqual(core.map(f => f.id), ["meds", "food", "out"]);
  assert.ok(!P.floorFor(1, {}).some(f => f.id === "meds"), "no meds row without meds");
});

test("after day 28 the order rotates through the keepers", () => {
  const profile = { keepers: [3, 11, 7] }; // 7 is a check-in: never rotated in
  const titles = [29, 30, 31, 32].map(d => P.cardFor(d, profile).title);
  assert.deepEqual(titles, [P.DAYS[2].title, P.DAYS[10].title, P.DAYS[2].title, P.DAYS[10].title]);
  assert.equal(P.cardFor(29, {}).title, P.BANK[0].title);
});

test("PHQ-9 and GAD-7 have their standard lengths and bands", () => {
  assert.equal(P.PHQ9.length, 9);
  assert.equal(P.GAD7.length, 7);
  assert.equal(P.phqBand(13), "moderate");
  assert.equal(P.phqBand(20), "severe");
  assert.equal(P.gadBand(16), "severe");
  assert.equal(P.gadBand(4), "minimal");
});

section("state: days, the program pointer, merges");

test("a day rolls over at 4 AM, not midnight", () => {
  assert.equal(S.dayKey(new Date(2026, 11, 2, 2, 30)), "2026-12-01");
  assert.equal(S.dayKey(new Date(2026, 11, 2, 4, 0)), "2026-12-02");
});

test("one program day per calendar day, and missed days are absorbed", () => {
  const s = S.emptyState(new Date(2026, 11, 1, 10));
  const d1 = new Date(2026, 11, 1, 10);
  assert.equal(S.ensureToday(s, d1).day.pday, 1);
  S.resolve(s, 1, "done", S.dayKey(d1), d1);
  assert.equal(S.ensureToday(s, d1).day.pday, 1, "doing today's order doesn't serve tomorrow's today");
  const d2 = new Date(2026, 11, 2, 10);
  assert.equal(S.ensureToday(s, d2).day.pday, 2);
  // Three days away without resolving day 2: it's still day 2 on return.
  const d5 = new Date(2026, 11, 5, 10);
  assert.equal(S.ensureToday(s, d5).day.pday, 2);
  assert.equal(S.lastOpenBefore(s, S.dayKey(d5)), "2026-12-02");
});

test("skips and floors count as showing up; done is never downgraded", () => {
  const s = S.emptyState();
  S.resolve(s, 1, "skip", "2026-12-01");
  S.resolve(s, 2, "floor", "2026-12-02");
  assert.equal(S.nextPday(s), 3);
  S.resolve(s, 3, "done", "2026-12-03");
  S.resolve(s, 3, "skip", "2026-12-03");
  assert.equal(S.resolution(s, 3).how, "done");
});

test("carried orders stay open until done, three at most", () => {
  const s = S.emptyState();
  S.resolve(s, 1, "skip", "k");
  S.resolve(s, 2, "floor", "k");
  assert.deepEqual(S.stillOpen(s, 3).map(d => d.day), [1, 2]);
  S.resolve(s, 2, "done", "k");
  assert.deepEqual(S.stillOpen(s, 3).map(d => d.day), [1]);
  assert.deepEqual(S.stillOpen(s, 25).map(d => d.day), [1, 16, 20]);
});

test("an undo on one device beats the older done from another", () => {
  const t = 1_000_000;
  const a = S.emptyState(new Date(t));
  S.resolve(a, 1, "done", "k", new Date(t + 1));
  const b = structuredClone(a);
  S.unresolve(b, 1, new Date(t + 2));
  assert.equal(S.resolution(S.merge(a, b), 1), null);
  assert.equal(S.resolution(S.merge(b, a), 1), null);
});

test("merges keep the newer record per id and per floor item, tombstones included", () => {
  const t = 2_000_000;
  const a = S.emptyState(new Date(t));
  const b = structuredClone(a);
  a.days.k = { u: t + 5, r: 1, pday: 1, mood: 2, f: { meds: { v: true, u: t + 5 } } };
  b.days.k = { u: t + 6, r: 1, pday: 1, mood: 4, f: { out: { v: true, u: t + 6 } } };
  a.log.x = { u: t + 1, text: "kept", del: false };
  b.log.x = { u: t + 9, text: "kept", del: true };
  const m = S.merge(a, b);
  assert.equal(m.days.k.mood, 4);
  assert.ok(S.floorDone(m.days.k, "meds") && S.floorDone(m.days.k, "out"));
  assert.equal(m.log.x.del, true);
  assert.deepEqual(S.merge(a, b), S.merge(b, a));
});

test("the anchor suggestion treats 1 AM as late, not early", () => {
  const s = S.emptyState();
  for (const [k, w] of [["2026-12-01", "23:30"], ["2026-12-02", "01:00"], ["2026-12-03", "00:30"]]) {
    s.days[k] = { u: 1, r: 1, pday: 1, wake: w };
  }
  assert.equal(S.suggestAnchor(s), "00:30");
  assert.ok(S.nearAnchor("23:45", "00:30"));
  assert.ok(!S.nearAnchor("11:00", "00:30"));
});

test("check-in flags: item 9 always surfaces the plan; big moves are called out", () => {
  const phq = (n9, rest) => [rest, rest, rest, rest, rest, rest, rest, rest, n9];
  const gad = [0, 0, 0, 0, 0, 0, 0];
  let f = S.checkFlags({ phq: phq(1, 1), gad });
  assert.ok(f.safety && !f.urgent);
  f = S.checkFlags({ phq: phq(2, 1), gad });
  assert.ok(f.urgent);
  f = S.checkFlags({ phq: phq(0, 2), gad }, { phq: phq(0, 1), gad });
  assert.ok(f.worse && f.callPrescriber);
  f = S.checkFlags({ phq: phq(0, 0), gad }, { phq: phq(0, 1), gad });
  assert.ok(f.better && !f.safety);
});

// ---------- the game layer ----------

section("game: skills, finds, themes");

test("levels climb with XP, early ones fast, and never step backwards", () => {
  assert.equal(G.levelFor(0), 1);
  assert.equal(G.xpForLevel(1), 0);
  let prev = 0;
  for (let l = 2; l < 60; l++) {
    const need = G.xpForLevel(l);
    assert.ok(need > prev, `level ${l}`);
    assert.equal(G.levelFor(need), l);
    assert.equal(G.levelFor(need - 1), l - 1);
    prev = need;
  }
  assert.ok(G.xpForLevel(2) <= G.XP.order, "one order levels a fresh skill");
});

test("XP comes from the log: deletions (undo, unticks) take it back exactly", () => {
  const s = S.emptyState();
  S.ensureToday(s, new Date(2026, 11, 1, 10));
  S.setFloor(s, "2026-12-01", "meds", true, "Meds", new Date(), { sk: "upkeep", xp: 10 });
  S.addLog(s, "2026-12-01", "order", "x", "o:1:1", new Date(), { sk: "nerve", xp: 250 });
  let lv = G.levels(s);
  assert.equal(lv.skills.upkeep.xp, 10);
  assert.equal(lv.skills.nerve.xp, 250);
  assert.equal(lv.xp, 260);
  S.setFloor(s, "2026-12-01", "meds", false, "Meds", new Date(), { sk: "upkeep", xp: 10 });
  s.log["o:1:1"].del = true;
  lv = G.levels(s);
  assert.equal(lv.xp, 0);
  assert.equal(lv.total, G.SKILLS.length);
  // Re-ticking the same item reuses its id: no double XP.
  S.setFloor(s, "2026-12-01", "meds", true, "Meds", new Date(), { sk: "upkeep", xp: 10 });
  S.setFloor(s, "2026-12-01", "meds", true, "Meds", new Date(), { sk: "upkeep", xp: 10 });
  assert.equal(G.levels(s).skills.upkeep.xp, 10);
});

test("every order trains a real skill, and every floor item has XP", () => {
  for (let d = 1; d <= P.PROGRAM_DAYS; d++) assert.ok(G.SKILL[G.skillOfCard(P.cardFor(d, {}))], `day ${d}`);
  for (const b of P.BANK) assert.ok(G.SKILL[G.skillOfCard(b)], b.id);
  for (const f of P.FLOOR) {
    assert.ok(G.SKILL[G.FLOOR_SKILL[f.id]], f.id);
    assert.ok(G.XP.floor[f.id] > 0, f.id);
  }
});

test("finds respect the rarity floor and the bad-luck guarantee", () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rank = { common: 0, uncommon: 1, rare: 2, legendary: 3 };
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const f = G.rollFind(rand, { minRarity: "rare" });
    assert.ok(rank[f.rarity] >= 2);
    seen.add(G.rollFind(rand).rarity);
  }
  assert.deepEqual([...seen].sort(), ["common", "legendary", "rare", "uncommon"]);
  assert.equal(G.rollFind(rand, { pity: G.PITY - 1 }).rarity, "legendary");
  const s = S.emptyState();
  for (let i = 0; i < 5; i++) s.loot[`d:${i}`] = { u: i, at: `2026-12-0${i + 1}`, item: "sock" };
  s.loot["d:x"] = { u: 9, at: "2026-12-09", item: null };
  assert.equal(G.sinceLegendary(s), 5);
  s.loot["d:9"] = { u: 10, at: "2026-12-10", item: "paw" };
  assert.equal(G.sinceLegendary(s), 0);
  assert.deepEqual(G.collection(s).counts, { sock: 5, paw: 1 });
});

test("finds and themes are complete and placeholder-free", () => {
  const ids = new Set();
  for (const l of G.LOOT) {
    assert.ok(!ids.has(l.id), `duplicate ${l.id}`); ids.add(l.id);
    assert.ok(G.RARITIES.some(r => r.id === l.rarity), l.id);
    for (const profile of [{}, { dog: "Biscuit" }]) assert.ok(!/[{}]/.test(P.fill(l.flavor, profile)), l.id);
  }
  for (const r of G.RARITIES) assert.ok(G.LOOT.some(l => l.rarity === r.id), `no ${r.id} finds`);
  assert.equal(G.THEMES[0].need, 0);
  const css = readFileSync(join(ROOT, "rut/rut.css"), "utf8");
  for (const t of G.THEMES.slice(1)) assert.ok(css.includes(`[data-theme="${t.id}"]`), `${t.id} has no palette`);
  assert.equal(G.nextUnlock(0).id, G.THEMES[1].id);
  assert.equal(G.nextUnlock(1000), null);
});

test("a person's own orders show up in swaps and the rotation; thumbs-down ones never do", () => {
  const profile = { custom: [
    { id: "mine-a", kind: "outside", skill: "roam", title: "My walk", order: "Walk {dog}.", time: "10 min", done: "d", floor: "f", why: "w" },
    { id: "mine-b", kind: "outside", title: "My other walk", order: "Walk.", time: "10 min", done: "d", floor: "f", why: "w" }
  ], dog: "Biscuit" };
  const d3 = P.cardFor(3, profile);
  const swaps = P.swapsFor(d3, [], profile);
  assert.equal(swaps[0].id, "mine-a", "own orders first");
  assert.equal(P.cardFor(3, profile, "mine-a").order, "Walk Biscuit.");
  assert.equal(P.cardFor(3, profile, "mine-a").skill, "roam");
  assert.equal(P.cardKey(P.cardFor(3, profile, "mine-a")), "b:mine-a");
  assert.equal(P.cardKey(d3), "d3");
  const ratings = { "b:mine-a": { u: 1, v: -1 } };
  assert.ok(!P.swapsFor(d3, [], profile, ratings).some(b => b.id === "mine-a"));
  const rotation = Array.from({ length: 30 }, (_, i) => P.cardFor(29 + i, profile, null, ratings).title);
  assert.ok(rotation.includes("My other walk"));
  assert.ok(!rotation.includes("My walk"));
});

section("doing more in a day");

test("getting ahead: only after today's order, once a day, never a weekly check-in", () => {
  const s = S.emptyState(new Date(2026, 11, 1, 10));
  const d1 = new Date(2026, 11, 1, 10);
  const { key, day } = S.ensureToday(s, d1);
  assert.equal(S.aheadPday(s, day), null, "today's order first");
  S.resolve(s, 1, "done", key, d1);
  assert.equal(S.aheadPday(s, day), 2);
  day.ahead = 2;
  assert.equal(S.aheadPday(s, day), null, "once a day");
  S.resolve(s, 2, "done", key, d1);
  // Tomorrow serves day 3, not day 2 again.
  assert.equal(S.ensureToday(s, new Date(2026, 11, 2, 10)).day.pday, 3);
  // Day 7 is a check-in: it isn't pulled forward.
  for (let d = 3; d <= 6; d++) S.resolve(s, d, "done", key, d1);
  assert.equal(S.aheadPday(s, { pday: 6 }), null);
  // An ahead order left undone just becomes the next day's order.
  const t = S.emptyState(d1);
  const td = S.ensureToday(t, d1).day;
  S.resolve(t, 1, "done", S.dayKey(d1), d1);
  td.ahead = S.aheadPday(t, td);
  assert.equal(S.ensureToday(t, new Date(2026, 11, 2, 10)).day.pday, 2);
});

test("side quests: stable per seed, varied, own orders favoured, never thumbs-down or already done", () => {
  const profile = { custom: [
    { id: "mine-a", kind: "people", title: "A", order: "a", time: "5 min", done: "d", floor: "f", why: "w" },
    { id: "mine-b", kind: "pleasure", title: "B", order: "b", time: "5 min", done: "d", floor: "f", why: "w" }
  ] };
  const a = P.sideQuests(profile, {}, [], 42).map(b => b.id);
  assert.deepEqual(P.sideQuests(profile, {}, [], 42).map(b => b.id), a, "same seed, same picks");
  assert.equal(a.length, 3);
  assert.equal(new Set(P.sideQuests(profile, {}, [], 42).map(b => b.kind)).size, 3, "three different kinds");
  let own = 0;
  for (let seed = 1; seed <= 200; seed++) own += P.sideQuests(profile, {}, [], seed).filter(b => b.id.startsWith("mine-")).length;
  assert.ok(own / 200 > 0.8, `own orders should usually feature (${own / 200} per draw)`);
  for (let seed = 1; seed <= 50; seed++) {
    const ids = P.sideQuests(profile, { "b:mine-a": { u: 1, v: -1 } }, ["mine-b"], seed).map(b => b.id);
    assert.ok(!ids.includes("mine-a") && !ids.includes("mine-b"));
    assert.ok(P.sideQuests(profile, {}, [], seed).every(b => !b.action), "no tool-bound orders as side quests");
  }
});

section("agenda and focus timer");

test("durations in the shapes people and Claude write them", () => {
  const cases = { "25m": 25, "25 min": 25, "45 minutes": 45, "1h": 60, "1.5h": 90, "1h30m": 90, "1 h 30 min": 90, "2 hrs": 120,
    "no time here": null, "3 monitors to set up": null, "5 more emails": null };
  for (const [text, mins] of Object.entries(cases)) assert.equal(A.parseDuration(text), mins, text);
});

test("a pasted plan becomes tasks with times; bullets, numbers and headings are dropped", () => {
  const plan = [
    "Here's your plan:",
    "",
    "## Today",
    "25m Answer the two urgent emails",
    "- 45 min: Finish the quote for the client",
    "2. Walk the dog (20m)",
    "* [ ] Lunch — 30 minutes",
    "**1h30m Deep work on the report**",
    "Call the pharmacy",
    "---"
  ].join("\n");
  assert.deepEqual(A.parsePlan(plan), [
    { title: "Answer the two urgent emails", mins: 25 },
    { title: "Finish the quote for the client", mins: 45 },
    { title: "Walk the dog", mins: 20 },
    { title: "Lunch", mins: 30 },
    { title: "Deep work on the report", mins: 90 },
    { title: "Call the pharmacy", mins: 25 }
  ]);
  assert.deepEqual(A.parsePlan("1m tiny\n999h huge").map(i => i.mins), [5, 240], "estimates are clamped");
  assert.equal(A.parsePlan(Array.from({ length: 40 }, (_, i) => `task ${i}`).join("\n")).length, 25);
});

test("the Claude prompt carries the dump and context, and asks for the pasteable format", () => {
  const p = A.claudePrompt({ dump: "emails\n\n  quote  \nlaundry", dayType: "off", hours: "4", mood: 2, anx: 4, order: { title: "One ping", time: "2 min" } });
  for (const s of ["- emails", "- quote", "- laundry", "a day off", "about 4 hours", "heavy, very anxious", "One ping (2 min)", "25m First task"]) {
    assert.ok(p.includes(s), `prompt should include ${JSON.stringify(s)}`);
  }
  assert.ok(A.claudeUrl(p).startsWith("https://claude.ai/new?q="));
  assert.equal(decodeURIComponent(A.claudeUrl(p).split("?q=")[1]), p);
  assert.equal(A.claudeUrl("x".repeat(7000)), "https://claude.ai/new", "long prompts go by clipboard");
  assert.deepEqual(A.parsePlan(p.split("\n").slice(-2).join("\n")), [{ title: "First task", mins: 25 }, { title: "Second task", mins: 45 }]);
});

test("focus blocks fit the estimate; every fourth break is long", () => {
  assert.equal(A.nextBlockMins({ mins: 45, spent: 0 }), 25);
  assert.equal(A.nextBlockMins({ mins: 45, spent: 25 }), 20);
  assert.equal(A.nextBlockMins({ mins: 15 }), 15);
  assert.equal(A.nextBlockMins({ mins: 30, spent: 28 }), 5);
  assert.equal(A.nextBlockMins({ mins: 30, spent: 40 }), 25, "past the estimate: a full block");
  assert.deepEqual([1, 2, 3, 4, 5, 8].map(A.breakMins), [5, 5, 5, 15, 5, 15]);
  assert.equal(A.fmtMins(90), "1h 30m");
  assert.equal(A.fmtMins(120), "2h");
  assert.equal(A.fmtMins(25), "25m");
});

test("items list in order; unfinished ones from the last agenda day can be carried once", () => {
  const s = S.emptyState();
  s.agenda = {
    a: { u: 1, key: "2026-12-01", title: "A", mins: 25, ord: 1, done: false },
    b: { u: 1, key: "2026-12-01", title: "B", mins: 25, ord: 0, done: true },
    c: { u: 1, key: "2026-12-01", title: "C", mins: 25, ord: 2, del: true },
    d: { u: 1, key: "2026-11-28", title: "D", mins: 25, ord: 0 },
    e: { u: 1, key: "2026-12-03", title: "E", mins: 25, ord: 0 }
  };
  assert.deepEqual(A.itemsFor(s, "2026-12-01").map(i => i.id), ["b", "a"]);
  const c = A.carryable(s, "2026-12-03");
  assert.equal(c.from, "2026-12-01");
  assert.deepEqual(c.items.map(i => i.id), ["a"]);
  s.agenda.a.carried = true;
  assert.deepEqual(A.carryable(s, "2026-12-03").items, []);
  const merged = S.merge(s, { ...S.emptyState(), agenda: { a: { ...s.agenda.a, done: true, u: 5 } } });
  assert.equal(merged.agenda.a.done, true, "agenda items merge per item");
});

section("water");

test("settings: sensible defaults per unit, the goal never below the minimum", () => {
  assert.deepEqual(W.settings({}).sizes, [8, 16, 24]);
  assert.equal(W.settings({}).min, 64);
  assert.equal(W.settings({ water: { unit: "ml" } }).goal, 3000);
  const s = W.settings({ water: { unit: "oz", min: 80, goal: 50, sizes: [12, "x", -3, 32] } });
  assert.equal(s.goal, 80, "goal is raised to the minimum");
  assert.deepEqual(s.sizes, [12, 32]);
});

test("pace runs from waking: half the minimum six hours in, nothing before waking, late risers counted right", () => {
  const at = (h, m = 0) => new Date(2026, 11, 1, h, m);
  assert.deepEqual(W.pace({ total: 16, min: 64, wake: "09:00", now: at(15) }), { expected: 32, behind: 16, elapsed: 360 });
  assert.equal(W.pace({ total: 0, min: 64, wake: "09:00", now: at(8) }).behind, 0, "before waking");
  assert.equal(W.pace({ total: 0, min: 64, wake: "09:00", now: at(23) }).expected, 64, "capped at the minimum");
  const late = W.pace({ total: 0, min: 64, wake: "13:00", now: new Date(2026, 11, 2, 1, 0) });
  assert.equal(late.elapsed, 720, "1 AM is 12 hours after a 1 PM wake-up, not before it");
  assert.equal(W.pace({ total: 0, min: 64, wake: "01:30", now: at(2, 30) }).elapsed, 60, "a 1:30 AM wake-up still counts from then");
});

test("nudges only when behind, under the minimum, and nothing logged for an hour", () => {
  const s = W.settings({});
  const t = new Date(2026, 11, 1, 15);
  assert.ok(W.needsNudge({ had: 0, s, p: { behind: 32 }, lastAt: null, now: t }));
  assert.ok(!W.needsNudge({ had: 0, s, p: { behind: 4 }, lastAt: null, now: t }), "less than a glass behind");
  assert.ok(!W.needsNudge({ had: 64, s, p: { behind: 10 }, lastAt: null, now: t }), "minimum done");
  assert.ok(!W.needsNudge({ had: 8, s, p: { behind: 24 }, lastAt: new Date(2026, 11, 1, 14, 30).toISOString(), now: t }), "drank 30 min ago");
  assert.equal(W.catchUp(s, 12), 16);
  assert.equal(W.catchUp(s, 100), 24);
});

test("totals skip undone drinks and merge per drink across devices", () => {
  const a = S.emptyState();
  a.water = { x: { u: 1, key: "k", at: "2026-12-01T15:00:00Z", amt: 16 }, y: { u: 1, key: "k", at: "2026-12-01T16:00:00Z", amt: 8, del: true } };
  const b = { ...S.emptyState(), water: { z: { u: 2, key: "k", at: "2026-12-01T17:00:00Z", amt: 24 } } };
  assert.equal(W.total(a, "k"), 16);
  assert.equal(W.total(S.merge(a, b), "k"), 40);
  assert.deepEqual(W.drinks(S.merge(a, b), "k").map(d => d.id), ["x", "z"]);
});

test("calendar water reminders fall between the first move and closing the day", () => {
  assert.deepEqual(W.reminderTimes("10:00", "21:30", 2), ["11:00", "13:00", "15:00", "17:00", "19:00"]);
  assert.deepEqual(W.reminderTimes("10:00", "21:30", 3), ["11:00", "14:00", "17:00", "20:00"]);
  assert.deepEqual(W.reminderTimes("20:00", "21:00", 1), []);
});

// ---------- the page ----------

section("page: CSP and files");

test("the page has no inline script, and everything it loads exists", () => {
  const html = readFileSync(join(ROOT, "rut/index.html"), "utf8");
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.match(m[1], /\bsrc="/, "inline <script> would be blocked by the CSP");
    assert.equal(m[2].trim(), "");
  }
  assert.ok(!/\son[a-z]+=/i.test(html), "no inline event handlers");
  assert.match(html, /noindex/);
  for (const m of html.matchAll(/(?:src|href)="(\/rut\/[^"]+)"/g)) {
    assert.ok(existsSync(join(ROOT, m[1])), `${m[1]} is missing`);
  }
});

test("the service worker's shell and the manifest's icons exist", () => {
  const sw = readFileSync(join(ROOT, "rut/sw.js"), "utf8");
  const shell = JSON.parse(/const SHELL = (\[[\s\S]*?\]);/.exec(sw)[1].replace(/,\s*\]/, "]"));
  for (const p of shell) assert.ok(existsSync(join(ROOT, p === "/rut/" ? "rut/index.html" : p)), p);
  const manifest = JSON.parse(readFileSync(join(ROOT, "rut/manifest.webmanifest"), "utf8"));
  for (const i of manifest.icons) assert.ok(existsSync(join(ROOT, i.src)), i.src);
  // No start_url on purpose: an iPhone home-screen icon then keeps the page's
  // URL, private link included. Adding one would sign home-screen installs out.
  assert.ok(!("start_url" in manifest));
});

test("_headers keeps /rut/ out of search without touching the CSP", () => {
  const headers = readFileSync(join(ROOT, "_headers"), "utf8").replace(/\r\n/g, "\n");
  const block = /^\/rut\/\*\n((?:[ \t]+.*\n?)*)/m.exec(headers);
  assert.ok(block, "no /rut/* rule");
  assert.match(block[1], /X-Robots-Tag: noindex/);
  assert.ok(!/Content-Security-Policy/i.test(block[1]));
});

await run();
