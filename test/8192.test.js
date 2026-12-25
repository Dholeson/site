// Tests for 8192 Tokens (/8192/): the counter and sealing script, the kit's
// pay-once rules, immutability, and the shell pages' fit with the site's CSP.
//
// Run with:  npm test

import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import * as K from "../scripts/8192.mjs";
import { harness } from "./support/harness.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { section, test, run } = harness();

// A scratch site with just the 8192 folder's bones, for sealing experiments.
function scratch() {
  const r = mkdtempSync(join(tmpdir(), "8192-"));
  mkdirSync(join(r, "8192/kit"), { recursive: true });
  cpSync(join(ROOT, "8192/RULES.md"), join(r, "8192/RULES.md"));
  writeFileSync(join(r, "8192/kit/kit.json"), "{}");
  writeFileSync(join(r, "8192/editions.json"), "[]");
  return r;
}
const put = (r, path, text) => { mkdirSync(dirname(join(r, path)), { recursive: true }); writeFileSync(join(r, path), text); };
const page = (title, js = "app.js") =>
  `<!doctype html>\n<title>${title}</title>\n<meta name="description" content="About ${title}.">\n` +
  `<script type="module" src="${js}"></script>\n<script src="/8192/shell.js" defer></script>\n`;

section("8192: the repo as it stands");

test("every edition is sealed, unchanged and within its budget; editions.json is current", () => {
  assert.deepEqual(K.check(ROOT), []);
});

test("RULES.md carries a rules version", () => {
  assert.ok(Number.isInteger(K.rulesVersion(ROOT)) && K.rulesVersion(ROOT) >= 1);
});

test("the shell pages load no inline script and reference only files that exist", () => {
  for (const name of readdirSync(join(ROOT, "8192")).filter(n => n.endsWith(".html"))) {
    const html = readFileSync(join(ROOT, "8192", name), "utf8");
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${name} has an inline <script>`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${name} has an inline event handler`);
    for (const [, ref] of html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)) {
      if (ref.endsWith("/")) continue;
      assert.ok(existsSync(join(ROOT, ref)), `${name} references ${ref}, which doesn't exist`);
    }
  }
});

section("8192: the kit");

test("grains@1: a closed cup loses nothing, settles by weight, and packs back exactly", async () => {
  const { box } = await import("../8192/kit/grains@1.js");
  let n = 1;
  const b = box(30, 40, undefined, () => (n = n * 16807 % 2147483647) / 2147483647);
  for (let i = 0; i < b.g.length; i++) {
    const x = i % 30, y = i / 30 | 0;
    b.g[i] = y > 37 || x < 2 || x > 27 ? 1 : y < 20 ? 0 : y < 26 ? 2 : y < 32 ? 3 : 6;
  }
  const count = k => b.g.filter(v => v === k).length, before = [2, 3, 6].map(count);
  for (let i = 0; i < 2000; i++) b.step();
  assert.deepEqual([2, 3, 6].map(count), before);
  const depth = k => b.g.reduce((a, v, i) => a + (v === k ? i / 30 | 0 : 0), 0) / count(k);
  assert.ok(depth(2) > depth(3) && depth(3) > depth(6), "sand under water under oil");
  const c = box(30, 40);
  c.unpack(b.pack());
  assert.deepEqual(c.g, b.g);
});

