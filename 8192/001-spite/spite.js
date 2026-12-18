import { SHAPES, bag } from "/8192/kit/bag@1.js";
import { W, well, spawn as at, cells, fits, rotate, drop, lock, garbage } from "/8192/kit/well@1.js";
import { plan } from "/8192/kit/bot@1.js";
import { rate, level, xp, load, save } from "/8192/kit/ladder@1.js";

const $ = s => document.querySelector(s), K = "spite";
const cv = $("canvas"), g = cv.getContext("2d"), Z = 32;
cv.width = 25 * Z; cv.height = 20 * Z; g.scale(Z, Z);
// [name, price, hue, hue step, saturation, lightness]
const SKINS = [["Dusk", 0, 0, 51, 70, 60], ["Neon", 60, 170, 40, 100, 55], ["Ember", 90, 0, 8, 90, 55], ["Chalk", 120, 0, 0, 0, 75], ["Reef", 150, 150, 20, 70, 50]];
const STYLES = [["Flat", 0], ["Bevel", 50], ["Hollow", 80], ["Orb", 110]];
const ACH = { quad: "Clear 4 lines at once", b2b: "Back-to-back 4-line clears", combo: "5 clears in a row",
  win: "Win a match", clutch: "Win with 10+ garbage waiting", fast: "KO in under 60s",
  flood: "Send 20+ lines in one match", lv10: "Reach level 10" };
const S = load(K, { r: 850, coins: 0, own: ["Dusk", "Flat"], skin: 0, style: 0, ach: [], mp: {}, lb: {} });
let MIS = [];
fetch("/8192/data/001-spite/missions.json").then(r => r.json()).then(m => { MIS = m; live || menu(); }).catch(() => {});
// World boards: a contract for a server that may not exist yet. GET returns
// { d, m, a }: today, this month, all time, each [[score, name], ...] best first.
// POST takes { name, score, day }. Until it answers, only local boards show.
const API = "/api/8192/board?e=001-spite", esc = v => String(v).replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
let WB;
const world = (o) => fetch(API, o).then(() => fetch(API)).then(r => r.ok ? r.json() : 0).then(b => { WB = b; live || menu(); }).catch(() => {});
world();
const keys = {}, sum = a => a.reduce((x, y) => x + y, 0);
let P, B, T, live = 0, botR, skill;

function toast(s) {
  const t = $("#t"); t.textContent = s; t.className = "on";
  clearTimeout(toast.h); toast.h = setTimeout(() => t.className = "", 2500);
}
function ach(k) {
  if (!S.ach.includes(k)) S.ach.push(k), save(K, S), toast("★ " + ACH[k]);
}

function player(bot) {
  const p = { b: well(), next: bag(), hold: -1, combo: -1, b2b: 0, in: [], sent: 0, lines: 0, quads: 0, b2bs: 0, c5: 0, bot, lockT: 0, fallT: 0 };
  p.q = [p.next(), p.next(), p.next()];
  spawn(p);
  return p;
}
function spawn(p, t) {
  if (t == null) t = p.q.shift(), p.q.push(p.next());
  p.p = at(t); p.lockT = p.moves = 0;
  if (!fits(p.b, p.p)) return finish(+(p == B), 1);
  if (p.bot) p.plan = plan(p.b, p.p, skill), p.wait = 1600 - 1300 * skill;
}
function hold(p) {
  if (p.held) return;
  const h = p.hold;
  p.hold = p.p.t; spawn(p, h < 0 ? null : h); p.held = 1;
}
function place(p) {
  const n = lock(p.b, p.p), o = p == P ? B : P, me = p == P;
  p.held = 0;
  if (n) {
    const quad = n == 4;
    let s = [0, 0, 1, 2, 4][n] + [0, 0, 1, 1, 2, 2, 3, 3, 4][Math.min(++p.combo, 8)] + (quad && p.b2b);
    if (me) { quad && ach("quad"); quad && p.b2b && ach("b2b"); p.combo == 4 && ach("combo"); }
    p.lines += n; p.quads += quad; p.b2bs += quad && p.b2b; p.c5 += p.combo == 4;
    p.b2b = quad; p.sent += s;
    while (s && p.in.length) { const c = Math.min(s, p.in[0]); s -= c; if (!(p.in[0] -= c)) p.in.shift(); }
    if (s) o.in.push(s);
  } else {
    p.combo = -1;
    for (const c of p.in.splice(0)) garbage(p.b, c, Math.random() * W | 0);
  }
  if (live) spawn(p);
}

