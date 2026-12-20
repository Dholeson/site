// #002 Familiar: a pocket creature that notices everything else you do here.
import { rng, genome, draw } from "/8192/kit/critter@1.js";
import { load, save } from "/8192/kit/ladder@1.js";
import { pick, fill, remember } from "/8192/kit/talk@1.js";

// It grows with the series without ever changing, by reading data:
// /8192/editions.json: every edition. New ones get noticed by themselves.
// /8192/data/<edition>/buddy.json: { key, watch: [{ p, c, t }], items: [item] }
//   key: that edition's localStorage save (JSON). p: a dotted path in it to a
//   number or a list (its length counts). Each rise past the best seen pays
//   c coins per unit and says t (# becomes the rise). Saves are only read.
// /8192/data/002-familiar/items.json: [item].
//   item: { id, g (glyph), n (name), k: "food"|"toy"|"hat", v, p (price) }
//   or, in a buddy.json, a hat with need: { p, has } instead of a price:
//   free once that save's list at p includes has (or its number reaches it).
// /8192/data/002-familiar/talk.json: what it says, as talk@1 lines. Context:
//   hour, day, away (hours), mood, full, fun, love (0-100), lvl, visits,
//   page ("home" or an edition id), out (1 on other pages), plus every memory.
//   Answers' set writes memories, kept in mem; {name}, {you} (mem.nm) fill in.
// Its own save, "familiar", keeps { seed, name, hg (hat glyph), xp } for any
// edition that wants to draw it with critter@1's genome(seed). It grows with
// xp: care, catches, progress elsewhere, and visits (follow.js).
const $ = s => document.querySelector(s), K = "familiar", ME = "002-familiar";
const S = load(K, { mem: {}, said: {}, n: 0, seed: "", name: "", coins: 20, full: 70, fun: 70, love: 40, at: Date.now(), inv: { bun: 2 }, hat: "", best: {}, known: null });
let ITEMS = [{ id: "bun", g: "🍞", n: "Bun", k: "food", v: 25, p: 5 }], EDS = [], news = [], TALK = [], P = "", G = S.seed && genome(S.seed);
const esc = v => String(v).replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
const cap = (v, lo = 0) => Math.max(lo, Math.min(100, v)), mood = () => (S.full + S.fun + S.love) / 300;
const lvl = () => Math.floor(Math.sqrt((S.xp || 0) / 5)), grow = () => .6 + Math.min(.4, lvl() * .04);
const item = id => ITEMS.find(i => i.id == id), say = s => news.push(s);
const keep = () => (save(K, S), render());

const away = (Date.now() - S.at) / 36e5;
for (const [k, r] of [["full", 4], ["fun", 3], ["love", 2]]) S[k] = Math.min(S[k], cap(S[k] - away * r, 20));
S.at = Date.now(); S.n++;
if (G && away > 12) say(away > 72 ? "You came back! I kept your spot warm." : "Oh hi! I missed you.");
setInterval(() => (S.at = Date.now(), save(K, S)), 6e4);

const peek = (key, p) => { try { return p.split(".").reduce((o, k) => o[k], JSON.parse(localStorage[key])); } catch {} };
const num = v => Array.isArray(v) ? v.length : +v || 0;
const has = i => { const v = peek(i.key, i.need.p); return Array.isArray(v) ? v.includes(i.need.has) : num(v) >= i.need.has; };
const get = u => fetch(u).then(r => r.ok ? r.json() : Promise.reject());

function notice(e) {
  const { key, watch = [], items = [] } = e.b;
  let hi = 0;
  for (const w of watch) {
    const v = peek(key, w.p), id = key + "." + w.p, was = S.best[id];
    if (v == null) continue;
    const n = num(v), d = n - was, c = Math.round(d * w.c);
    if (was == null) hi++ || say(`So you've been playing ${e.title}. I'll keep an eye on that.`), S.best[id] = n;
    else if (d > 0) S.coins += c, S.xp = (S.xp || 0) + 5, S.best[id] = n, say(w.t.replace("#", d) + (c ? ` +${c}¢` : ""));
  }
  ITEMS.push(...items.map(i => ({ ...i, key, from: e.title })));
}
const ctx = () => ({ ...S.mem, name: S.name, you: S.mem.nm || "you", hour: new Date().getHours(), day: new Date().getDay(), away: away | 0,
  mood: mood() * 100 | 0, full: S.full | 0, fun: S.fun | 0, love: S.love | 0, lvl: lvl() + 1, visits: S.n, page: "home" });
