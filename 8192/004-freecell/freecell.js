// #004 Freecell: the numbered deals from the old Windows game. Once the hard
// part is over it plays the rest out itself.
import { RANKS, SUITS, red } from "/8192/kit/cards@1.js";
import { table, run, room, fits, can, play, over, won, easy, solve, stuck } from "/8192/kit/freecell@1.js";
import { load, save } from "/8192/kit/ladder@1.js";

// The save, "freecell": { n: deal number, m: its moves so far (the table is
// replayed from these), won: every deal you've beaten, k: streak, b: best }.
const K = "freecell", $ = s => document.querySelector(s), main = $("main"), say = t => $("p").textContent = t;
let S, T, W, sel, drag, sure, busy, tap = {};

for (let i = 0; i < 8; i++) main.insertAdjacentHTML("beforeend", `<div class=s>${i < 4 ? "" : SUITS[i - 4]}</div>`);
const slots = document.querySelectorAll(".s"), cards = Array.from({ length: 52 }, (_, c) => {
  const e = document.createElement("div"), s = SUITS[c & 3];
  e.className = red(c) ? "c r" : "c";
  e.innerHTML = `<b>${RANKS[c >> 2]}${s}</b><i>${s}</i>`;
  main.append(e);
  return e;
});

// Where card i of pile p goes. Long columns squeeze to stay on the screen.
const top = () => W * 1.4 + 12;
const at = (p, i) => p < 8 ? [p * W + (p > 3 ? W * .75 : 0), 0]
  : [(p - 8) * W * 7.75 / 7, top() + i * Math.min(W * .52, (main.clientHeight - top() - W * 1.4) / Math.max(1, T[p].length - 1))];
const put = (e, [x, y]) => e.style.transform = `translate(${x}px,${y}px)`;
function draw(late = []) {
  // Shaded by what you could carry onto another card; an empty column takes half.
  const most = room(T, 0);
  T.forEach((l, p) => l.forEach((c, i) => {
    const e = cards[c], k = late.indexOf(c), q = p > 7 && l.length - i <= run(T, p);
    e.classList.toggle("q", q);
    e.classList.toggle("m", q && l.length - i <= most);
    e.classList.remove("up");
    e.classList.toggle("on", !!sel && sel[0] == p && i >= l.length - sel[1]);
    e.style.transitionDelay = k < 0 ? "" : k * 60 + 120 + "ms";
    e.style.zIndex = i + (p < 8 ? 100 : 0);
    put(e, at(p, i));
  }));
}
function size() {
  W = Math.min((innerWidth - 12) / 8.75, main.clientHeight / 5.8, 96);
  document.body.style.setProperty("--w", W + "px");
  slots.forEach((e, i) => put(e, at(i, 0)));
  draw();
}

