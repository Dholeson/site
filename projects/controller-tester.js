// Controller tester: every button, both triggers, rumble, and the sticks.
//
// Buttons light up while held and stay marked once they have been pressed, so
// a full pass is "press everything once". Triggers report how far they travel.
// The stick plots and the two-second rest test are the old drift tester.
//
// Browsers that recognise a controller give it the "standard" mapping: 17
// buttons in fixed positions (0 bottom face button, 1 right, 2 left, 3 top,
// 4/5 bumpers, 6/7 triggers, 8 back, 9 start, 10/11 stick clicks, 12-15 d-pad,
// 16 home) and axes 0-3 for the sticks. Anything else is shown by number.

const DEADZONE = 0.08;      // below this, most games ignore the stick entirely
const TRAIL_MAX = 90;
const SAMPLE_MS = 2000;
const FULL_PRESS = 0.95;    // a trigger that reaches this has its full travel
const PRESSED = 0.5;        // an analog button counts as down past this
const HOME = 16;

// Names for each standard button, by the brand printed on the controller.
const FAMILIES = {
  xbox: {
    name: "Xbox layout",
    labels: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu",
             "L stick", "R stick", "Up", "Down", "Left", "Right", "Xbox", "Share"]
  },
  playstation: {
    name: "PlayStation layout",
    labels: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Share", "Options",
             "L3", "R3", "Up", "Down", "Left", "Right", "PS", "Touchpad"]
  },
  nintendo: {
    name: "Nintendo layout",
    labels: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "Minus", "Plus",
             "L stick", "R stick", "Up", "Down", "Left", "Right", "Home", "Capture"]
  }
};

function familyOf(id) {
  // Xbox first: "Xbox Wireless Controller" would match Sony's bare name below.
  if (/045e|xbox|xinput/i.test(id)) return FAMILIES.xbox;
  if (/054c|playstation|dualshock|dualsense|wireless controller/i.test(id)) return FAMILIES.playstation;
  if (/057e|nintendo|pro controller|joy-?con/i.test(id)) return FAMILIES.nintendo;
  // Xbox names are what most other pads (8BitDo, generic XInput) print too.
  return FAMILIES.xbox;
}

// Where each standard button sits in the drawing.
const LAYOUT = {
  shoulders: { left: [6, 4], right: [5, 7] },
  dpad: { up: 12, left: 14, right: 15, down: 13 },
  face: { up: 3, left: 2, right: 1, down: 0 },
  middle: [8, HOME, 9],
  clicks: [10, 11]
};

const state = {
  padIndex: null,
  padId: "",
  padKey: "",           // index and id: two identical pads share an id
  standard: true,
  count: 0,             // buttons this controller reports
  pressed: [],          // currently held
  tested: [],           // pressed at least once
  triggerPeak: [0, 0],
  trails: [[], []],
  peak: [0, 0],
  rest: [null, null],
  sampling: false
};

const els = {};
let keys = [];          // the button elements, by index

export function initControllerTester() {
  for (const id of [
    "status", "pad-name", "stage", "measure-btn", "reset-btn", "verdict", "no-support",
    "pad-map", "layout-name", "button-progress", "button-note", "triggers",
    "rumble-btn", "rumble-note", "results", "copy-btn", "copy-note"
  ]) els[id] = document.getElementById(id);

  els.canvases = [document.getElementById("stick-0"), document.getElementById("stick-1")];
  els.readouts = [0, 1].map(i => ({
    x:    document.getElementById(`r${i}-x`),
    y:    document.getElementById(`r${i}-y`),
    mag:  document.getElementById(`r${i}-mag`),
    peak: document.getElementById(`r${i}-peak`),
    rest: document.getElementById(`r${i}-rest`)
  }));
  els.trig = [0, 1].map(i => ({
    fill:   document.getElementById(`t${i}-fill`),
    mark:   document.getElementById(`t${i}-peak-mark`),
    name:   document.getElementById(`t${i}-name`),
    value:  document.getElementById(`t${i}-value`),
    peak:   document.getElementById(`t${i}-peak`),
    status: document.getElementById(`t${i}-status`)
  }));

  if (!("getGamepads" in navigator)) {
    els["no-support"].hidden = false;
    els.stage.hidden = true;
    return;
  }

  els.canvases.forEach(fitCanvas);
  window.addEventListener("resize", () => els.canvases.forEach(fitCanvas));

  window.addEventListener("gamepadconnected", e => { state.padIndex = e.gamepad.index; });
  window.addEventListener("gamepaddisconnected", e => {
    if (state.padIndex === e.gamepad.index) state.padIndex = null;
  });

  els["measure-btn"].addEventListener("click", measureRest);
  els["reset-btn"].addEventListener("click", reset);
  els["rumble-btn"].addEventListener("click", rumble);
  els["copy-btn"].addEventListener("click", copyResults);

  buildMap(null);
  requestAnimationFrame(loop);
}

