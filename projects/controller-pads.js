// Controller types for the controller tester: what each button is called on
// each kind of controller, where it sits, and a front-view drawing with every
// button in place.
//
// Browsers that recognise a controller give it the "standard" mapping: buttons
// in fixed positions (0 bottom face button, 1 right, 2 left, 3 top, 4/5
// bumpers, 6/7 triggers, 8/9 the two middle buttons, 10/11 stick clicks,
// 12-15 d-pad, 16 home, 17 an extra such as the touchpad) and axes 0-3 for
// the sticks. The mapping says where a button is, not what it's called, and
// anything connected through XInput reports itself as an Xbox 360 pad, so the
// type is guessed from the name and can be changed by hand.

export const HOME = 16;

const STICKS = ["Left stick", "Right stick"];
const DPAD = ["Up", "Down", "Left", "Right"];

export const TYPES = {
  xbox: {
    name: "Xbox",
    labels: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", ...STICKS, ...DPAD, "Xbox button", "Share"],
    short: { 10: "LS", 11: "RS", 16: "Xbox" },
    shape: "offset"
  },
  ps3: {
    name: "PlayStation 3",
    labels: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Select", "Start", "L3", "R3", ...DPAD, "PS button"],
    short: { 16: "PS" },
    shape: "level",
    glyphs: true,
    // No touchpad, and Select and Start sit side by side in the middle.
    mid: [[288, 150], [352, 150]],
    midSize: [24, 12],
    sixaxis: true          // a Sixaxis looks the same but has no rumble motors
  },
  ps4: {
    name: "PlayStation 4",
    labels: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Share", "Options", "L3", "R3", ...DPAD, "PS button", "Touchpad"],
    short: { 16: "PS" },
    shape: "level",
    glyphs: true
  },
  ps5: {
    name: "PlayStation 5",
    labels: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", ...DPAD, "PS button", "Touchpad"],
    short: { 16: "PS" },
    shape: "level",
    glyphs: true,
    // Browsers don't report the mute button, so the guided test asks about it.
    manual: [{
      ask: "Press the mute button",
      hint: "The small button below the PS button. Browsers don't report it, so watch its light: it should turn orange, and back off when you press it again.",
      ok: "The mute button lights up",
      fail: "The mute button doesn't light up"
    }]
  },
  switch: {
    name: "Switch Pro",
    labels: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "Minus", "Plus", ...STICKS, ...DPAD, "Home", "Capture"],
    short: { 10: "LS", 11: "RS" },
    shape: "switch"
  }
};

// Where each button is, for prompts in the guided test.
const WHERE = [
  "The bottom face button.", "The right face button.", "The left face button.", "The top face button.",
  "The left shoulder button.", "The right shoulder button.", "The left trigger.", "The right trigger.",
  "The small button left of centre.", "The small button right of centre.",
  "Push the left stick straight down until it clicks.", "Push the right stick straight down until it clicks.",
  "On the d-pad.", "On the d-pad.", "On the d-pad.", "On the d-pad.",
  "The round button in the middle. Windows, Steam or the browser may take it before this page sees it."
];
const WHERE_EXTRA = {
  xbox: "The small button below the middle.",
  ps4: "Press down on the touchpad until it clicks.",
  ps5: "Press down on the touchpad until it clicks.",
  switch: "The small square button left of Home."
};

export function guessType(id) {
  // Xbox first: "Xbox Wireless Controller" would match Sony's bare name below.
  if (/045e|xbox|xinput/i.test(id)) return "xbox";
  if (/0ce6|0df2|dualsense/i.test(id)) return "ps5";
  if (/0268|playstation\(r\)3|playstation 3|sixaxis|dualshock 3/i.test(id)) return "ps3";
  if (/054c|playstation|dualshock|wireless controller/i.test(id)) return "ps4";
  if (/057e|nintendo|pro controller|joy-?con/i.test(id)) return "switch";
  return "xbox";
}

