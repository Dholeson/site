// A little creature grown from a seed: a seeded random source, a genome
// (colour, shape, ears, tail, eyes, markings) and a canvas drawing of it in
// a mood. Pass any 2D context; nothing touches the DOM at load.
export function rng(seed) {
  let h = 1779033703;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19;
  return () => {
    h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
export function genome(seed) {
  const r = rng(seed), pick = a => a[r() * a.length | 0];
  return { hue: r() * 360 | 0, sat: 35 + r() * 50 | 0, w: .4 + r() * .14, h: .36 + r() * .14,
    ears: pick(["cat", "round", "long", "antenna", "none"]), tail: pick(["curl", "tuft", "fin", "none"]),
    eye: .045 + r() * .04, gap: .13 + r() * .1, cheek: r() < .6, feet: r() < .7,
    spots: Array.from({ length: r() * 6 | 0 }, () => [r() - .5, r() - .5, .04 + r() * .07]) };
}
// s: x, y and size in pixels, t (ms, drives breathing and wagging), mood
// 0..1 (sad to delighted), look -1..1, blink, hop 0..1, hat (a glyph).
export function draw(g, G, { x = 0, y = 0, size = 100, t = 0, mood = 1, look = 0, blink = 0, hop = 0, hat = "" } = {}) {
  const b = Math.sin(t / 700) * .02, w = G.w * (1 + b), h = G.h * (1 - b), wag = Math.sin(t / (400 - 250 * mood)) * mood;
  const c = l => `hsl(${G.hue} ${G.sat}% ${l}%)`, path = f => { g.beginPath(); f(); g.fill(); g.stroke(); };
  g.save(); g.translate(x, y - hop * size * .3); g.scale(size, size);
  g.lineWidth = .02; g.lineJoin = g.lineCap = "round"; g.strokeStyle = c(18); g.fillStyle = c(48);
  const tx = w * .85, ty = h * .4, e = .14 * wag;
  if (G.tail == "curl") path(() => { g.arc(tx + .12, ty - .1 + e, .09, 0, 7); g.moveTo(tx + .05, ty - .1); g.arc(tx + .12, ty - .1 + e, .03, 0, 7); });
  if (G.tail == "tuft") { g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + .2, ty, tx + .22, ty - .15 + e); g.stroke(); path(() => g.arc(tx + .22, ty - .17 + e, .06, 0, 7)); }
  if (G.tail == "fin") path(() => { g.moveTo(tx - .05, ty - .1); g.lineTo(tx + .2, ty - .2 + e); g.lineTo(tx + .12, ty + .08); });
  for (const s of [-1, 1]) {
    const ex = s * w * .55, ey = -h * .8;
    if (G.ears == "cat") path(() => { g.moveTo(ex - .1, ey + .1); g.lineTo(ex + s * .04, ey - .14); g.lineTo(ex + .1, ey + .1); });
    if (G.ears == "round") path(() => g.arc(ex, ey, .09, 0, 7));
    if (G.ears == "long") path(() => g.ellipse(ex * 1.2, ey - .05, .06, .17, s * (.4 + wag * .1), 0, 7));
    if (G.ears == "antenna" && s < 0) { g.beginPath(); g.moveTo(0, -h); g.quadraticCurveTo(.05, -h - .1, wag * .05, -h - .2); g.stroke(); path(() => g.arc(wag * .05, -h - .22, .04, 0, 7)); }
  }
  if (G.feet) for (const s of [-1, 1]) path(() => g.ellipse(s * w * .45, h * .9, .1, .06, 0, 0, 7));
  g.fillStyle = c(64); path(() => g.ellipse(0, 0, w, h, 0, 0, 7));
  g.save(); g.clip(); g.fillStyle = c(54);
  for (const [a, d, r] of G.spots) { g.beginPath(); g.arc(a * w * 1.8, d * h * 1.8, r, 0, 7); g.fill(); }
  g.fillStyle = c(80); g.beginPath(); g.ellipse(0, h * .5, w * .6, h * .45, 0, 0, 7); g.fill(); g.restore();
  const lx = look * .04, ey = -h * .15;
  g.fillStyle = c(12);
  for (const s of [-1, 1]) {
    const ex = s * G.gap + lx;
    if (blink) { g.beginPath(); g.moveTo(ex - G.eye, ey); g.lineTo(ex + G.eye, ey); g.stroke(); continue; }
    g.beginPath(); g.arc(ex, ey, G.eye, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(ex - G.eye * .3, ey - G.eye * .3, G.eye * .35, 0, 7); g.fill(); g.fillStyle = c(12);
  }
  if (G.cheek) { g.fillStyle = "#f6808060"; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * (G.gap + .08) + lx, ey + .08, .05, .03, 0, 0, 7); g.fill(); } }
  g.beginPath(); g.moveTo(lx - .06, ey + .1); g.quadraticCurveTo(lx, ey + .1 + (mood - .4) * .14, lx + .06, ey + .1); g.stroke();
  if (hat) { g.font = ".3px sans-serif"; g.textAlign = "center"; g.fillText(hat, 0, -h + .05); }
  g.restore();
}