// Canvases must be sized in device pixels or the plot looks soft on any
// screen with a DPR above 1.
function fitCanvas(cv) {
  const dpr = window.devicePixelRatio || 1;
  const size = cv.clientWidth;
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
}

function activePad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  if (state.padIndex !== null && pads[state.padIndex]) return pads[state.padIndex];
  // Fall back to the first connected pad, so it works even if the connect
  // event fired before this page loaded.
  for (const p of pads) if (p) { state.padIndex = p.index; return p; }
  return null;
}

// ---------- the button drawing ----------

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function key(i, label) {
  return `<span class="key" data-i="${i}">${esc(label)}</span>`;
}

// Rebuilt whenever a different controller (or none) is in use.
const keyOf = pad => pad ? `${pad.index}|${pad.id}` : "";

function buildMap(pad) {
  state.padId = pad ? pad.id : "";
  state.padKey = keyOf(pad);
  state.standard = !pad || pad.mapping === "standard";
  state.count = pad ? pad.buttons.length : 17;
  state.pressed = new Array(state.count).fill(false);
  state.tested = new Array(state.count).fill(false);
  state.triggerPeak = [0, 0];

  if (state.standard) {
    const fam = pad ? familyOf(pad.id) : FAMILIES.xbox;
    const name = i => fam.labels[i] ?? `Button ${i}`;
    const at = (cluster, pos) => key(LAYOUT[cluster][pos], name(LAYOUT[cluster][pos]));
    const extras = [];
    for (let i = 17; i < state.count; i++) extras.push(key(i, name(i)));

    els["pad-map"].className = "pad-map";
    els["pad-map"].innerHTML = `
      <div class="pad-row">
        <div class="pad-pair">${LAYOUT.shoulders.left.map(i => key(i, name(i))).join("")}</div>
        <div class="pad-pair">${LAYOUT.shoulders.right.map(i => key(i, name(i))).join("")}</div>
      </div>
      <div class="pad-body">
        <div class="cross" aria-label="D-pad">
          <span class="c-up">${at("dpad", "up")}</span>
          <span class="c-left">${at("dpad", "left")}</span>
          <span class="c-right">${at("dpad", "right")}</span>
          <span class="c-down">${at("dpad", "down")}</span>
        </div>
        <div class="pad-middle">${LAYOUT.middle.map(i => key(i, name(i))).join("")}${extras.join("")}</div>
        <div class="cross" aria-label="Face buttons">
          <span class="c-up">${at("face", "up")}</span>
          <span class="c-left">${at("face", "left")}</span>
          <span class="c-right">${at("face", "right")}</span>
          <span class="c-down">${at("face", "down")}</span>
        </div>
      </div>
      <div class="pad-row">
        <div class="pad-pair">${key(10, name(10))}</div>
        <div class="pad-pair">${key(11, name(11))}</div>
      </div>`;
    els["layout-name"].textContent = pad ? fam.name : "";
    els.trig[0].name.textContent = `Left trigger (${name(6)})`;
    els.trig[1].name.textContent = `Right trigger (${name(7)})`;
    els.triggers.hidden = false;
  } else {
    // An unrecognised layout: every button by number, and no trigger bars,
    // since there's no telling which inputs are triggers.
    els["pad-map"].className = "pad-map raw";
    els["pad-map"].innerHTML = pad.buttons.map((_, i) => key(i, `Button ${i}`)).join("");
    els["layout-name"].textContent = "Layout not recognised: buttons are shown by number";
    els.triggers.hidden = true;
  }

  keys = [];
  for (const el of els["pad-map"].querySelectorAll(".key")) keys[Number(el.dataset.i)] = el;
}

