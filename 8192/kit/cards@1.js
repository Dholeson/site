// A deck of cards as numbers: 0 to 51, rank = c >> 2 (0 is the ace), suit =
// c & 3 (clubs, diamonds, hearts, spades). deal(n) is the numbered deal from
// the old Windows FreeCell, so #617 here is the #617 you remember.
export const RANKS = "A 2 3 4 5 6 7 8 9 10 J Q K".split(" ");
export const SUITS = [..."♣♦♥♠"].map(s => s + "\uFE0E");
export const red = c => (c & 3) % 3 > 0;
export function deal(n, cols = 8) {
  const deck = Array.from({ length: 52 }, (_, i) => i), out = Array.from({ length: cols }, () => []);
  for (let i = 0; i < 52; i++) {
    n = n * 214013 + 2531011 & 0x7fffffff;
    const j = (n >> 16) % (52 - i);
    out[i % cols].push(deck[j]);
    deck[j] = deck[51 - i];
  }
  return out;
}
