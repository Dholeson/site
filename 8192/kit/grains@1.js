// Falling grains: a w×h box of cells, one byte each, that fall, flow, burn
// and grow. Nothing but the byte is kept per cell, so a packed box comes back
// exactly as it was. The bottom is open and the sides are shut.
// A kind is { n: name, c: [r, g, b], d: weight (below 0 rises), f: how far it
// runs sideways (0 heaps up, none never moves), die: chance a step it goes out,
// on: { kind: [chance, what that turns into, what this turns into] } }.
export const KINDS = [
  { n: "erase", c: [0, 0, 0], d: 0 },
  { n: "wall", c: [136, 136, 136], d: 9 },
  { n: "sand", c: [238, 204, 128], d: 3, f: 0 },
  { n: "water", c: [48, 88, 255], d: 2, f: 6 },
  { n: "plant", c: [48, 208, 64], d: 9, on: { 3: [.3, 4, 4], 5: [.4, 5, 5] } },
  { n: "fire", c: [255, 96, 32], d: -1, f: 1, die: .03, on: { 3: [.6, 3, 0], 4: [.5, 5, 5], 6: [.5, 5, 5] } },
  { n: "oil", c: [150, 72, 40], d: 1, f: 3, on: { 5: [.4, 5, 5] } }
];
export function box(w, h, kinds = KINDS, rand = Math.random) {
  const g = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  let tick = 0;
  // One flat array per rule: this runs for every cell, 120 times a second.
  const heft = kinds.map(k => k.f == null ? 99 : k.d), run = kinds.map(k => k.f ?? -1), die = kinds.map(k => k.die || 0);
  const on = kinds.map(k => k.on && kinds.map((_, i) => k.on[i]));
  // Can a cell of weight d move into cell i? Into air, or slowly through
  // something lighter.
  const open = (i, d) => !g[i] || heft[g[i]] < d && d > 0 && seen[i] != tick && rand() < .5;
  const swap = (i, j) => { const t = g[i]; g[i] = g[j]; g[j] = t; seen[i] = seen[j] = tick; };
  function cell(x, y, i) {
    const k = g[i], d = heft[k], s = rand() < .5 ? 1 : -1;
    if (on[k]) {
      const v = rand() < .5, a = v ? x : x + s, b = v ? y + s : y, j = b * w + a;
      const r = a >= 0 && a < w && b >= 0 && b < h && on[k][g[j]];
      if (r) {
        if (rand() < r[0]) { g[j] = r[1]; g[i] = r[2]; seen[i] = seen[j] = tick; }
        return;
      }
    }
    if (run[k] < 0) return;
    const up = d < 0, to = y + (up ? -1 : 1);
    if (die[k] && rand() < die[k] || to < 0 || to >= h) return g[i] = 0;
    if (up && rand() < .5) return;
    const j = to * w + x, l = x > 0, m = x < w - 1;
    if (open(j, d)) return swap(i, j);
    for (let n = 0, q = s; n < 2; n++, q = -q) if ((q > 0 ? m : l) && open(j + q, d)) return swap(i, j + q);
    for (let t = 0, q = s; run[k] && t < 2; t++, q = -q) {
      const room = Math.min(run[k], q > 0 ? w - 1 - x : x);
      let n = 0;
      while (n < room && open(i + q * (n + 1), d)) n++;
      if (n) return swap(i, i + q * n);
    }
  }
  return {
    w, h, g,
    step() {
      tick = (tick + 1) % 256;
      for (let y = h; y--;) for (let n = 0; n < w; n++) {
        const x = tick & 1 ? n : w - 1 - n, i = y * w + x;
        if (g[i] && seen[i] != tick) cell(x, y, i);
      }
    },
    // A round brush dragged from one cell to another. What moves is sprinkled
    // into the gaps; what doesn't goes on solid, over anything.
    paint(x0, y0, x1, y1, r, k) {
      const loose = kinds[k].f != null, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) || 1;
      for (let s = 0; s <= n; s++) {
        const cx = Math.round(x0 + (x1 - x0) * s / n), cy = Math.round(y0 + (y1 - y0) * s / n);
        for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
          for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++)
            if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1 && (!loose || !g[y * w + x] && rand() < .1)) g[y * w + x] = k;
      }
    },
    // Runs of cells as text: a letter for the kind, then how many.
    pack() {
      let s = "";
      for (let i = 0, j; i < g.length; i = j) {
        for (j = i + 1; g[j] == g[i]; j++);
        s += String.fromCharCode(97 + g[i]) + (j - i);
      }
      return s;
    },
    unpack(s) {
      let i = 0;
      for (const [, k, n] of s.matchAll(/([a-z])(\d+)/g)) g.fill(k.charCodeAt() - 97, i, i += +n);
    }
  };
}