function chat() {
  const l = G && pick(TALK, ctx(), S.said);
  if (l) S.said[l.id] = Date.now(), news.push(l), hop = 1, keep();
}
setInterval(() => !game && !news.length && Math.random() < .25 && chat(), 6e4);
get(`/8192/data/${ME}/talk.json`).then(a => TALK = a).catch(() => {});
get(`/8192/data/${ME}/items.json`).then(a => ITEMS = a).catch(() => {})
  .then(() => get("/8192/editions.json"))
  .then(list => Promise.all((EDS = list.filter(e => e.id != ME)).map(e => get(`/8192/data/${e.id}/buddy.json`).then(b => e.b = b, () => {}))))
  .then(() => {
    for (const e of EDS) {
      if (S.known && !S.known.includes(e.id)) say(`Something new opened: ${e.title}. Take me?`);
      if (G && e.b) notice(e);
    }
    S.known = EDS.map(e => e.id); keep(); setTimeout(() => news.length || chat(), 1500);
  }).catch(() => {});

const SHOW = {
  feed: () => mine("food", i => `${i.g} ${esc(i.n)} ×${S.inv[i.id]}`, "eat") || "Nothing to eat. The shop has buns.",
  toy: () => mine("toy", i => `${i.g} ${esc(i.n)}`, "toy") || "No toys yet. The shop has some.",
  hat: () => ITEMS.filter(i => i.k == "hat" && (S.inv[i.id] || i.need)).map(i => i.need && !has(i)
    ? `<button disabled>? ${esc(i.h || "")} <small>${esc(i.from)}</small></button>`
    : `<button data-a=wear data-i=${i.id}>${S.hat == i.id ? "▸ " : ""}${i.g} ${esc(i.n)}</button>`).join("") || "No hats. Yet.",
  shop: () => ITEMS.filter(i => i.p != null).map(i => `<button data-a=buy data-i=${i.id}>${i.g} ${esc(i.n)} · ${i.p}¢</button>`).join(""),
  out: () => EDS.map(e => `<p><a href="/8192/${esc(e.id)}/">${esc(e.title)}</a> ${esc(e.blurb)}<br><small>${e.b ? `${esc(S.name)} keeps an eye on this one.` : "Doesn't know about me yet."}</small>`).join("") || "Nowhere to go yet.",
  name: () => `<input id=nmi maxlength=14 value="${esc(S.name)}"> <button data-a=rename>That's their name</button>`
};
const mine = (k, label, a) => ITEMS.filter(i => i.k == k && S.inv[i.id] > 0).map(i => `<button data-a=${a} data-i=${i.id}>${label(i)}</button>`).join("");
let hop = 0, fx = [], ptr = { x: 200, y: 0 }, cracks = 0, game;
const pop = (g, n = 1) => { hop = 1; for (let i = 0; i < n; i++) fx.push({ g, x: 200 + (Math.random() - .5) * 120, y: 120, l: 1 }); };
const ACT = {
  eat: i => { S.inv[i.id]--; S.xp = (S.xp || 0) + 2; S.full = cap(S.full + i.v); pop(i.g); say(S.full > 95 ? "So full. So happy." : "Mmm!"); },
  toy: i => { S.xp = (S.xp || 0) + 2; S.fun = cap(S.fun + i.v); pop(i.g, 3); },
  buy: i => S.coins < i.p ? say(`I need ${i.p - S.coins}¢ more for that.`) : (S.coins -= i.p, S.inv[i.id] = (S.inv[i.id] || 0) + 1, pop(i.g)),
  wear: i => { S.hg = (S.hat = S.hat == i.id ? "" : i.id) && i.g; pop("✨"); },
  rename: () => { S.name = $("#nmi").value.trim() || S.name; P = ""; }
};
$("#p").onclick = e => { const b = e.target.closest("button[data-a]"); if (b) { news = []; ACT[b.dataset.a](item(b.dataset.i)); keep(); } };
$("nav").onclick = e => {
  const p = e.target.dataset.p; if (!p || !G || game) return;
  if (p == "catch") { game = { end: performance.now() + 3e4, got: 0, drops: [], x: 200 }; P = ""; return render(); }
  P = P == p ? "" : p; render();
};
$("#nm").onclick = () => G && (P = "name", render());
$("#say").onclick = () => (news.shift(), news.length ? render() : chat());
$("#ans").onclick = e => {
  const a = news[0]?.ask?.[e.target.dataset.n];
  if (!a) return;
  remember(S.mem, a.set); if (a.in) S.mem[a.in] = $("#ain").value.trim().slice(0, 20) || S.mem[a.in];
  news.shift(); a.r && news.unshift(a.r); pop("♥"); keep();
};