test("cards@1 and freecell@1: Windows' numbered deals, and a Finish that never lies", async () => {
  const { deal, RANKS } = await import("../8192/kit/cards@1.js");
  const F = await import("../8192/kit/freecell@1.js");
  const row = n => deal(n).map(l => RANKS[l[0] >> 2] + "CDHS"[l[0] & 3]).join(" ");
  assert.equal(row(1), "JD 2D 9H JC 5D 7H 7C 5H");
  assert.equal(row(617), "7D AD 5C 3S 5S 8C 2D AH");

  // Every line the solver finds is legal, ends in a win, and starts too early to count as easy.
  for (const n of [1, 617, 25904]) {
    const s = F.table(n), line = F.solve(s, 3e4);
    assert.ok(line, `deal ${n} has a line`);
    assert.ok(!F.easy(s), "no Finish on the first move");
    for (const m of line) {
      if (m) assert.ok(F.can(s, ...m));
      F.play(s, m);
    }
    assert.ok(F.won(s));
  }

  // The dig: everything on top of the deepest trapped card, split into ordered runs.
  const col = str => str.split(" ").map(c => RANKS.indexOf(c.slice(0, -1)) * 4 + "CDHS".indexOf(c.at(-1)));
  assert.deepEqual(F.dig(col("2C KD QS JH")), [3]);
  assert.deepEqual(F.dig(col("2C KD 5S 4H")), [2, 1]);
  assert.deepEqual(F.dig(col("KD QS JH")), []);
  const t = Array.from({ length: 16 }, () => []);
  t[8] = col("2C KD QS JH");
  t[9] = col("9S"); t[10] = col("9C"); t[11] = col("8C"); t[12] = col("8S"); t[13] = col("7S"); t[14] = col("7C");
  assert.equal(F.room(t, 0), 10);
  assert.ok(F.easy(t));
  t[0] = col("KS"); t[1] = col("KC");
  assert.ok(!F.easy(t), "six isn't enough room, whatever is buried");

  // Stuck: 5D can hop between two black sixes for ever, and that's not a game...
  const lay = (cells, ...cols) => [...Array.from({ length: 4 }, (_, i) => cells[i] ? col(cells[i]) : []), [], [], [], [], ...cols.map(col)];
  const cells = ["KS", "KC", "QS", "QC"];
  const hop = under => lay(cells, `${under} 6S 5D`, "2C 6C", "2D 9S", "2H 9C", "3H 9H", "3D 9D", "3S JS", "3C JC");
  assert.ok(F.can(hop("AH"), 8, 1, 9), "the hop is legal");
  assert.ok(F.stuck(hop("AH")));
  // ...unless what it leaves behind can go home, or it was sitting on a buried card.
  const home = hop("AH");
  home[7] = col("AS 2S 3S 4S 5S");
  assert.ok(!F.stuck(home));
  assert.ok(!F.stuck(lay(cells, "AH 8S 5D", "2C 6C", "2D 9S", "2H 9C", "3H 9H", "3D 9D", "3S JS", "3C JC")));
  assert.ok(!F.stuck(lay(cells.slice(1), "AH 6S 5D", "2C 6C", "2D 9S", "2H 9C", "3H 9H", "3D 9D", "3S JS", "3C JC")), "a free cell is a way on");
});

section("8192: counting");

test("token lengths slice the source back together exactly, emoji and accents included", () => {
  const text = 'const s = "héllo 🌊 wörld";\n// ✨ 日本語\n';
  const { count, lengths } = K.tokenLengths(text);
  let i = 0;
  assert.equal(lengths.map(l => text.slice(i, i += l)).join(""), text);
  assert.equal(i, text.length);
  assert.ok(lengths.length <= count, "merged chips never outnumber tokens");
  assert.equal(K.countTokens(text), count);
});

test("a tweak costs only the tokens on lines the earlier version lacks", () => {
  const v1 = "export const a = 1;\nexport const b = 2;\n";
  const v2 = "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n";
  assert.equal(K.diffCost(v1, v2), K.countTokens("export const c = 3;"));
  assert.equal(K.diffCost(v1, v1), 0);
});

section("8192: sealing and the kit");