// Buttons that must be pressed for a full pass: all of them but the home
// button on standard pads, which Windows, Steam and some browsers take for
// themselves. Extras past it (touchpad, capture, share) still count.
function required() {
  const out = [];
  for (let i = 0; i < state.count; i++) {
    if (state.standard && i === HOME) continue;
    out.push(i);
  }
  return out;
}

function labelOf(i) {
  const el = keys[i];
  return el ? el.textContent : `Button ${i}`;
}

// ---------- every frame ----------

function loop() {
  const pad = activePad();

  if (!pad) {
    if (state.padKey) buildMap(null);
    els.status.textContent = "Waiting for a controller";
    els.status.className = "status low";
    els["pad-name"].textContent = "Plug one in, then press any button on it. Browsers hide controllers until you do.";
    els["measure-btn"].disabled = true;
    els["rumble-btn"].disabled = true;
    els.canvases.forEach((cv, i) => draw(cv, 0, 0, i));
  } else {
    if (keyOf(pad) !== state.padKey) buildMap(pad);
    els.status.textContent = "Connected";
    els.status.className = "status in";
    els["pad-name"].textContent = pad.id;
    els["measure-btn"].disabled = state.sampling;
    els["rumble-btn"].disabled = !canRumble(pad);
    readButtons(pad);
    if (state.standard) readTriggers(pad);
    readSticks(pad);
  }

  renderProgress();
  requestAnimationFrame(loop);
}

function readButtons(pad) {
  pad.buttons.forEach((b, i) => {
    const down = b.pressed || b.value > PRESSED;
    if (down) state.tested[i] = true;
    if (down !== state.pressed[i]) {
      state.pressed[i] = down;
      const el = keys[i];
      if (el) el.classList.toggle("down", down);
    }
    const el = keys[i];
    if (el && state.tested[i] && !el.classList.contains("done")) el.classList.add("done");
  });
}

function readTriggers(pad) {
  [6, 7].forEach((bi, t) => {
    const v = pad.buttons[bi] ? pad.buttons[bi].value : 0;
    if (v > state.triggerPeak[t]) state.triggerPeak[t] = v;
    const peak = state.triggerPeak[t];
    const r = els.trig[t];
    r.fill.style.transform = `scaleX(${v})`;
    r.mark.style.left = `${peak * 100}%`;
    r.value.textContent = v.toFixed(2);
    r.peak.textContent = peak.toFixed(2);
    const s = triggerStatus(peak);
    r.status.textContent = s.text;
    r.status.className = `status ${s.cls}`;
  });
}

function triggerStatus(peak) {
  if (peak >= FULL_PRESS) return { cls: "in", text: "Full travel" };
  if (peak > 0.05) return { cls: "low", text: "Press it all the way" };
  return { cls: "low", text: "Not pressed yet" };
}

function readSticks(pad) {
  for (let i = 0; i < 2; i++) {
    const x = pad.axes[i * 2] ?? 0;
    const y = pad.axes[i * 2 + 1] ?? 0;
    const mag = Math.hypot(x, y);

    if (mag > state.peak[i]) state.peak[i] = mag;

    const trail = state.trails[i];
    trail.push([x, y]);
    if (trail.length > TRAIL_MAX) trail.shift();

    draw(els.canvases[i], x, y, i);

    const r = els.readouts[i];
    r.x.textContent = x.toFixed(3);
    r.y.textContent = y.toFixed(3);
    r.mag.textContent = mag.toFixed(3);
    r.peak.textContent = state.peak[i].toFixed(3);
    r.rest.textContent = state.rest[i] === null ? "-" : state.rest[i].offset.toFixed(3);
  }
}

// The progress line and results only change when a button is first pressed
// or a test finishes, so they're rebuilt from a summary string, not every frame.
let lastSummary = "";