function line() {
  if (news.length) return fill(news[0].t || news[0], ctx());
  const low = Math.min(S.full, S.fun, S.love);
  return low > 70 ? "This is nice." : low == S.full ? "Is it snack o'clock?" : low == S.fun ? "Play with me?" : "Pet me. Please. Now.";
}
function render() {
  $("#nm").textContent = G ? `${S.name} · level ${lvl() + 1}` : "An egg";
  $("#co").textContent = G ? S.coins + "¢" : "";
  $("#say").textContent = G ? line() : "Tap the egg.";
  $("#ans").innerHTML = (news[0]?.ask || []).map((a, i) => (a.in ? "<input id=ain maxlength=20> " : "") + `<button data-n=${i}>${esc(a.a)}</button>`).join("");
  $("#st").hidden = $("nav").hidden = !G || !!game;
  for (const k of ["full", "fun", "love"]) $("#" + k).value = S[k];
  $("#p").innerHTML = P && SHOW[P]();
}

const cv = $("canvas"), g = cv.getContext("2d"), W = 400, H = 260;
const at = e => { const r = cv.getBoundingClientRect(); ptr = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
cv.onpointermove = e => {
  at(e);
  if (G && !game && (e.buttons || e.pointerType == "touch") && Math.hypot(ptr.x - 200, ptr.y - 150) < 80) {
    $("#love").value = S.love = cap(S.love + .4);
    if (Math.random() < .06) fx.push({ g: "♥", x: ptr.x, y: ptr.y, l: 1 });
  }
};
cv.onpointerup = keep;
cv.onpointerdown = e => {
  at(e);
  if (G || ++cracks < 4) return hop = 1;
  S.seed = Math.random().toString(36).slice(2); G = genome(S.seed);
  const r = rng(S.seed), sy = "mo pi ku ra ze bo lu ni to fa wi sh".split(" ");
  S.name = sy[r() * 12 | 0].replace(/./, c => c.toUpperCase()) + sy[r() * 12 | 0] + (r() < .5 ? sy[r() * 12 | 0] : "");
  say(`Hi. I'm ${S.name}. Probably.`); EDS.forEach(e => e.b && notice(e)); P = "name"; pop("✨", 5); keep();
};
onkeydown = e => game && (ptr.x += { ArrowLeft: -40, ArrowRight: 40 }[e.key] || 0);

function play(t) {
  const left = game.end - t, foods = ITEMS.filter(i => i.k == "food"), f = Math.min(3, (t - (game.l || t)) / 16.7);
  game.l = t;
  if (left <= 0) {
    const c = game.got * 2; S.coins += c; S.xp = (S.xp || 0) + game.got; S.fun = cap(S.fun + game.got * 3);
    say(`${game.got} caught! +${c}¢`); game = 0; return keep();
  }
  if (Math.random() < f * (.025 + .05 * (1 - left / 3e4))) game.drops.push({ x: 20 + Math.random() * 360, y: -20, v: 1.5 + Math.random() * 2.5, g: foods[Math.random() * foods.length | 0].g });
  game.x += (ptr.x - game.x) * .2;
  g.font = "26px sans-serif";
  game.drops = game.drops.filter(d => {
    g.fillText(d.g, d.x, d.y += d.v * f);
    if (d.y > H - 70 && d.y < H - 40 && Math.abs(d.x - game.x) < 34) return game.got++, hop = 1, 0;
    return d.y < H;
  });
  draw(g, G, { x: game.x, y: H - 40, size: 80 * grow(), t, hop, hat: item(S.hat)?.g, look: Math.sign(ptr.x - game.x) });
  g.font = "16px sans-serif"; g.fillText(`${Math.ceil(left / 1e3)}s · ${game.got}`, 200, 20);
}
function frame(t) {
  const d = devicePixelRatio || 1;
  if (cv.width != W * d) cv.width = W * d, cv.height = H * d;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = "center";
  const sh = (x, y, r) => { g.fillStyle = "#0002"; g.beginPath(); g.ellipse(x, y, r, r / 7, 0, 0, 7); g.fill(); g.fillStyle = "#e07a5f"; };
  if (game) sh(game.x, H - 4, 30), play(t);
  else if (G) sh(200, 240, 70 * grow()), draw(g, G, { x: 200, y: 240 - 90 * grow(), size: 170 * grow(), t, mood: mood(), look: (ptr.x - 200) / 200, blink: t % 3700 < 130, hop: Math.abs(Math.sin(t / 90)) * hop, hat: item(S.hat)?.g });
  else {
    g.save(); g.translate(200, 160); g.rotate(Math.sin(t / 60) * hop * .2);
    g.fillStyle = "#f4eee0"; g.strokeStyle = "#5a5040"; g.lineWidth = 3;
    g.beginPath(); g.ellipse(0, 0, 55, 70, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); for (let i = 0; i < cracks; i++) g.lineTo(-30 + i * 20, -10 + (i % 2) * 18); g.stroke(); g.restore();
  }
  hop *= .95;
  g.font = "22px sans-serif";
  fx = fx.filter(f => (g.globalAlpha = f.l, g.fillText(f.g, f.x, f.y -= 1.2), g.globalAlpha = 1, (f.l -= .012) > 0));
  requestAnimationFrame(frame);
}
render(); requestAnimationFrame(frame);