const record = () => `${S.won.length} beaten, streak ${S.k}, best ${S.b}`;
function look(t, wait) {
  const w = won(T);
  sel = 0;
  main.classList.toggle("won", w && !busy);
  if (w) $("svg").style.transform = "";
  $("input").value = S.n;
  $("#undo").disabled = $("#again").disabled = !S.m.length || w || busy;
  say(t || (w ? `Deal ${S.n} beaten. ${record()}.` : S.m.length ? ""
    : S.n == 11982 ? "The one deal nobody can win. Good luck." : S.won.includes(S.n) ? "You've beaten this one before."
    : S.won[0] ? record() : "Drag a card, or tap it and then where it goes."));
  clearTimeout(look.t);
  if (!w && !busy) look.t = setTimeout(judge, 250, wait);
}
// Is it won, or stuck? The searches can take a moment, so this waits until the
// card has landed, and until you've let go of the next one. After an undo it
// lets you make a move before it finishes for you.
function judge(wait) {
  if (drag) return look.t = setTimeout(judge, 250, wait);
  const line = !wait && (easy(T) || over(T)) && solve(T);
  if (line) finish(line);
  else if (stuck(T)) say("No move left gets you anywhere. Undo a few?");
}
function keep() {
  if (won(T) && !S.done) {
    S.done = 1;
    S.b = Math.max(S.b, ++S.k);
    if (!S.won.includes(S.n)) S.won.push(S.n);
  }
  try { save(K, S); } catch {}
}
function start(n) {
  clearTimeout(busy); busy = 0;
  if (n) {
    if (S.m.length && !S.done && n != S.n) S.k = 0;
    Object.assign(S, { n, m: [], done: 0 });
  } else S = load(K, { n: 0, m: [], won: [], k: 0, b: 0 });
  if (!S.n) S.n = any();
  T = table(S.n);
  S.m.forEach(m => play(T, m));
  sel = 0;
  if (n) keep();
  size(); look();
}
const any = () => { const n = 1 + Math.random() * 32e3 | 0; return n == 11982 ? 1 : n; };
function move(m) {
  S.m.push(m);
  tap = {};
  sel = 0;
  draw(play(T, m));
  keep(); look();
}
// The whole ending is saved first, then shown a move at a time.
function finish(todo) {
  const shown = T;
  T = T.map(l => [...l]);
  todo.forEach(m => { S.m.push(m); play(T, m); });
  keep();
  T = shown; busy = 1; look("You've got this one. Finishing it for you.");
  (function next() {
    if (!todo.length) { busy = 0; return look(); }
    const sent = play(T, todo.shift());
    draw(sent);
    busy = setTimeout(next, 260 + sent.length * 60);
  })();
}
// Giving up on a deal takes two presses.
function ask(b, t, f) {
  const yes = sure == b || !S.m.length || S.done;
  sure = yes ? 0 : b;
  yes ? f() : say(t + " Press again if you're sure.");
}
const leave = (b, n) => ask(b, S.k ? `Leaving ends your streak of ${S.k}.` : `Give up on ${S.n}?`, () => start(n));
$("#new").onclick = () => leave("new", any());
$("#again").onclick = () => ask("again", "Back to the first move?", () => start(S.n));
const undo = $("#undo").onclick = () => {
  if (!S.m.length || S.done || busy) return;
  S.m.pop();
  T = table(S.n);
  S.m.forEach(m => play(T, m));
  sel = 0; draw(); keep(); look("", 1);
};
$("form").onsubmit = e => {
  e.preventDefault();
  $("input").blur();
  const n = +$("input").value;
  n > 0 && n <= 32e3 && n % 1 == 0 ? leave("n" + n, n) : say("Deals go from 1 to 32000.");
};
onkeydown = e => { if (e.key == "z" && (e.ctrlKey || e.metaKey)) e.preventDefault(), undo(); };