function renderProgress() {
  const need = required();
  const done = need.filter(i => state.tested[i]);
  const left = need.filter(i => !state.tested[i]).map(labelOf);
  const homeSeen = state.standard && state.count > HOME && state.tested[HOME];

  const summary = JSON.stringify([state.padKey, done.length, homeSeen, state.rest,
    state.triggerPeak.map(p => p.toFixed(2))]);
  if (summary === lastSummary) return;
  lastSummary = summary;

  if (!state.padKey) {
    els["button-progress"].textContent = "Press every button once. Each one stays marked after it works.";
    els["button-progress"].className = "button-progress";
  } else if (left.length === 0) {
    els["button-progress"].textContent = `All ${need.length} buttons work.`;
    els["button-progress"].className = "button-progress status in";
  } else {
    els["button-progress"].textContent =
      `${done.length} of ${need.length} buttons work. Still to press: ${left.join(", ")}.`;
    els["button-progress"].className = "button-progress";
  }

  els["button-note"].hidden = !(state.standard && state.padKey);
  renderResults();
}

// ---------- results ----------

function resultLines() {
  const need = required();
  const left = need.filter(i => !state.tested[i]).map(labelOf);
  const lines = [];

  lines.push(left.length === 0
    ? `Buttons: all ${need.length} work`
    : `Buttons: ${need.length - left.length} of ${need.length} work, not yet pressed: ${left.join(", ")}`);

  if (state.standard && state.count > HOME) {
    lines.push(`${labelOf(HOME)} button: ${state.tested[HOME] ? "works" : "not seen (the system may take it)"}`);
  }

  if (state.standard) {
    ["Left", "Right"].forEach((side, t) => {
      const p = state.triggerPeak[t];
      lines.push(`${side} trigger: ${p >= FULL_PRESS ? "full travel" : `reached ${p.toFixed(2)}`}`);
    });
  }

  ["Left stick", "Right stick"].forEach((label, i) => {
    const r = state.rest[i];
    lines.push(r
      ? `${label}: rest offset ${r.offset.toFixed(3)}, jitter ${r.jitter.toFixed(3)}, ${classify(r.offset, r.jitter).text.toLowerCase()}`
      : `${label}: rest test not run`);
  });

  return lines;
}

function renderResults() {
  if (!state.padKey) {
    els.results.innerHTML = `<p class="quiet">Connect a controller to start.</p>`;
    els["copy-btn"].disabled = true;
    return;
  }
  els.results.innerHTML = `<ul class="result-list">${resultLines().map(l => `<li>${esc(l)}</li>`).join("")}</ul>`;
  els["copy-btn"].disabled = !navigator.clipboard;
}

async function copyResults() {
  const text = [
    "Controller test, dhole.dev/projects/controller-tester",
    `Controller: ${state.padId}`,
    ...resultLines()
  ].join("\n");
  try {
    await navigator.clipboard.writeText(text);
    els["copy-note"].textContent = "Copied.";
  } catch {
    els["copy-note"].textContent = "This browser wouldn't allow copying.";
  }
}

// ---------- rumble ----------

function canRumble(pad) {
  return !!(pad && pad.vibrationActuator && typeof pad.vibrationActuator.playEffect === "function");
}

// The strong (low, heavy) motor first, then the weak (high, buzzy) one, so a
// dead motor on either side is obvious.
async function rumble() {
  const pad = activePad();
  if (!canRumble(pad)) return;
  const act = pad.vibrationActuator;
  els["rumble-btn"].disabled = true;
  els["rumble-note"].textContent = "Strong motor...";
  try {
    await act.playEffect("dual-rumble", { duration: 600, strongMagnitude: 1, weakMagnitude: 0 });
    els["rumble-note"].textContent = "Weak motor...";
    await act.playEffect("dual-rumble", { startDelay: 300, duration: 600, strongMagnitude: 0, weakMagnitude: 1 });
    els["rumble-note"].textContent = "You should have felt two different buzzes: a heavy one, then a lighter one.";
  } catch {
    els["rumble-note"].textContent = "This controller didn't accept a rumble from the browser.";
  }
}