test("sealing an edition records files, hashes, the rules version, and banks its new kit module", () => {
  const r = scratch();
  put(r, "8192/kit/beep@1.js", "export const beep = f => new AudioContext();\n");
  put(r, "8192/001-wave/index.html", page("Wave"));
  put(r, "8192/001-wave/app.js", 'import { beep } from "/8192/kit/beep@1.js";\nbeep(440);\n');
  const rec = K.seal(r, "8192/001-wave", "2026-12-18");
  const kit = JSON.parse(readFileSync(join(r, "8192/kit/kit.json"), "utf8"));
  assert.equal(rec.title, "Wave");
  assert.equal(rec.blurb, "About Wave.");
  assert.equal(rec.rules, K.rulesVersion(r));
  assert.equal(rec.date, "2026-12-18");
  assert.deepEqual(rec.introduces, ["beep@1"]);
  assert.equal(kit["beep@1"].paid_by, "001-wave");
  assert.equal(rec.own, rec.files.reduce((a, f) => a + f.tokens, 0) + kit["beep@1"].cost, "banking is paid in full");
  assert.ok(existsSync(join(r, "8192/kit/beep@1.tokens.json")));
  assert.deepEqual(JSON.parse(readFileSync(join(r, "8192/editions.json"), "utf8")).map(e => e.id), ["001-wave"]);
  assert.deepEqual(K.check(r), []);
});

test("a later edition inherits banked modules for free and pays only the tweak for a new version", () => {
  const r = scratch();
  put(r, "8192/kit/beep@1.js", "export const beep = f => {\n  const a = new AudioContext();\n  return a;\n};\n");
  put(r, "8192/001-wave/index.html", page("Wave"));
  put(r, "8192/001-wave/app.js", 'import "/8192/kit/beep@1.js";\n');
  K.seal(r, "8192/001-wave");
  put(r, "8192/kit/beep@2.js", "export const beep = f => {\n  const a = new AudioContext();\n  a.resume();\n  return a;\n};\n");
  put(r, "8192/002-two/index.html", page("Two"));
  put(r, "8192/002-two/app.js", 'import "/8192/kit/beep@1.js";\nimport "/8192/kit/beep@2.js";\n');
  const rec = K.seal(r, "8192/002-two");
  const kit = JSON.parse(readFileSync(join(r, "8192/kit/kit.json"), "utf8"));
  assert.deepEqual(rec.uses, ["beep@1"]);
  assert.deepEqual(rec.introduces, ["beep@2"]);
  assert.equal(rec.inherited, kit["beep@1"].tokens);
  assert.equal(kit["beep@2"].from, "beep@1");
  assert.equal(kit["beep@2"].cost, K.countTokens("  a.resume();"));
  assert.equal(rec.own, rec.files.reduce((a, f) => a + f.tokens, 0) + kit["beep@2"].cost);
});

test("a kit module used by a later edition follows its own kit imports", () => {
  const r = scratch();
  put(r, "8192/kit/osc@1.js", "export const osc = 1;\n");
  put(r, "8192/kit/synth@1.js", 'import { osc } from "./osc@1.js";\nexport const synth = osc;\n');
  put(r, "8192/001-a/index.html", page("A"));
  put(r, "8192/001-a/app.js", 'import "/8192/kit/synth@1.js";\n');
  assert.deepEqual(K.seal(r, "8192/001-a").introduces, ["osc@1", "synth@1"]);
});

test("a sealed edition or banked module that changes is caught, and resealing is refused once the next has shipped", () => {
  const r = scratch();
  put(r, "8192/kit/k@1.js", "export const k = 1;\n");
  put(r, "8192/001-a/index.html", page("A"));
  put(r, "8192/001-a/app.js", 'import "/8192/kit/k@1.js";\n');
  K.seal(r, "8192/001-a");
  put(r, "8192/002-b/index.html", page("B"));
  put(r, "8192/002-b/app.js", "1;\n");
  K.seal(r, "8192/002-b");
  put(r, "8192/001-a/app.js", 'import "/8192/kit/k@1.js";\n// one more line\n');
  put(r, "8192/001-a/extra.js", "1;\n");
  put(r, "8192/kit/k@1.js", "export const k = 2;\n");
  const p = K.check(r).join("\n");
  assert.match(p, /001-a\/app\.js: changed after sealing/);
  assert.match(p, /001-a\/extra\.js: added after sealing/);
  assert.match(p, /kit k@1: changed after it was banked \(make k@2 instead\)/);
  assert.throws(() => K.seal(r, "8192/001-a"), /already sealed: 002-b has shipped since/);
});

