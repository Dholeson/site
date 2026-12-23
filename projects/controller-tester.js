// Controller tester: a drawing of the controller that lights up as you press
// things, a guided test that checks every input in turn
// (controller-guide.js), live stick plots with a rest test for drift, and a
// rumble test. Controller types and the drawing are in controller-pads.js.

import { HOME, TYPES, guessType, labelOf, whereOf, drawPad, usableCount } from "./controller-pads.js";
import { createGuide, planSteps } from "./controller-guide.js";

const DEADZONE = 0.08;      // below this, most games ignore the stick entirely
const TRAIL_MAX = 90;
const SAMPLE_MS = 2000;
const FULL_PRESS = 0.95;    // a trigger that reaches this has its full travel
const PRESSED = 0.5;        // an analog button counts as down past this
const TYPE_KEY = "controller-tester:type:";   // localStorage, per controller name

const state = {
  padIndex: null,
  padId: "",
  padKey: "",           // index and id: two identical pads share an id
  standard: true,
  count: 17,            // buttons this controller reports
  type: "xbox",
  pressed: [],          // currently held
  tested: [],           // pressed at least once
  marks: {},            // the guided test's verdicts: index to "done" or "fail"
  triggerPeak: [0, 0],
  trails: [[], []],
  peak: [0, 0],
  rest: [null, null],
  sampling: false
};

const els = {};
let parts = [];         // drawing or grid element for each button, by index
let fills = [], dots = [];
let guide;

const $ = id => document.getElementById(id);