// Drag a card, throw it, or tap it and then where it goes. Tap twice and it
// picks a place itself. A buried card brings the ordered run on top of it.
const xy = e => { const r = main.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function pile([x, y]) {
  if (y > top() - 6) return 8 + Math.max(0, Math.min(7, x / (W * 7.75 / 7) | 0));
  const p = x < W * 4 ? x / W | 0 : 4 + ((x - W * 4.75) / W | 0);
  return Math.max(0, Math.min(7, p));
}
main.onpointerdown = e => {
  if (busy || drag || S.done) return;
  sure = 0;
  const q = xy(e), p = pile(q), l = T[p];
  let i = l.length - 1;
  while (i > 0 && at(p, i)[1] > q[1]) i--;
  const n = l.length && q[1] < at(p, i)[1] + W * 1.4 ? Math.min(l.length - i, run(T, p)) : 0;
  main.setPointerCapture(e.pointerId);
  drag = { q, p, n: p > 3 && p < 8 ? 0 : n, id: e.pointerId, s: [] };
};
main.onpointermove = e => {
  const [x, y] = xy(e);
  $("svg").style.transform = !main.classList.contains("won") && x < W * 4.4 ? "scaleX(-1)" : "";
  if (drag?.id != e.pointerId || !drag.n) return;
  const dx = x - drag.q[0], dy = y - drag.q[1], { p, n } = drag;
  if (!drag.go && Math.hypot(dx, dy) < 7) return;
  if (!drag.go) drag.go = 1, sel = 0, draw();
  drag.s.push([x, y, e.timeStamp]);
  T[p].slice(-n).forEach((c, i) => {
    const [a, b] = at(p, T[p].length - n + i);
    cards[c].classList.add("up");
    cards[c].style.zIndex = 200 + i;
    put(cards[c], [a + dx, b + dy]);
  });
};
main.onpointerup = main.onpointercancel = e => {
  if (drag?.id != e.pointerId) return;
  const { p, n, go, q, s } = drag, now = e.timeStamp;
  drag = 0;
  if (e.type == "pointercancel") return draw();
  if (go) {
    // Drop on the nearest pile that will have it, judged by the card's middle.
    const [x, y] = xy(e), [a, b] = at(p, T[p].length - n), mx = a + x - q[0], my = b + y - q[1] + W * .7;
    const near = T.map((_, to) => [Math.abs(at(to, 0)[0] - mx), to]).filter(([d, to]) => d < W * .8 && (my < top()) == to < 8).sort((a, b) => a[0] - b[0]).map(d => d[1]);
    // Still moving at a fair clip over the last tenth of a second: a throw.
    const [x0, y0, t0] = s.find(m => now - m[2] < 100) || [x, y], v = [x - x0, y - y0];
    if (Math.hypot(...v) > W * .01 * (now - t0)) near.unshift(...aim(mx, my, v));
    const to = near.find(to => can(T, p, n, to));
    if (to != null) return move([p, n, to]);
    draw();
    return full(p, n, near);
  }
  const to = pile(q);
  if (tap.p == p && now - tap.t < 350) {
    tap = {};
    if (n) {
      const to = best(p, n);
      if (to != null) return move([p, n, to]);
      sel = 0; draw();
      return full(p, n, [...T.keys()]) || say("Nowhere for that to go.");
    }
  }
  tap = { p, t: now };
  if (sel && sel[0] != to) {
    for (let k = sel[1]; k; k--) if (can(T, sel[0], k, to)) return move([sel[0], k, to]);
    if (full(...sel, [to])) return;
  }
  sel = sel && sel[0] == p && sel[1] == n ? 0 : n && [p, n];
  draw();
};
// The piles a throw from there could mean, best first: whatever it's right on
// top of, then by how far off the line their end card is. Distance only
// settles close calls.
const aim = (x, y, [vx, vy]) => T.map((l, to) => {
  const [a, b] = at(to, Math.max(0, l.length - 1)), dx = a - x, dy = b + W * .7 - y;
  const off = Math.abs(Math.atan2(vx * dy - vy * dx, vx * dx + vy * dy));
  return [Math.abs(dx) < W * .4 && Math.abs(dy) < W ? -1 : off < .9 ? off + Math.hypot(dx, dy) / W / 60 : 9, to];
}).filter(d => d[0] < 9).sort((a, b) => a[0] - b[0]).map(d => d[1]);
// Where a double tap goes: home, else onto a card, else to a cell if it's one
// card out of a column, else to an empty column (unless that changes nothing).
function best(p, n) {
  const ok = to => can(T, p, n, to), cols = [8, 9, 10, 11, 12, 13, 14, 15];
  return [4, 5, 6, 7].find(ok) ?? cols.find(to => T[to].length && ok(to))
    ?? (p > 7 ? [0, 1, 2, 3].find(ok) : null) ?? (p < 4 || n < T[p].length ? cols.find(ok) : null);
}
// Right place, too many cards: say so, since it looks like a legal move.
function full(p, n, near) {
  const to = near.find(to => fits(T, p, n, to) && !can(T, p, n, to));
  if (to != null) say(`That's ${n} cards. You have room to move ${room(T, to)}.`);
  return to != null;
}
onresize = size;
document.onvisibilitychange = () => { if (!document.hidden && !busy && localStorage[K] != JSON.stringify(S)) start(); };
start();