test("grace period: the newest edition can be patched and resealed, but not a kit module something else runs on", () => {
  const r = scratch();
  put(r, "8192/kit/k@1.js", "export const k = 1;\n");
  put(r, "8192/001-a/index.html", page("A"));
  put(r, "8192/001-a/app.js", 'import "/8192/kit/k@1.js";\n');
  K.seal(r, "8192/001-a", "2026-12-18");
  put(r, "8192/001-a/app.js", 'import "/8192/kit/k@1.js";\n// patched\n');
  put(r, "8192/kit/k@1.js", "export const k = 2;\n");
  assert.notDeepEqual(K.check(r), [], "a patch still needs a new seal");
  const rec = K.seal(r, "8192/001-a", "2026-12-20");
  assert.equal(rec.date, "2026-12-18");
  assert.equal(rec.patched, "2026-12-20");
  assert.deepEqual(K.check(r), []);
  // A kit drop doesn't end the edition's grace period, but it can hold on to a module.
  put(r, "8192/k01-b/index.html", page("B"));
  put(r, "8192/k01-b/app.js", 'import "/8192/kit/k@1.js";\n');
  K.seal(r, "8192/k01-b");
  put(r, "8192/001-a/app.js", 'import "/8192/kit/k@1.js";\n// patched twice\n');
  K.seal(r, "8192/001-a");
  put(r, "8192/kit/k@1.js", "export const k = 3;\n");
  assert.throws(() => K.seal(r, "8192/001-a"), /k01-b runs on kit k@1/);
});

test("over budget, inline scripts, binary files and bad folder names are refused", () => {
  const r = scratch();
  put(r, "8192/001-big/index.html", page("Big"));
  put(r, "8192/001-big/app.js", Array.from({ length: 4000 }, (_, i) => `v${i}=${i};`).join("\n"));
  assert.throws(() => K.seal(r, "8192/001-big"), /over the 8192 budget/);
  put(r, "8192/002-inline/index.html", "<!doctype html><title>x</title><script>alert(1)</script>");
  assert.throws(() => K.measure(r, "8192/002-inline"), /inline <script>/);
  put(r, "8192/003-png/index.html", page("Png"));
  put(r, "8192/003-png/app.js", "1;");
  put(r, "8192/003-png/pic.png", "not really a png");
  assert.throws(() => K.measure(r, "8192/003-png"), /only text files/);
  put(r, "8192/Wave/index.html", page("Wave"));
  assert.throws(() => K.measure(r, "8192/Wave"), /folder must be named/);
});

test("only the root tokens.json is the seal; a nested one is counted and hashed like any file", () => {
  const r = scratch();
  put(r, "8192/001-a/index.html", page("A"));
  put(r, "8192/001-a/app.js", "1;\n");
  put(r, "8192/001-a/data/tokens.json", '{"words": ["sea", "salt"]}\n');
  const rec = K.seal(r, "8192/001-a");
  assert.ok(rec.files.some(f => f.path === join("data", "tokens.json")));
  put(r, "8192/001-a/data/tokens.json", '{"words": ["changed"]}\n');
  assert.match(K.check(r).join("\n"), /data\/tokens\.json: changed after sealing/);
});

test("a kit drop seals like an edition and is labelled as a drop", () => {
  const r = scratch();
  put(r, "8192/k01-noise/index.html", page("Noise"));
  put(r, "8192/k01-noise/app.js", "1;\n");
  assert.equal(K.seal(r, "8192/k01-noise").kind, "kit drop");
});

await run();
