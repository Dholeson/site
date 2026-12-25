// FreeCell's rules, no DOM. A table is 16 piles of cards@1 numbers, top card
// last: 0-3 the cells, 4-7 home (one per suit), 8-15 the columns. A move is
// [from, how many, to], or 0 for "send everything home".
import { deal, red } from "./cards@1.js";
export const table = n => [...Array.from({ length: 8 }, () => []), ...deal(n)];
const sits = (c, d) => (c >> 2) + 1 == d >> 2 && red(c) != red(d);
const free = (s, a, b) => s.slice(a, b).filter(p => !p.length).length;
// How many cards at the end of a column are in order, so can move as one.
export function run(s, p) {
  const l = s[p];
  let n = l.length && 1;
  while (n && l.length > n && sits(l.at(-n), l.at(-n - 1))) n++;
  return p < 8 ? Math.min(n, 1) : n;
}
// How many cards the empty spaces let you carry there.
export const room = (s, to) => (free(s, 0, 4) + 1) * 2 ** (free(s, 8, 16) - (to > 7 && !s[to].length));
export const fits = (s, p, n, to) => {
  const c = s[p].at(-n), d = s[to].at(-1);
  return p != to && (p < 4 || p > 7) && n > 0 && n <= run(s, p) && (
    to < 4 ? n == 1 && d == null : to < 8 ? n == 1 && to - 4 == (c & 3) && s[to].length == c >> 2 : d == null || sits(c, d));
};
export const can = (s, p, n, to) => fits(s, p, n, to) && (to < 8 || n <= room(s, to));
// Sends cards home and says which, in order. Unless `all`, only those nothing
// left on the table could still want to sit on.
export function sweep(s, all) {
  const out = [];
  for (let hit = 1; hit;) {
    hit = 0;
    s.forEach((l, p) => {
      const c = l.at(-1), r = c >> 2, k = red(c) ? [4, 7] : [5, 6];
      if ((p < 4 || p > 7) && c != null && s[4 + (c & 3)].length == r && (all || r < 2 || k.every(h => s[h].length >= r)))
        s[4 + (c & 3)].push(l.pop()), out.push(c), hit = 1;
    });
  }
  return out;
}
export const won = s => s.slice(4, 8).every(l => l.length == 13);
// True once the rest can go home with no more shuffling. Sending a card
// home never blocks another, so trying it is proof.
export function over(s) {
  const t = s.map(l => [...l]);
  sweep(t, 1);
  return won(t);
}
// Plays a move and whatever goes home because of it; returns those cards.
export function play(s, m) {
  if (m) s[m[2]].push(...s[m[0]].splice(-m[1]));
  return sweep(s, !m);
}
// What's on top of a column's deepest trapped card (one with a higher card
// somewhere above it), as the lengths of its ordered runs, top run first.
export function dig(l) {
  let i = l.findIndex((c, i) => l.slice(i + 1).some(d => d >> 2 > c >> 2)), n = 0;
  const out = [];
  if (i >= 0) for (let j = l.length; --j > i;) if (n++, j == i + 1 || !sits(l[j], l[j - 1])) out.push(n), n = 0;
  return out;
}
// Can runs that long be cleared with c empty cells and e empty columns? The
// last one only has to fit in what you can carry; each before it uses up
// cells or a column.
const clear = ([n = 0, ...rest], c, e) => rest.length
  ? n <= c && clear(rest, c - n, e) || e > 0 && n <= (c + 1) * 2 ** (e - 1) && clear(rest, c, e - 1)
  : n <= (c + 1) * 2 ** e;
// The hard part is behind you: you can carry 8 or more, and that's enough to
// dig out any column. Not proof of a win; solve() is.
export const easy = s => room(s, 0) > 7 && s.slice(8).every(l => clear(dig(l), free(s, 0, 4), free(s, 8, 16)));
// The same table whichever cell or column things are in.
const key = s => s.slice(0, 4).map(l => l[0]).sort() + "|" + s.slice(8).map(l => l.join()).sort().join("|");
// Every legal move. One empty cell or column is as good as another.
const moves = s => s.flatMap((_, p) => s.flatMap((l, to) =>
  !l.length && (to < 4 || to > 7) && s.findIndex((e, i) => !e.length && i >= (to & 8)) < to ? []
    : Array.from({ length: run(s, p) }, (_, i) => [p, run(s, p) - i, to]).filter(m => can(s, ...m))));
// Looks for a winning line and returns its moves, or null if there isn't one
// or `cap` positions weren't enough. Tries the tidiest table first: cards home,
// spaces open, low cards not buried.
export function solve(s, cap = 3e3) {
  const q = [], seen = new Set();
  const add = (s, line, g) => {
    const cols = s.slice(8), k = key(s);
    if (seen.has(k)) return;
    seen.add(k);
    let f = 240 + g * .3 + 2 * (4 - free(s, 0, 4)) - 3 * free(s, 8, 16);
    for (const l of cols) {
      let low = 99;
      for (const c of l) f += c >> 2 > low ? 2 : 0, low = Math.min(low, c >> 2);
    }
    for (let k = 0; k < 4; k++) {
      const n = s[4 + k].length;
      f -= 4 * n;
      for (const l of cols) f += l.includes(n * 4 + k) ? l.length - 1 - l.indexOf(n * 4 + k) : 0;
    }
    (q[f | 0] ??= []).push([s, line, g]);
  };
  add(s, null, 0);
  while (cap--) {
    const b = q.find(b => b?.length);
    if (!b) return null;
    let [t, line, g] = b.pop();
    if (over(t)) {
      const out = won(t) ? [] : [0];
      for (; line; line = line[1]) out.unshift(line[0]);
      return out;
    }
    for (const m of moves(t)) {
      const u = t.map(l => [...l]);
      play(u, m);
      add(u, [m, line], g + 1);
    }
  }
  return null;
}
// True when no amount of shuffling gets anywhere: from here you can never send
// a card home or uncover a buried one. Tries every table you could reach, and
// says false if there are more than `cap`. A lost game with progress still to
// make isn't stuck.
export function stuck(s, cap = 1e3) {
  const seen = new Set(), todo = [s];
  for (const t of todo) {
    if (seen.has(key(t))) continue;
    if (seen.add(key(t)).size > cap) return false;
    for (const [p, n, to] of moves(t)) {
      if (to > 3 && to < 8 || p > 7 && n == run(t, p) && n < t[p].length) return false;
      const u = t.map(l => [...l]);
      u[to].push(...u[p].splice(-n));
      todo.push(u);
    }
  }
  return true;
}
