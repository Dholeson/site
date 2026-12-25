#!/usr/bin/env node
// 8192 Tokens: count and seal editions. Rules: 8192/RULES.md.
//
//   node scripts/8192.mjs count 8192/001-slug        report only, writes nothing
//   node scripts/8192.mjs seal  8192/001-slug [--date YYYY-MM-DD]
//                                                    (again, to patch the newest one)
//   node scripts/8192.mjs check                      verify every sealed edition
//
// Counting uses o200k_base (gpt-tokenizer). Claude's own tokenizer can't be
// run offline, so the series uses this one, the same way, every time.
//
// What an edition costs ("own"): every file in its folder, plus every kit
// module it introduces. A kit module that is a new version of an earlier one
// (name@2 after name@1) costs only the tokens on lines the earlier version
// doesn't have. Kit modules it merely uses are "inherited": shown, not charged.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encode, decode } from "gpt-tokenizer/encoding/o200k_base";

export const BUDGET = 8192;
export const COUNTER = "o200k_base";
const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TEXT = /\.(html|js|mjs|css|svg|json|txt|md)$/i;
const EDITION_DIR = /^(\d{3}|k\d{2})-[a-z0-9-]+$/;
const KIT_REF = /(?:\/8192\/kit\/|\.\.\/kit\/|\.\/)([a-z0-9-]+@\d+)\.js/g;

export function rulesVersion(root) {
  const m = readFileSync(join(root, "8192/RULES.md"), "utf8").match(/^Rules version: (\d+)$/m);
  if (!m) throw new Error("8192/RULES.md has no 'Rules version: N' line");
  return Number(m[1]);
}

const sha256 = s => createHash("sha256").update(s).digest("hex");
const readJSON = (p, fallback) => existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback;
const writeJSON = (p, v) => writeFileSync(p, JSON.stringify(v, null, 1) + "\n");

// Token lengths in UTF-16 units, so a browser can slice the source with them.
// A token that ends inside a multi-byte character is merged with the next.
export function tokenLengths(text) {
  const ids = encode(text);
  const lengths = [];
  let group = [];
  for (const id of ids) {
    group.push(id);
    const s = decode(group);
    if (!s.includes("\uFFFD") || text.slice(lengths.reduce((a, b) => a + b, 0)).startsWith(s)) {
      lengths.push(s.length);
      group = [];
    }
  }
  if (group.length) lengths.push(decode(group).length);
  return { count: ids.length, lengths };
}

export const countTokens = text => encode(text).length;

// Tokens on lines of `next` that `prev` doesn't have (a multiset line diff).
export function diffCost(prev, next) {
  const pool = new Map();
  for (const l of prev.split("\n")) pool.set(l, (pool.get(l) || 0) + 1);
  const added = [];
  for (const l of next.split("\n")) {
    const n = pool.get(l) || 0;
    if (n > 0) pool.set(l, n - 1); else added.push(l);
  }
  return added.length ? countTokens(added.join("\n")) : 0;
}

// Every file in an edition, except its own root tokens.json (the seal).
// A tokens.json anywhere deeper is ordinary source and counts.
function listFiles(dir, top = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, top));
    else if (!(dir === top && name === "tokens.json")) out.push(p);
  }
  return out;
}

function kitRefs(text) {
  return [...new Set([...text.matchAll(KIT_REF)].map(m => m[1]))];
}

function meta(html) {
  const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "";
  const blurb = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1] || "";
  return { title: title.trim(), blurb: blurb.trim() };
}

// Every kit module reachable from `names`, following kit-to-kit imports.
function closure(root, names) {
  const seen = new Set(), stack = [...names];
  while (stack.length) {
    const n = stack.pop();
    if (seen.has(n)) continue;
    const p = join(root, "8192/kit", `${n}.js`);
    if (!existsSync(p)) throw new Error(`kit module ${n} not found at 8192/kit/${n}.js`);
    seen.add(n);
    stack.push(...kitRefs(readFileSync(p, "utf8")).filter(r => r !== n));
  }
  return [...seen].sort();
}

