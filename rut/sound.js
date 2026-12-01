// Tiny chiptune stings for wins, made with Web Audio oscillators (no files).
// Original note patterns. Only ever played right after a tap, so browsers
// allow the audio context to start.

let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);

// [midi note, start (beats), length (beats)], at 0.09 s per beat.
const STINGS = {
  tick: { wave: "square", gain: 0.05, notes: [[84, 0, 1]] },
  common: { wave: "square", gain: 0.06, notes: [[76, 0, 1], [83, 1, 2]] },
  uncommon: { wave: "square", gain: 0.06, notes: [[72, 0, 1], [76, 1, 1], [83, 2, 3]] },
  rare: { wave: "triangle", gain: 0.12, notes: [[71, 0, 1], [74, 1, 1], [78, 2, 1], [83, 3, 1], [86, 4, 4]] },
  legendary: { wave: "square", gain: 0.06, notes: [[67, 0, 1], [71, 1, 1], [74, 2, 1], [79, 3, 2], [78, 5, 1], [79, 6, 1], [83, 7, 1], [86, 8, 6], [91, 8, 6]] },
  level: { wave: "square", gain: 0.06, notes: [[64, 0, 1], [69, 1, 1], [73, 2, 1], [76, 3, 1], [81, 4, 3], [76, 7, 1], [81, 8, 5]] },
  timer: { wave: "triangle", gain: 0.14, notes: [[81, 0, 2], [81, 3, 2], [88, 6, 4]] }
};

export function play(name) {
  const s = STINGS[name];
  const a = s && audio();
  if (!a) return;
  const beat = 0.09;
  const t0 = a.currentTime + 0.02;
  for (const [n, start, len] of s.notes) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = s.wave;
    o.frequency.value = NOTE(n);
    const t = t0 + start * beat, end = t + len * beat;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(s.gain, t + 0.01);
    g.gain.setValueAtTime(s.gain, end - 0.03);
    g.gain.linearRampToValueAtTime(0, end);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(end + 0.02);
  }
}

export function buzz(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* not supported */ }
}