export function initControllerTester() {
  for (const id of [
    "status", "pad-name", "stage", "no-support", "type", "type-pick", "type-note",
    "pad-draw", "raw-map", "triggers", "button-progress", "free-results",
    "measure-btn", "verdict", "rumble-btn", "rumble-note",
    "copy-btn", "copy-note", "reset-btn", "guide-start", "guide-copy", "guide-copy-note", "guide-again"
  ]) els[id] = $(id);

  els.canvases = [$("stick-0"), $("stick-1")];
  els.readouts = [0, 1].map(i => ({
    x: $(`r${i}-x`), y: $(`r${i}-y`), mag: $(`r${i}-mag`), peak: $(`r${i}-peak`), rest: $(`r${i}-rest`)
  }));
  els.trig = [0, 1].map(i => ({
    name: $(`t${i}-name`), value: $(`t${i}-value`), peak: $(`t${i}-peak`), status: $(`t${i}-status`)
  }));

  if (!("getGamepads" in navigator)) {
    els["no-support"].hidden = false;
    els.stage.hidden = true;
    return;
  }

  guide = createGuide({
    idle: $("guide-idle"), run: $("guide-run"), done: $("guide-done"), idleNote: $("guide-idle-note"),
    count: $("guide-count"), prompt: $("guide-prompt"), hint: $("guide-hint"), live: $("guide-live"),
    actions: $("guide-actions"), back: $("guide-back"), stop: $("guide-stop"),
    verdict: $("guide-verdict"), report: $("guide-report")
  }, {
    label: i => labelOf(state.type, i, state.standard),
    where: i => whereOf(state.type, i, state.standard),
    standard: () => state.standard,
    sixaxis: () => state.standard && Boolean(TYPES[state.type].sixaxis),
    rest: s => state.rest[s] || { offset: 0, jitter: 0, x: 0, y: 0 },
    setRest: rest => { state.rest = rest; renderVerdict(); },
    classify,
    deadzone: DEADZONE,
    target: setTarget,
    mark: (i, v) => { if (v) state.marks[i] = v; else delete state.marks[i]; paint(i); },
    clearMarks: () => { state.marks = {}; state.tested = state.tested.map(() => false); parts.forEach((_, i) => paint(i)); },
    rumble,
    done: () => { lastSummary = ""; }
  });

  els.canvases.forEach(fitCanvas);
  window.addEventListener("resize", () => els.canvases.forEach(fitCanvas));

  window.addEventListener("gamepadconnected", e => { state.padIndex = e.gamepad.index; });
  window.addEventListener("gamepaddisconnected", e => {
    if (state.padIndex === e.gamepad.index) state.padIndex = null;
  });

  els.type.addEventListener("change", () => {
    state.type = els.type.value;
    try { localStorage.setItem(TYPE_KEY + state.padId, state.type); } catch { /* private mode */ }
    typeNote(true);
    renderPad();
    lastSummary = "";
  });
  els["measure-btn"].addEventListener("click", measureRest);
  els["reset-btn"].addEventListener("click", reset);
  els["rumble-btn"].addEventListener("click", async () => {
    els["rumble-btn"].disabled = true;
    const ok = await rumble();
    els["rumble-note"].textContent = ok
      ? "You should have felt two different buzzes: a heavy one, then a lighter one."
      : "This controller didn't accept a rumble from the browser.";
  });
  els["copy-btn"].addEventListener("click", () => copyResults(els["copy-note"]));
  els["guide-copy"].addEventListener("click", () => copyResults(els["guide-copy-note"]));
  const startGuide = () => {
    const pad = activePad();
    if (!pad) return;
    els["guide-copy-note"].textContent = "";
    guide.start(planSteps({
      standard: state.standard,
      count: usableCount(state.type, state.count, state.standard),
      axes: pad.axes.length,
      canRumble: canRumble(pad),
      manual: state.standard ? TYPES[state.type].manual || [] : []
    }), state.pressed.slice());
  };
  els["guide-start"].addEventListener("click", startGuide);
  els["guide-again"].addEventListener("click", startGuide);
  $("guide-close").addEventListener("click", () => guide.stop(""));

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

const keyOf = pad => pad ? `${pad.index}|${pad.id}` : "";

// ---------- the drawing ----------

// Rebuilt whenever a different controller (or none) is in use.
function buildMap(pad) {
  state.padId = pad ? pad.id : "";
  state.padKey = keyOf(pad);
  state.standard = !pad || pad.mapping === "standard";
  state.count = pad ? pad.buttons.length : 17;
  state.pressed = new Array(state.count).fill(false);
  state.tested = new Array(state.count).fill(false);
  state.marks = {};
  state.triggerPeak = [0, 0];

  let stored = null;
  try { stored = pad && localStorage.getItem(TYPE_KEY + pad.id); } catch { /* private mode */ }
  state.type = stored && TYPES[stored] ? stored : guessType(state.padId);
  els.type.value = state.type;
  els["type-pick"].hidden = !state.standard;
  typeNote(Boolean(stored));
  renderPad();
}

function typeNote(byHand) {
  els["type-note"].textContent = !state.padId ? ""
    : byHand ? "Set by hand for this controller."
    : /xinput/i.test(state.padId) ? "Anything connected through XInput reports as an Xbox 360 pad, so pick the real type."
    : "Guessed from the name it reports. Change it if it's wrong.";
}

function renderPad() {
  if (state.standard) {
    els["pad-draw"].innerHTML = drawPad(state.type, state.count);
    els["pad-draw"].hidden = false;
    els["raw-map"].hidden = true;
    parts = [];
    for (const g of els["pad-draw"].querySelectorAll(".b")) parts[Number(g.dataset.i)] = g;
    fills = [6, 7].map(i => parts[i] && parts[i].querySelector(".t-fill"));
    dots = [10, 11].map(i => parts[i] && parts[i].querySelector(".dot"));
    els.trig[0].name.textContent = `Left trigger (${labelOf(state.type, 6, true)})`;
    els.trig[1].name.textContent = `Right trigger (${labelOf(state.type, 7, true)})`;
    els.triggers.hidden = false;
  } else {
    // An unrecognised layout: every button by number, and no trigger
    // readouts, since there's no telling which inputs are triggers.
    els["raw-map"].innerHTML = Array.from({ length: state.count },
      (_, i) => `<span class="key" data-i="${i}">Button ${i}</span>`).join("");
    els["raw-map"].hidden = false;
    els["pad-draw"].hidden = true;
    parts = [...els["raw-map"].querySelectorAll(".key")];
    fills = []; dots = [];
    els.triggers.hidden = true;
  }
  targetEl = null;
  parts.forEach((_, i) => paint(i));
}

// A button's colour: red if the guided test failed it, green once it has
// worked, yellow while held, and a heavy outline on the one the test is
// asking for.
function paint(i) {
  const el = parts[i];
  if (!el) return;
  const mark = state.marks[i];
  el.classList.toggle("fail", mark === "fail");
  el.classList.toggle("done", mark !== "fail" && (mark === "done" || (!guide.running() && Boolean(state.tested[i]))));
  el.classList.toggle("down", Boolean(state.pressed[i]));
}

let targetEl = null;
function setTarget(i) {
  if (targetEl) targetEl.classList.remove("target");
  targetEl = i === null ? null : parts[i] || null;
  if (targetEl) targetEl.classList.add("target");
}

// ---------- every frame ----------

function loop(now) {
  const pad = activePad();

  if (!pad) {
    if (state.padKey) {
      if (guide.running()) guide.stop("The controller disconnected, so the test stopped.");
      buildMap(null);
    }
    els.status.textContent = "Waiting for a controller";
    els.status.className = "status low";
    els["pad-name"].textContent = "Plug one in, then press any button on it. Browsers hide controllers until you do.";
    els["measure-btn"].disabled = true;
    els["rumble-btn"].disabled = true;
    els["guide-start"].disabled = true;
    els.canvases.forEach((cv, i) => draw(cv, 0, 0, i));
  } else {
    if (keyOf(pad) !== state.padKey) {
      if (guide.running()) guide.stop("A different controller took over, so the test stopped.");
      buildMap(pad);
    }
    els.status.textContent = "Connected";
    els.status.className = "status in";
    els["pad-name"].textContent = pad.id;
    els["measure-btn"].disabled = state.sampling || guide.running();
    els["rumble-btn"].disabled = !canRumble(pad) || guide.running();
    els["guide-start"].disabled = false;

    const snap = readPad(pad, now);
    readButtons(snap);
    if (state.standard) readTriggers(snap);
    readSticks(snap);
    guide.frame(snap);
  }

  renderProgress();
  requestAnimationFrame(loop);
}

function readPad(pad, now) {
  return {
    now,
    down: pad.buttons.map(b => b.pressed || b.value > PRESSED),
    value: pad.buttons.map(b => b.value),
    axes: [...pad.axes]
  };
}

function readButtons(snap) {
  snap.down.forEach((down, i) => {
    const changed = down !== state.pressed[i] || (down && !state.tested[i]);
    state.pressed[i] = down;
    if (down) state.tested[i] = true;
    if (changed) paint(i);
  });
}

function readTriggers(snap) {
  [6, 7].forEach((bi, t) => {
    const v = snap.value[bi] ?? 0;
    if (v > state.triggerPeak[t]) state.triggerPeak[t] = v;
    const peak = state.triggerPeak[t];
    if (fills[t]) {
      fills[t].setAttribute("y", String(56 - 32 * v));
      fills[t].setAttribute("height", String(32 * v));
    }
    const r = els.trig[t];
    r.value.textContent = v.toFixed(2);
    r.peak.textContent = peak.toFixed(2);
    const s = peak >= FULL_PRESS ? { cls: "in", text: "Full travel" }
      : peak > 0.05 ? { cls: "low", text: "Press it all the way" }
      : { cls: "low", text: "Not pressed yet" };
    r.status.textContent = s.text;
    r.status.className = `status ${s.cls}`;
  });
}

function readSticks(snap) {
  for (let i = 0; i < 2; i++) {
    const x = snap.axes[i * 2] ?? 0;
    const y = snap.axes[i * 2 + 1] ?? 0;
    const mag = Math.hypot(x, y);

    if (mag > state.peak[i]) state.peak[i] = mag;

    const trail = state.trails[i];
    trail.push([x, y]);
    if (trail.length > TRAIL_MAX) trail.shift();

    draw(els.canvases[i], x, y, i);

    const dot = dots[i];
    if (dot) {
      dot.setAttribute("cx", String(Number(dot.dataset.cx) + x * 26));
      dot.setAttribute("cy", String(Number(dot.dataset.cy) + y * 26));
      dot.classList.toggle("off", mag > DEADZONE);
    }

    const r = els.readouts[i];
    r.x.textContent = x.toFixed(3);
    r.y.textContent = y.toFixed(3);
    r.mag.textContent = mag.toFixed(3);
    r.peak.textContent = state.peak[i].toFixed(3);
    r.rest.textContent = state.rest[i] === null ? "-" : state.rest[i].offset.toFixed(3);
  }
}

// ---------- what's been pressed so far ----------

// Buttons that must be pressed for a full pass: all of them but the home
// button on standard pads, which Windows, Steam and some browsers take for
// themselves. Extras past it (touchpad, capture, share) still count.
function required() {
  const out = [];
  for (let i = 0; i < usableCount(state.type, state.count, state.standard); i++) {
    if (state.standard && i === HOME) continue;
    out.push(i);
  }
  return out;
}

const nameOf = i => labelOf(state.type, i, state.standard);

// Only rebuilt when something in it changes, not every frame.
let lastSummary = "";

function renderProgress() {
  const need = required();
  const done = need.filter(i => state.tested[i]);
  const left = need.filter(i => !state.tested[i]).map(nameOf);
  const homeSeen = state.standard && state.count > HOME && state.tested[HOME];

  const summary = JSON.stringify([state.padKey, state.type, done.length, homeSeen, state.rest,
    state.triggerPeak.map(p => p.toFixed(2))]);
  if (summary === lastSummary) return;
  lastSummary = summary;

  const p = els["button-progress"];
  if (!state.padKey) {
    p.textContent = "Press anything on the controller and it lights up in the drawing. Each button stays green once it has worked.";
  } else if (left.length === 0) {
    p.textContent = `All ${need.length} buttons work.`;
  } else {
    p.textContent = `${done.length} of ${need.length} buttons work. Still to press: ${left.join(", ")}.`;
  }
  p.className = `button-progress${state.padKey && left.length === 0 ? " status in" : ""}`;

  els["free-results"].innerHTML = state.padKey
    ? freeLines().slice(1).map(l => `<li>${esc(l)}</li>`).join("") : "";
  els["copy-btn"].disabled = !state.padKey || !navigator.clipboard;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function freeLines() {
  const need = required();
  const left = need.filter(i => !state.tested[i]).map(nameOf);
  const lines = [left.length === 0
    ? `Buttons: all ${need.length} work`
    : `Buttons: ${need.length - left.length} of ${need.length} work, not yet pressed: ${left.join(", ")}`];

  if (state.standard && state.count > HOME) {
    lines.push(`${nameOf(HOME)}: ${state.tested[HOME] ? "works" : "not seen (the system may take it)"}`);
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
      : `${label}: drift not measured`);
  });
  return lines;
}