export function measure(root, dirArg) {
  const dir = resolve(root, dirArg);
  const id = basename(dir);
  if (!EDITION_DIR.test(id)) throw new Error(`folder must be named 001-slug (edition) or k01-slug (kit drop), not ${id}`);
  const kit = readJSON(join(root, "8192/kit/kit.json"), {});
  const files = [], refs = [];
  for (const p of listFiles(dir)) {
    const rel = relative(dir, p);
    if (!TEXT.test(p)) throw new Error(`${id}/${rel}: only text files count, and only text files are allowed`);
    const text = readFileSync(p, "utf8");
    if (/\.html$/i.test(p) && /<script(?![^>]*\bsrc=)(?![^>]*type="application\/json")[^>]*>/i.test(text))
      throw new Error(`${id}/${rel}: inline <script> is blocked by the site's CSP; load a .js file instead`);
    const { count, lengths } = tokenLengths(text);
    files.push({ path: rel, sha256: sha256(text), tokens: count, lengths });
    refs.push(...kitRefs(text));
  }
  if (!files.some(f => f.path === "index.html")) throw new Error(`${id}: needs an index.html`);
  const used = closure(root, refs);
  const introduces = [], uses = [];
  for (const name of used) {
    const entry = kit[name];
    if (entry && entry.paid_by !== id) { uses.push(name); continue; }
    const text = readFileSync(join(root, "8192/kit", `${name}.js`), "utf8");
    const [base, v] = name.split("@");
    const prevName = `${base}@${Number(v) - 1}`;
    const prev = Number(v) > 1 && existsSync(join(root, "8192/kit", `${prevName}.js`))
      ? readFileSync(join(root, "8192/kit", `${prevName}.js`), "utf8") : null;
    const { count, lengths } = tokenLengths(text);
    introduces.push({ name, from: prev === null ? null : prevName, sha256: sha256(text), tokens: count,
      cost: prev === null ? count : diffCost(prev, text), lengths });
  }
  const own = files.reduce((a, f) => a + f.tokens, 0) + introduces.reduce((a, k) => a + k.cost, 0);
  const inherited = uses.reduce((a, n) => a + kit[n].tokens, 0);
  const index = readFileSync(join(dir, "index.html"), "utf8");
  return { id, kind: id.startsWith("k") ? "kit drop" : "edition", ...meta(index),
    counter: COUNTER, budget: BUDGET, own, inherited, files, introduces: introduces.map(k => k.name), uses, _kit: introduces };
}

// Why a sealed edition can't be patched, or "" if it still can. The grace
// period (RULES v5): only the newest of its kind, and only kit modules that
// nothing else runs on.
function closed(root, m) {
  const rest = editions(root).filter(e => e.id !== m.id), kit = readJSON(join(root, "8192/kit/kit.json"), {});
  const next = rest.find(e => e.kind === m.kind && e.id > m.id);
  if (next) return `${next.id} has shipped since, so it never changes`;
  for (const k of m._kit) {
    const user = kit[k.name] && kit[k.name].sha256 !== k.sha256 && rest.find(e => e.uses.includes(k.name));
    if (user) return `${user.id} runs on kit ${k.name}, so that module can't change`;
  }
  return "";
}

export function seal(root, dirArg, date) {
  const m = measure(root, dirArg);
  if (m.own > BUDGET) throw new Error(`${m.id} is ${m.own} tokens, over the ${BUDGET} budget by ${m.own - BUDGET}`);
  const dir = resolve(root, dirArg);
  const old = readJSON(join(dir, "tokens.json"), null), why = old && closed(root, m);
  if (why) throw new Error(`${m.id} is already sealed: ${why}`);
  const kitPath = join(root, "8192/kit/kit.json");
  const kit = readJSON(kitPath, {});
  for (const k of m._kit) {
    kit[k.name] = { paid_by: m.id, from: k.from, sha256: k.sha256, tokens: k.tokens, cost: k.cost };
    writeJSON(join(root, "8192/kit", `${k.name}.tokens.json`), { name: k.name, lengths: k.lengths });
  }
  const { _kit, ...record } = m;
  const today = date || new Date().toISOString().slice(0, 10);
  record.date = old ? old.date : today;
  if (old) record.patched = today;
  record.rules = rulesVersion(root);
  writeJSON(join(dir, "tokens.json"), record);
  writeJSON(kitPath, Object.fromEntries(Object.entries(kit).sort()));
  writeJSON(join(root, "8192/editions.json"), editions(root));
  return record;
}