function act(k) {
  const p = P, b = p.b, c = p.p;
  if (k == "S") return p.p = drop(b, c), place(p);
  if (k == "C") return hold(p);
  const q = k == "L" || k == "R" ? { ...c, x: c.x + (k == "L" ? -1 : 1) } : k > "W" && rotate(b, c, k == "X" ? 1 : -1);
  if (q && fits(b, q)) { p.p = q; if (p.moves++ < 15) p.lockT = 0; }
}
function press(k) {
  if (!live) return k == "E" && start();
  if (keys[k]) return;
  keys[k] = performance.now() + 160;
  act(k);
}
const MAP = { arrowleft: "L", arrowright: "R", arrowdown: "D", arrowup: "X", x: "X", z: "Z", " ": "S", c: "C", shift: "C", enter: "E" };
onkeydown = e => { const k = MAP[e.key.toLowerCase()]; if (k && e.target.id != "nm") e.preventDefault(), press(k); };
onkeyup = e => delete keys[MAP[e.key.toLowerCase()]];
for (const b of document.querySelectorAll("#pad button")) {
  b.onpointerdown = e => { e.preventDefault(); press(b.dataset.k); };
  b.onpointerup = b.onpointerleave = b.onpointercancel = () => delete keys[b.dataset.k];
}

function start() {
  botR = S.r + (Math.random() * 60 - 20 | 0);
  skill = Math.min(1, Math.max(0, (botR - 850) / 900));
  live = 1; T = 120000; P = player(); B = player(1);
  $("#m").hidden = true;
}
function finish(s, ko) {
  live = 0;
  const r0 = S.r, c = P.sent + (s == 1 ? 20 : 5), d = (S.r = rate(S.r, botR, s)) - r0;
  S.coins += c;
  if (s == 1) { ach("win"); sum(P.in) > 9 && ach("clutch"); ko && T > 6e4 && ach("fast"); }
  P.sent > 19 && ach("flood"); level(S.r) > 9 && ach("lv10");
  const won = s == 1, score = P.sent * 100 + won * (500 + ko * (T / 100 | 0));
  const st = { play: 1, win: +won, ko: won * ko, fast: won * ko * (T > 6e4), clutch: won * (sum(P.in) > 9),
    sent: P.sent, lines: P.lines, quads: P.quads, b2b: P.b2bs, combo: P.c5 };
  const mp = {};
  for (const m of missions()) {
    const was = S.mp[m.key] || 0, now = mp[m.key] = was + (st[m.s] || 0);
    if (was < m.n && now >= m.n) S.coins += m.c, toast(`✓ ${m.t} · +${m.c}¢`);
  }
  if (MIS.length) S.mp = mp;
  for (const [k, id] of [["d", day()], ["m", day().slice(0, 7)], ["a", ""]]) {
    const b = S.lb[k]?.[0] == id ? S.lb[k][1] : [];
    S.lb[k] = [id, [...b, [score, day()]].sort((x, y) => y[0] - x[0]).slice(0, 5)];
  }
  save(K, S);
  world({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: S.name || "anon", score, day: day() }) });
  menu(`${["Defeat", "Draw", "Victory"][s * 2]}${ko ? " by KO" : ""} · ${d < 0 ? "" : "+"}${d} rating · +${c}¢ · score ${score}`);
}
function step(p, dt) {
  if (p.bot) {
    if ((p.wait -= dt) < 0) p.p = drop(p.b, { ...p.p, r: p.plan[0], x: p.plan[1] }), place(p);
    return;
  }
  const down = { ...p.p, y: p.p.y + 1 }, grav = Math.max(60, 900 - (12e4 - T) / 160) / (keys.D ? 20 : 1);
  if (fits(p.b, down)) { p.lockT = 0; if ((p.fallT += dt) > grav) p.p = down, p.fallT = 0; }
  else if ((p.lockT += dt) > 500) place(p);
}