// Buttons worth testing: a standard pad's buttons that this type has. A
// DualShock 3 picked by hand on a connection that reports a touchpad slot
// shouldn't be asked to press a touchpad.
export function usableCount(type, count, standard) {
  return standard ? Math.min(count, TYPES[type].labels.length) : count;
}

export function labelOf(type, i, standard) {
  if (!standard) return `Button ${i}`;
  return TYPES[type].labels[i] ?? `Button ${i}`;
}

export function whereOf(type, i, standard) {
  if (!standard) return "";
  if (i === 17) return WHERE_EXTRA[type] || "";
  return WHERE[i] ?? "";
}

// ---------- the drawing ----------

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// One silhouette for every type: a plain gamepad outline, 640 by 420.
const BODY = "M200 95C250 84 390 84 440 95C520 102 572 140 592 228C612 318 600 392 548 398" +
  "C508 402 484 372 460 336C446 316 428 318 400 318L240 318C212 318 194 316 180 336" +
  "C156 372 132 402 92 398C40 392 28 318 48 228C68 140 120 102 200 95Z";

// Positions of each cluster, by shape.
const SHAPES = {
  offset: {   // Xbox: left stick high, d-pad low
    ls: [190, 178], rs: [392, 262], dpad: [248, 262], face: [452, 178],
    mid: [[284, 176], [356, 176]], midSize: [24, 14], home: [320, 132],
    extra: { kind: "bar", at: [320, 214] }, stickText: [[0, 50], [54, 0]]
  },
  switch: {
    ls: [190, 178], rs: [392, 262], dpad: [248, 262], face: [452, 178],
    mid: [[272, 128], [368, 128]], midSize: [18, 18], home: [350, 172],
    extra: { kind: "square", at: [290, 172] }, stickText: [[0, 50], [54, 0]]
  },
  level: {    // PlayStation: d-pad and face buttons high, sticks low and level
    ls: [248, 268], rs: [392, 268], dpad: [180, 182], face: [460, 182],
    mid: [[226, 124], [414, 124]], midSize: [12, 24], home: [320, 238],
    extra: { kind: "pad", box: [258, 102, 124, 72] }, stickText: [[-54, 0], [54, 0]]
  }
};

function group(i, cls, title, inner) {
  return `<g class="b ${cls}" data-i="${i}"><title>${esc(title)}</title>${inner}</g>`;
}

function text(x, y, s, cls = "in") {
  return s ? `<text class="${cls}" x="${x}" y="${y}">${esc(s)}</text>` : "";
}