// The hub's list, rebuilt from the sealed editions.
export function editions(root) {
  const base = join(root, "8192");
  return readdirSync(base).filter(n => EDITION_DIR.test(n) && existsSync(join(base, n, "tokens.json"))).sort()
    .map(n => {
      const { files, ...r } = readJSON(join(base, n, "tokens.json"));
      return r;
    });
}

// Problems with what's on disk, as sentences. Empty means all is well.
export function check(root = DEFAULT_ROOT) {
  const problems = [], base = join(root, "8192");
  const kit = readJSON(join(base, "kit/kit.json"), {});
  for (const [name, e] of Object.entries(kit)) {
    const p = join(base, "kit", `${name}.js`);
    if (!existsSync(p)) { problems.push(`kit ${name}: file missing`); continue; }
    if (sha256(readFileSync(p, "utf8")) !== e.sha256) problems.push(`kit ${name}: changed after it was banked (make ${name.split("@")[0]}@${Number(name.split("@")[1]) + 1} instead)`);
  }
  for (const n of readdirSync(base).filter(n => EDITION_DIR.test(n)).sort()) {
    const tj = join(base, n, "tokens.json");
    if (!existsSync(tj)) { problems.push(`${n}: not sealed (node scripts/8192.mjs seal 8192/${n})`); continue; }
    const rec = readJSON(tj);
    // Hashes only, never a re-count: a sealed edition is judged by the rules
    // and counter it was sealed under, even after RULES.md changes.
    const was = new Map(rec.files.map(f => [f.path, f.sha256]));
    const is = new Map(listFiles(join(base, n)).map(p => [relative(join(base, n), p), sha256(readFileSync(p, "utf8"))]));
    for (const [p, h] of is) if (was.get(p) !== h) problems.push(`${n}/${p}: ${was.has(p) ? "changed" : "added"} after sealing`);
    for (const p of was.keys()) if (!is.has(p)) problems.push(`${n}/${p}: removed after sealing`);
    if (rec.own > rec.budget) problems.push(`${n}: ${rec.own} tokens is over its ${rec.budget} budget`);
    for (const u of rec.uses) if (!kit[u]) problems.push(`${n}: uses kit ${u}, which isn't in kit.json`);
  }
  const want = JSON.stringify(editions(root));
  const have = JSON.stringify(readJSON(join(base, "editions.json"), []));
  if (want !== have) problems.push("8192/editions.json is out of date (it's rebuilt by seal)");
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, dir] = process.argv.slice(2);
  const date = (process.argv.join(" ").match(/--date (\d{4}-\d{2}-\d{2})/) || [])[1];
  try {
    if (cmd === "count" || cmd === "seal") {
      const r = cmd === "seal" ? seal(DEFAULT_ROOT, dir, date) : measure(DEFAULT_ROOT, dir);
      const files = cmd === "seal" ? r.files : r.files;
      for (const f of files) console.log(`  ${String(f.tokens).padStart(6)}  ${f.path}`);
      for (const k of r._kit || []) console.log(`  ${String(k.cost).padStart(6)}  kit/${k.name}.js${k.from ? ` (diff vs ${k.from}; ${k.tokens} total)` : ""}`);
      console.log(`  ${"-".repeat(6)}\n  ${String(r.own).padStart(6)}  own of ${BUDGET} (${BUDGET - r.own} left)` +
        (r.inherited ? ` · +${r.inherited} inherited from ${r.uses.join(", ")}` : "") + `\n  counter: ${COUNTER}${cmd === "seal" ? " · sealed" : ""}`);
      if (r.own > BUDGET) process.exitCode = 1;
    } else if (cmd === "check") {
      const p = check();
      p.forEach(x => console.error(`  ${x}`));
      console.log(p.length ? `${p.length} problem(s)` : "8192: all editions sealed and unchanged");
      process.exitCode = p.length ? 1 : 0;
    } else {
      console.log("usage: node scripts/8192.mjs count|seal <8192/NNN-slug> [--date YYYY-MM-DD] | check");
      process.exitCode = 2;
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