async function copyResults(note) {
  const type = state.standard ? TYPES[state.type].name : "unrecognised layout";
  const body = guide.hasReport() ? ["Guided test:", ...guide.text()] : freeLines();
  const text = [
    "Controller test, dhole.dev/projects/controller-tester",
    `Controller: ${state.padId} (${type})`,
    ...body
  ].join("\n");
  try {
    await navigator.clipboard.writeText(text);
    note.textContent = "Copied.";
  } catch {
    note.textContent = "This browser wouldn't allow copying.";
  }
}

// ---------- rumble ----------

function canRumble(pad) {
  return !!(pad && pad.vibrationActuator && typeof pad.vibrationActuator.playEffect === "function");
}

// The strong (low, heavy) motor first, then the weak (high, buzzy) one, so a
// dead motor on either side is obvious. Resolves false if the browser or the
// controller refused.
async function rumble() {
  const pad = activePad();
  if (!canRumble(pad)) return false;
  const act = pad.vibrationActuator;
  try {
    await act.playEffect("dual-rumble", { duration: 600, strongMagnitude: 1, weakMagnitude: 0 });
    await act.playEffect("dual-rumble", { startDelay: 300, duration: 600, strongMagnitude: 0, weakMagnitude: 1 });
    return true;
  } catch {
    return false;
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
      for (let i = 0; i < 2; i++) samples[i].push([p.axes[i * 2] ?? 0, p.axes[i * 2 + 1] ?? 0]);
    }
    if (performance.now() - started < SAMPLE_MS) return requestAnimationFrame(sample);

    state.rest = samples.map(xs => {
      const mags = xs.map(([x, y]) => Math.hypot(x, y));
      const mean = a => a.reduce((p, q) => p + q, 0) / (a.length || 1);
      return {
        offset: mean(mags),
        jitter: mags.length ? Math.max(...mags) - Math.min(...mags) : 0,
        x: mean(xs.map(q => q[0])), y: mean(xs.map(q => q[1]))
      };
    });
    state.sampling = false;
    renderVerdict();
  })();
}

function renderVerdict() {
  if (!state.rest[0] || !state.rest[1]) { els.verdict.innerHTML = ""; return; }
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
  if (guide.running()) guide.stop("");
  state.tested = new Array(state.count).fill(false);
  state.marks = {};
  state.triggerPeak = [0, 0];
  state.trails = [[], []];
  state.peak = [0, 0];
  state.rest = [null, null];
  parts.forEach((_, i) => paint(i));
  els.verdict.innerHTML = "";
  els["rumble-note"].textContent = "";
  els["copy-note"].textContent = "";
  lastSummary = "";
}