// Missions come from a data file. A seeded pick from it gives everyone the same
// 3 dailies and 2 weeklies; progress adds up across matches until the period rolls.
const day = () => new Date().toLocaleDateString("sv");
function pick(list, n, seed) {
  let h = 7;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 2654435761);
  return list.map((m, i) => [Math.imul(h ^ i, 2246822519) >>> 0, m]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
function missions() {
  const w = "w" + Math.floor((Date.parse(day()) / 864e5 + 3) / 7);
  return [...pick(MIS.filter(m => m.p == "d"), 3, day()), ...pick(MIS.filter(m => m.p == "w"), 2, w)]
    .map(m => ({ ...m, key: (m.p == "d" ? day() : w) + m.id, t: m.t.replace("#", m.n) }));
}
const cols = L => `<div class=lb>${["Today", "This month", "All time"].map((t, i) => `<ol><b>${t}</b>${(L[i] || []).map(([v, n]) => `<li>${esc(v)} <small>${esc(n)}</small>`).join("")}</ol>`).join("")}</div>`;
function menu(msg = menu.m || "Clear lines to send garbage. Outlast or outsend the bot in 2 minutes.") {
  menu.m = msg;
  const shop = (k, list) => list.map(([n, c], i) =>
    `<button data-${k}=${i}>${S[k] == i ? "▸ " : ""}${n}${S.own.includes(n) ? "" : ` · ${c}¢`}</button>`).join("");
  $("#m").innerHTML = `<h1>SPITE</h1><p>${msg}</p>
<p>Level ${level(S.r)} <progress max=100 value=${xp(S.r)}></progress> rating ${S.r} · ${S.coins}¢</p>
<button id=go>Fight</button>${missions().map(m => `<div class=ms><span>${m.p == "d" ? "Daily" : "Weekly"} · ${m.t}</span><b>${Math.min(m.n, S.mp[m.key] || 0)}/${m.n} · ${m.c}¢</b></div>`).join("")}<p><small>← → move · ↓ soft · space drop · ↑/X Z rotate · C hold · enter to fight</small></p>
<h3>Boards</h3>${shop("skin", SKINS)}<h3>Pieces</h3>${shop("style", STYLES)}
<h3>Your best</h3>${cols([...[day(), day().slice(0, 7), ""].map((id, i) => S.lb["dma"[i]]?.[0] == id ? S.lb["dma"[i]][1].map(([v, d]) => [v, d.slice(5)]) : [])])}
${WB ? `<h3>World</h3>${cols([WB.d, WB.m, WB.a])}` : ""}<p><input id=nm maxlength=12 placeholder="name for the world board" value="${esc(S.name || "")}"></p>
<h3>Achievements ${S.ach.length}/8</h3><ul>${Object.entries(ACH).map(([k, t]) => `<li class=${S.ach.includes(k) ? "y" : ""}>★ ${t}`).join("")}</ul>`;
  $("#m").hidden = false;
}
$("#m").onchange = e => { S.name = e.target.value.trim(); save(K, S); };
$("#m").onclick = e => {
  const d = e.target.dataset;
  if (e.target.id == "go") return start();
  for (const k of ["skin", "style"]) if (d[k]) {
    const [n, c] = (k == "skin" ? SKINS : STYLES)[d[k]];
    if (!S.own.includes(n)) {
      if (S.coins < c) return toast(`Need ${c - S.coins}¢ more`);
      S.coins -= c; S.own.push(n);
    }
    S[k] = +d[k]; save(K, S); menu("Saved.");
  }
};

function col(i) {
  const [, , h, st, s, l] = SKINS[S.skin];
  return i > 6 ? "#666" : `hsl(${h + i * st} ${s}% ${st ? l : 35 + i * 8}%)`;
}
function cell(x, y, i, a = 1) {
  g.globalAlpha = a; g.fillStyle = g.strokeStyle = col(i); g.lineWidth = .12;
  if (S.style == 2) g.strokeRect(x + .12, y + .12, .76, .76);
  else if (S.style == 3) g.beginPath(), g.arc(x + .5, y + .5, .44, 0, 7), g.fill();
  else {
    g.fillRect(x + .04, y + .04, .92, .92);
    if (S.style) g.fillStyle = "#fff5", g.fillRect(x + .04, y + .04, .92, .18), g.fillStyle = "#0005", g.fillRect(x + .04, y + .78, .92, .18);
  }
  g.globalAlpha = 1;
}
const piece = (t, x, y) => t >= 0 && SHAPES[t][0].forEach(([a, b]) => cell(x + a, y + b, t));
function board(p, x0, z) {
  g.save(); g.translate(x0, 0); g.scale(z, z);
  g.fillStyle = "#000a"; g.fillRect(0, 0, W, 20);
  g.fillStyle = "#e34"; const m = sum(p.in); g.fillRect(-.45, 20 - m, .35, m);
  g.beginPath(); g.rect(0, 0, W, 20); g.clip();
  p.b.forEach((r, y) => r.forEach((v, x) => v && cell(x, y - 2, v - 1)));
  if (live) {
    if (!p.bot) cells(drop(p.b, p.p)).forEach(([x, y]) => cell(x, y - 2, p.p.t, .25));
    cells(p.p).forEach(([x, y]) => cell(x, y - 2, p.p.t));
  }
  g.restore();
}
let last = 0;
function frame(now) {
  const dt = Math.min(50, now - last); last = now;
  if (live) {
    T -= dt;
    for (const k of "LR") if (keys[k] < now) act(k), keys[k] = now + 35;
    step(P, dt); live && step(B, dt);
    if (live && T < 0) finish(P.sent > B.sent ? 1 : P.sent < B.sent ? 0 : .5);
  }
  g.fillStyle = "#14111d"; g.fillRect(0, 0, 25, 20);
  if (P) {
    board(P, 5, 1); board(B, 20, .5);
    g.fillStyle = "#999"; g.font = ".7px system-ui";
    g.fillText("HOLD", .4, 1); g.fillText("NEXT", 15.6, 1);
    piece(P.hold, .4, 1.6);
    P.q.forEach((t, i) => piece(t, 15.6, 1.6 + i * 3));
    g.fillStyle = "#999";
    g.fillText(`BOT lv ${level(botR)}`, 20, 11);
    g.fillText(`sent ${P.sent} : ${B.sent}`, 20, 12.2);
    g.font = "1.4px system-ui"; g.fillStyle = "#fff";
    const s = Math.max(0, T / 1e3) | 0;
    g.fillText(`${s / 60 | 0}:${String(s % 60).padStart(2, 0)}`, 20, 14.5);
  }
  requestAnimationFrame(frame);
}
menu(); requestAnimationFrame(frame);
