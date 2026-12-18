// The seven 4-cell pieces (I O T S Z J L) as [x,y] cells in an n×n box,
// with all four clockwise rotations, and a fair 7-bag randomizer.
const SRC = { I: [4, "01112131"], O: [2, "00100111"], T: [3, "10011121"], S: [3, "10200111"],
  Z: [3, "00101121"], J: [3, "00011121"], L: [3, "20011121"] };
export const NAMES = Object.keys(SRC);
export const SHAPES = NAMES.map(k => {
  const [n, s] = SRC[k], r = [s.match(/../g).map(([x, y]) => [+x, +y])];
  for (let i = 1; i < 4; i++) r.push(r[i - 1].map(([x, y]) => [n - 1 - y, x]));
  return r;
});
export function bag(rand = Math.random) {
  let b = [];
  return () => {
    if (!b.length) {
      b = [0, 1, 2, 3, 4, 5, 6];
      for (let i = 6; i; i--) { const j = rand() * (i + 1) | 0; [b[i], b[j]] = [b[j], b[i]]; }
    }
    return b.pop();
  };
}