function rect(x, y, w, h) {
  return `<rect class="shape" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
}

// The PlayStation face symbols, drawn rather than typed.
function glyph(i, x, y) {
  const s = 7;
  if (i === 0) return `<path class="glyph" d="M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}"/>`;
  if (i === 1) return `<circle class="glyph" cx="${x}" cy="${y}" r="${s}"/>`;
  if (i === 2) return `<rect class="glyph" x="${x - s + 1}" y="${y - s + 1}" width="${2 * s - 2}" height="${2 * s - 2}"/>`;
  return `<path class="glyph" d="M${x} ${y - s}L${x + s} ${y + s - 2}L${x - s} ${y + s - 2}Z"/>`;
}

// `count` is how many buttons the controller reports: a button it doesn't
// report (the touchpad under XInput, say) is drawn but greyed out.
export function drawPad(type, count) {
  const t = TYPES[type];
  const g = SHAPES[t.shape];
  const name = i => t.labels[i];
  const short = i => (i in t.short ? t.short[i] : name(i));
  const missing = i => (i >= count ? " missing" : "");
  const parts = [`<path class="body" d="${BODY}"/>`];

  // Triggers (with a fill for how far they're pulled) and bumpers.
  [[6, 140, 128, "end"], [7, 425, 512, "start"]].forEach(([i, x, tx, anchor]) => {
    parts.push(group(i, "trig" + missing(i), name(i),
      rect(x, 22, 75, 36) + `<rect class="t-fill" x="${x + 2}" y="56" width="71" height="0"/>` +
      `<text class="out" x="${tx}" y="40" text-anchor="${anchor}">${esc(short(i))}</text>`));
  });
  [[4, 112], [5, 402]].forEach(([i, x]) => {
    parts.push(group(i, missing(i), name(i), rect(x, 64, 126, 20) + text(x + 63, 74, short(i))));
  });

  // Face buttons: bottom, right, left, top.
  const [fx, fy] = g.face;
  [[0, 0, 34], [1, 34, 0], [2, -34, 0], [3, 0, -34]].forEach(([i, dx, dy]) => {
    const x = fx + dx, y = fy + dy;
    const label = t.glyphs ? glyph(i, x, y) : text(x, y, short(i));
    parts.push(group(i, "face" + missing(i), name(i), `<circle class="shape" cx="${x}" cy="${y}" r="17"/>` + label));
  });

  // D-pad: four arms around a centre square.
  const [dx, dy] = g.dpad;
  const a = 22, l = 25;
  const arms = { 12: [dx - a / 2, dy - a / 2 - l, a, l], 13: [dx - a / 2, dy + a / 2, a, l],
                 14: [dx - a / 2 - l, dy - a / 2, l, a], 15: [dx + a / 2, dy - a / 2, l, a] };
  parts.push(`<rect class="hub" x="${dx - a / 2}" y="${dy - a / 2}" width="${a}" height="${a}"/>`);
  for (const [i, [x, y, w, h]] of Object.entries(arms)) parts.push(group(i, "arm" + missing(i), `D-pad ${name(i)}`, rect(x, y, w, h)));

  // The two middle buttons, labelled underneath.
  const [mw, mh] = t.midSize || g.midSize;
  (t.mid || g.mid).forEach(([x, y], k) => {
    const i = 8 + k;
    parts.push(group(i, "mid" + missing(i), name(i),
      rect(x - mw / 2, y - mh / 2, mw, mh) + text(x, y + mh / 2 + 12, short(i), "out")));
  });

  // Home.
  const [hx, hy] = g.home;
  parts.push(group(HOME, "home" + missing(HOME), name(HOME),
    `<circle class="shape" cx="${hx}" cy="${hy}" r="14"/>` + text(hx, hy + 26, short(HOME), "out")));

  // The extra button: touchpad, share or capture.
  const e = g.extra;
  if (t.labels.length <= 17) {
    // nothing there on this controller
  } else if (e.kind === "pad") {
    const [x, y, w, h] = e.box;
    parts.push(group(17, "extra" + missing(17), name(17), rect(x, y, w, h) +
      text(x + w / 2, y + h / 2, count > 17 ? "Touchpad" : "Touchpad (not reported)", count > 17 ? "in" : "in faint")));
  } else {
    const [x, y] = e.at;
    const [w, h] = e.kind === "bar" ? [20, 11] : [16, 16];
    parts.push(group(17, "extra" + missing(17), name(17),
      rect(x - w / 2, y - h / 2, w, h) + text(x, y + h / 2 + 12, short(17), "out")));
  }

  // Sticks: the ring is the stick click, the dot is where the stick is now.
  [[10, g.ls], [11, g.rs]].forEach(([i, [x, y]], k) => {
    const [tx, ty] = g.stickText[k];
    parts.push(group(i, "stick" + missing(i), name(i),
      `<circle class="shape" cx="${x}" cy="${y}" r="36"/>` +
      `<circle class="gate" cx="${x}" cy="${y}" r="26"/>` +
      `<circle class="dot" cx="${x}" cy="${y}" r="7" data-cx="${x}" data-cy="${y}"/>` +
      text(x + tx, y + ty, short(i), "out")));
  });

  return `<svg class="pad-svg" viewBox="0 0 640 420" role="img" aria-label="${esc(t.name)} controller">` +
    parts.join("") + `</svg>`;
}
