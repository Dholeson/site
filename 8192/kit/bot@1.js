// A placement bot for a well: tries every rotation and column of the piece,
// scores the result, and returns the best [r, x]. skill 0..1 sets how much
// noise clouds its judgement and how hard it chases 4-line clears.
import { W, H, fits, drop, lock } from "./well@1.js";
export function score(b, n, skill) {
  let agg = 0, holes = 0, bump = 0, prev, h;
  for (let x = 0; x < W; x++) {
    h = 0;
    for (let y = 0; y < H; y++) if (b[y][x]) h ||= H - y; else if (h) holes++;
    agg += h; if (x) bump += Math.abs(h - prev); prev = h;
  }
  // A skilled bot keeps the right column open and saves up for big clears.
  return -.51 * agg - 3.6 * holes - .18 * bump + [0, .8 - skill, 1, 2, 3 + 9 * skill][n]
    - (agg > 70 ? 0 : skill * h * 1.5);
}
export function plan(b, p, skill, rand = Math.random) {
  let best = [-1e9, 0, p.x];
  for (let r = 0; r < 4; r++) for (let x = -2; x < W; x++) {
    const q = { ...p, r, x };
    if (!fits(b, q)) continue;
    const c = b.map(row => [...row]), n = lock(c, drop(c, q));
    const s = score(c, n, skill) + (rand() - .5) * (1 - skill) * 3;
    if (s > best[0]) best = [s, r, x];
  }
  return best.slice(1);
}
