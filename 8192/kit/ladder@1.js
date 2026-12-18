// A rating ladder: Elo against an opponent's rating, with levels and XP
// read straight off the rating, and a small localStorage save.
export const expected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));
export const rate = (a, b, score, k = 40) => Math.round(a + k * (score - expected(a, b)));
export const level = r => Math.max(1, Math.floor((r - 800) / 50));
export const xp = r => (((r - 800) % 50) + 50) % 50 * 2;
export function load(key, d) {
  try { return { ...d, ...JSON.parse(localStorage[key]) }; } catch { return d; }
}
export const save = (key, v) => localStorage[key] = JSON.stringify(v);
