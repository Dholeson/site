// #002 Familiar, out and about. Once one has hatched, the shell loads this on
// every 8192 page: it trots along the bottom after your pointer, taps pass
// straight through it, it gains xp for the first visit each day to each
// edition, it cheers live when that edition's buddy.json numbers rise, and
// now and then it says something from talk.json (never a question out here).
import { genome, draw } from "/8192/kit/critter@1.js";
import { pick, fill } from "/8192/kit/talk@1.js";
const S = JSON.parse(localStorage.familiar), G = genome(S.seed), Z = 64, day = new Date().toDateString();
const id = (location.pathname.match(/\/8192\/(\d{3}-[a-z0-9-]+)/) || [])[1];
const xp = n => { const s = JSON.parse(localStorage.familiar); s.xp = (s.xp || 0) + n; s.v = { ...s.v, [id]: day }; S.v = s.v; localStorage.familiar = JSON.stringify(s); };
const grow = .6 + Math.min(.4, Math.floor(Math.sqrt((S.xp || 0) / 5)) * .04);
const host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>:host{all:initial}div{position:fixed;left:0;bottom:60px;z-index:2147483646;pointer-events:none;font:13px system-ui;width:${Z}px}
p{position:absolute;bottom:${Z}px;margin:0;background:#fff;color:#333;border:1px solid #333;border-radius:8px;padding:2px 6px;white-space:nowrap}</style>
<div><p></p><canvas width=${Z * 2} height=${Z * 2} style="width:${Z}px"></canvas></div>`;
document.body.append(host);
const box = root.querySelector("div"), bub = root.querySelector("p"), g = root.querySelector("canvas").getContext("2d");
let x = innerWidth - Z - 16, to = x;
addEventListener("pointermove", e => to = e.clientX - Z / 2, { passive: true });
addEventListener("pointerdown", e => to = e.clientX - Z / 2, { passive: true });
let hop = 0;
const say = s => { bub.textContent = `${S.name}: ${s}`; bub.hidden = false; hop = 1; clearTimeout(say.h); say.h = setTimeout(() => bub.hidden = true, 6e3); };
say(`ooh, ${document.title}!` + (id && S.v?.[id] != day ? (xp(10), " +10 xp") : ""));
if (id) fetch(`/8192/data/${id}/buddy.json`).then(r => r.json()).then(b => {
  const peek = p => { try { const v = p.split(".").reduce((o, k) => o[k], JSON.parse(localStorage[b.key])); return Array.isArray(v) ? v.length : +v || 0; } catch { return 0; } };
  const last = b.watch.map(w => peek(w.p));
  setInterval(() => b.watch.forEach((w, i) => { const n = peek(w.p); if (n > last[i]) xp(1), say(w.t.replace("#", n - last[i])); last[i] = n; }), 2e3);
}).catch(() => {});
fetch("/8192/data/002-familiar/talk.json").then(r => r.json()).then(T => setInterval(() => {
  const s = JSON.parse(localStorage.familiar), m = s.mem || {}, c = { ...m, name: s.name, you: m.nm || "you", hour: new Date().getHours(), day: new Date().getDay(), page: id || "hub", out: 1 };
  const l = Math.random() < .2 && pick(T.filter(l => !l.ask), c, s.said);
  if (l) s.said = { ...s.said, [l.id]: Date.now() }, localStorage.familiar = JSON.stringify(s), say(fill(l.t, c));
}, 6e4)).catch(() => {});
function frame(t) {
  to = Math.max(0, Math.min(innerWidth - Z, to));
  const v = Math.max(-2, Math.min(2, (to - x) * .03));
  box.style.transform = `translateX(${x += v}px)`;
  bub.style.cssText = x > innerWidth / 2 ? "right:0" : "left:0";
  g.clearRect(0, 0, Z * 2, Z * 2);
  draw(g, G, { x: Z, y: Z * 2 - Z * .65 * grow, size: Z * 1.3 * grow, t, mood: .9, look: v / 2, hop: Math.max(hop *= .97, Math.abs(v) > .4) * Math.abs(Math.sin(t / 90)), hat: S.hg });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