// ---------- sticks ----------

// Colours come from the stylesheet, so the plot follows light and dark mode.
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function draw(cv, x, y, idx) {
  const ctx = cv.getContext("2d");
  const w = cv.clientWidth;
  const c = w / 2;
  const r = w / 2 - 10;

  ctx.clearRect(0, 0, w, w);

  // Gate outline and crosshair
  ctx.strokeStyle = css("--rule");
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c - r, c); ctx.lineTo(c + r, c);
  ctx.moveTo(c, c - r); ctx.lineTo(c, c + r);
  ctx.stroke();

  // Deadzone ring: inside this, a game would read the stick as centred.
  ctx.strokeStyle = css("--ink-2");
  ctx.setLineDash([3, 4]);
  ctx.beginPath(); ctx.arc(c, c, r * DEADZONE * 4, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // Trail, oldest faintest
  const trail = state.trails[idx];
  ctx.strokeStyle = css("--ink");
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  trail.forEach(([tx, ty], i) => {
    const px = c + tx * r, py = c + ty * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.globalAlpha = 0.45;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Current position
  const px = c + x * r, py = c + y * r;
  ctx.fillStyle = Math.hypot(x, y) > DEADZONE ? css("--bad") : css("--ok");
  ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
}

// Samples both sticks while (hopefully) untouched, then reports the mean
// distance from centre and the spread around it.
function measureRest() {
  const pad = activePad();
  if (!pad) return;

  state.sampling = true;
  els.verdict.innerHTML = `<div class="notice info">Measuring. Hands off the sticks.</div>`;

  const samples = [[], []];
  const started = performance.now();

  (function sample() {
    const p = activePad();
    if (p) {
      for (let i = 0; i < 2; i++) {
        const x = p.axes[i * 2] ?? 0, y = p.axes[i * 2 + 1] ?? 0;
        samples[i].push(Math.hypot(x, y));
      }
    }
    if (performance.now() - started < SAMPLE_MS) return requestAnimationFrame(sample);

    for (let i = 0; i < 2; i++) {
      const s = samples[i];
      const offset = s.reduce((a, b) => a + b, 0) / (s.length || 1);
      const jitter = s.length ? Math.max(...s) - Math.min(...s) : 0;
      state.rest[i] = { offset, jitter };
    }
    state.sampling = false;
    renderVerdict();
  })();
}

function renderVerdict() {
  const rows = ["Left stick", "Right stick"].map((label, i) => {
    const { offset, jitter } = state.rest[i];
    const v = classify(offset, jitter);
    return `<tr>
      <td>${label}</td>
      <td class="mono">${offset.toFixed(3)}</td>
      <td class="mono">${jitter.toFixed(3)}</td>
      <td class="status ${v.cls}">${v.text}</td>
    </tr>`;
  }).join("");

  els.verdict.innerHTML = `
    <table class="verdict-table">
      <thead><tr><th>Stick</th><th>Rest offset</th><th>Jitter</th><th>Verdict</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="stage-note verdict-note">
      Rest offset is how far from centre the stick sits untouched. Jitter is the spread
      across the sample. Anything under ${DEADZONE} sits inside a typical game's deadzone
      and will not move your character on its own.
    </p>`;
}

function classify(offset, jitter) {
  if (offset < DEADZONE / 2 && jitter < 0.02) return { cls: "in",  text: "Good" };
  if (offset < DEADZONE)                      return { cls: "in",  text: "Within deadzone" };
  if (offset < DEADZONE * 2)                  return { cls: "low", text: "Slight drift" };
  return { cls: "out", text: "Significant drift" };
}

// ---------- reset ----------

function reset() {
  state.tested = new Array(state.count).fill(false);
  state.triggerPeak = [0, 0];
  state.trails = [[], []];
  state.peak = [0, 0];
  state.rest = [null, null];
  for (const el of keys) if (el) el.classList.remove("done");
  els.verdict.innerHTML = "";
  els["rumble-note"].textContent = "";
  els["copy-note"].textContent = "";
  lastSummary = "";
}
