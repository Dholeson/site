// A 10×22 well (top 2 rows hidden): collision, rotation with the standard
// wall kicks, hard drop, locking with line clears, and garbage rows.
import { SHAPES } from "./bag@1.js";
export const W = 10, H = 22;
// Clockwise kicks out of rotation 0..3 as (x, y-up) pairs, each digit +2.
// Counter-clockwise into r is the clockwise kick out of r, negated.
const KICK = ["12132010 32312434 32332030 12112414", "02320134 12421441 42124310 32023003"]
  .map(t => t.split(" ").map(s => [0, 0, ...[...s].map(c => c - 2)]));
export const well = () => Array.from({ length: H }, () => Array(W).fill(0));
export const spawn = t => ({ t, r: 0, x: t == 1 ? 4 : 3, y: 0 });
export const cells = p => SHAPES[p.t][p.r].map(([x, y]) => [p.x + x, p.y + y]);
export const fits = (b, p) => cells(p).every(([x, y]) => x >= 0 && x < W && y < H && !(y >= 0 && b[y][x]));
export function rotate(b, p, d) {
  const r = (p.r + d + 4) % 4, k = KICK[+(p.t == 0)][d > 0 ? p.r : r];
  for (let i = 0; i < 10; i += 2) {
    const q = { ...p, r, x: p.x + k[i] * d, y: p.y - k[i + 1] * d };
    if (fits(b, q)) return q;
  }
}
export function drop(b, p) {
  while (fits(b, { ...p, y: p.y + 1 })) p = { ...p, y: p.y + 1 };
  return p;
}
// Writes the piece into the well (cell = piece type + 1), clears full rows,
// and returns how many it cleared.
export function lock(b, p) {
  for (const [x, y] of cells(p)) if (y >= 0) b[y][x] = p.t + 1;
  const keep = b.filter(r => !r.every(Boolean)), n = H - keep.length;
  b.splice(0, H, ...well().slice(0, n), ...keep);
  return n;
}
// Pushes n garbage rows (value 8) in from the bottom, with a gap at column `hole`.
export function garbage(b, n, hole) {
  for (let i = 0; i < n; i++) { b.shift(); const r = Array(W).fill(8); r[hole] = 0; b.push(r); }
}
