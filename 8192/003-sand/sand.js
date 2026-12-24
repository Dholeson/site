// #003 Sand: the falling-sand applet, minus the amnesia. Three spouts pour,
// the bottom is open, and whatever your walls catch is there next time.
import { KINDS, box } from "/8192/kit/grains@1.js";
import { load, save } from "/8192/kit/ladder@1.js";

// The save, "sand": { at: when this box was started (ms), days: how many
// different days you've come by, day: the last of them, w, h, g: the box as
// grains@1 packs it, k: element in hand, r: brush radius, off: 1 if paused }.
const K = "sand", $ = s => document.querySelector(s), cv = $("canvas"), ctx = cv.getContext("2d");
const SIZES = [1, 3, 6, 12], ORDER = [2, 3, 4, 5, 6, 1, 0], SPOUTS = [2, 3, 6], held = new Map();
let S, B, img, px, sure, mine;

function start(fresh) {
  S = load(K, { k: 1, r: 3, days: 0 });
  show();
  const { clientWidth: W, clientHeight: H } = $("main");
  if (fresh || !S.g) {
    const c = Math.max(2, Math.ceil(Math.sqrt(W * H / 12e4)));
    Object.assign(S, { at: Date.now(), w: W / c | 0, h: H / c | 0, g: "", off: 0 });
  }
  B = box(S.w, S.h); B.unpack(S.g);
  cv.width = S.w; cv.height = S.h;
  img = ctx.createImageData(S.w, S.h); px = new Uint32Array(img.data.buffer);
  $("time").textContent = "started " + new Date(S.at).toLocaleDateString(undefined, { dateStyle: "medium" });
  fit(); keep();
}
function fit() {
  const { clientWidth: W, clientHeight: H } = $("main"), k = Math.min(W / S.w, H / S.h);
  cv.style.width = S.w * k + "px"; cv.style.height = S.h * k + "px";
  document.body.style.setProperty("--up", 60 - $("nav").offsetHeight + "px");
}
function keep() {
  const day = new Date().toDateString();
  if (S.day != day) S.day = day, S.days++;
  S.g = B.pack();
  try { mine = save(K, S); } catch {}
}
const rgb = c => `rgb(${c})`;
function show() {
  $("#kind").innerHTML = ORDER.map(k => `<button data-k=${k} aria-pressed=${S.k == k}><i style="background:${rgb(KINDS[k].c)}"></i>${KINDS[k].n}</button>`).join("");
  $("#size").innerHTML = SIZES.map((r, i) => `<button data-r=${r} aria-pressed=${S.r == r} aria-label="brush ${i + 1}"><i style="width:${r * 2 + 3}px;height:${r * 2 + 3}px"></i></button>`).join("") +
    `<button data-a=off>${S.off ? "play" : "pause"}</button><button data-a=clear>${sure ? "sure?" : "clear"}</button>`;
}
$("nav").onclick = e => {
  const { k, r, a } = e.target.closest("button")?.dataset || {}, yes = sure;
  clearTimeout(sure); sure = 0;
  if (k) S.k = +k;
  if (r) S.r = +r;
  if (a == "off") S.off = S.off ? 0 : 1;
  if (a == "clear") {
    if (yes) return start(1);
    sure = setTimeout(() => { sure = 0; show(); }, 3e3);
  }
  show();
};

const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * S.w | 0, (e.clientY - r.top) / r.height * S.h | 0]; };
const draw = (a, b) => B.paint(...a, ...b, S.r, S.k);
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const p = at(e); held.set(e.pointerId, p); draw(p, p); };
cv.onpointermove = e => { const p = held.get(e.pointerId), q = at(e); if (p) draw(p, q), held.set(e.pointerId, q); };
cv.onpointerup = cv.onpointercancel = e => held.delete(e.pointerId);

// 120 steps a second whatever the screen does, so it pours the same everywhere.
let last = 0, due = 0;
function frame(t) {
  due = Math.min(4, due + (t - last) * .12); last = t;
  for (; due >= 1; due--) {
    for (const p of held.values()) if (KINDS[S.k].f != null) draw(p, p);
    if (S.off) continue;
    SPOUTS.forEach((k, i) => {
      const x = (S.w * (i + 1) / 4 | 0) + Math.random() * 5 - 2 | 0;
      if (!B.g[x] && Math.random() < .5) B.g[x] = k;
    });
    B.step();
  }
  for (let i = 0; i < px.length; i++) {
    const k = B.g[i], c = KINDS[k].c;
    px[i] = 255 << 24 | c[2] << 16 | (k == 5 ? 60 + Math.random() * 150 : c[1]) << 8 | c[0];
  }
  ctx.putImageData(img, 0, 0);
  requestAnimationFrame(frame);
}
start(); requestAnimationFrame(frame);
onresize = fit;
// Only the tab you're looking at writes. Coming back to a tab, it picks up
// whatever another one did to the box meanwhile.
setInterval(() => document.hidden || keep(), 5e3);
document.onvisibilitychange = () => document.hidden ? keep() : mine && localStorage[K] != mine && start();
onpagehide = () => document.hidden || keep();
