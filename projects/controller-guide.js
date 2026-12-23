// The guided test: one input at a time, in order, watching for the faults a
// worn or damaged controller shows. A button that doesn't register, sticks
// down or fires twice; a press that also sets off another button or moves a
// stick; a trigger that stops short or doesn't spring back; a stick that
// drifts, can't reach its edge in some direction, or doesn't return to
// centre; a rumble motor that doesn't run.
//
// The page calls frame() on every animation frame with what the controller
// reports, and the guide calls back into the page through `api` to light the
// drawing and to read labels.

import { HOME } from "./controller-pads.js";

const SETTLE_MS = 1000;    // time to put the controller down
const REST_MS = 2000;      // then measure the sticks for this long
const BOUNCE_MS = 120;     // a second press this soon after letting go is the contact bouncing
const NEXT_MS = 300;       // quiet time after a press before moving on
const STUCK_MS = 4000;     // held this long, offer "it's stuck"
const GHOST = 0.25;        // a trigger past this counts as set off
const MOVED = 0.3;         // a stick this far from where it rests has moved
const FULL = 0.95;         // a trigger that reaches this has its full travel
const SECTORS = 24;        // directions the range test checks
const REACH = 0.9;         // a healthy stick reaches about 1 in every direction
const TURNS = 2;

const COMPASS = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];

const fmt = n => n.toFixed(2);
const list = xs => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

export function planSteps({ standard, count, axes, canRumble, manual = [] }) {
  const steps = [{ kind: "rest" }];
  const button = (i, extra) => { if (i < count) steps.push({ kind: "button", i, ...extra }); };
  if (standard) {
    [0, 1, 2, 3, 12, 13, 14, 15, 4, 5].forEach(i => button(i));
    [6, 7].forEach(i => { if (i < count) steps.push({ kind: "trigger", i }); });
    [8, 9, 10, 11].forEach(i => button(i));
    for (let i = 17; i < count; i++) button(i);
    button(HOME, { optional: true });
  } else {
    for (let i = 0; i < count; i++) button(i);
  }
  manual.forEach(m => steps.push({ kind: "manual", ...m }));
  for (const s of [0, 1]) {
    if (axes >= s * 2 + 2) steps.push({ kind: "range", s }, { kind: "centre", s });
  }
  if (canRumble) steps.push({ kind: "rumble" });
  return steps;
}

export function createGuide(els, api) {
  let steps = [], at = 0, st = null, findings = [], running = false;
  let clean = new Set(), buttonSteps = 0;   // steps whose button passed
  let ignore = new Set();    // buttons found stuck: left out of later checks
  let prevDown = [];

  const label = i => api.label(i);
  const side = s => (s === 0 ? "left" : "right");

  els.actions.addEventListener("click", e => {
    const b = e.target.closest("button[data-act]");
    if (b && running) act(b.dataset.act);
  });
  els.back.addEventListener("click", () => {
    if (!running || at === 0) return;
    findings = findings.filter(f => f.step < at - 1);
    for (const k of [...clean]) if (k >= at - 1) clean.delete(k);
    go(at - 1);
  });
  els.stop.addEventListener("click", () => stop("Stopped. Nothing from this run is kept."));

  function start(plan, down) {
    steps = plan;
    prevDown = down;
    findings = [];
    ignore = new Set();
    clean = new Set();
    buttonSteps = steps.filter(s => s.kind === "button" && !s.optional).length;
    running = true;
    api.clearMarks();
    show("run");
    go(0);
  }

  function stop(message) {
    running = false;
    api.target(null);
    show("idle");
    els.idleNote.textContent = message || "";
  }

  function show(which) {
    els.idle.hidden = which !== "idle";
    els.run.hidden = which !== "run";
    els.done.hidden = which !== "done";
  }

  function add(level, text, extra = {}) {
    findings.push({ level, text, step: at, ...extra });
  }

  function go(n) {
    at = n;
    if (at >= steps.length) return finish();
    const step = steps[at];
    st = { t0: performance.now(), prev: null };
    els.count.textContent = `Step ${at + 1} of ${steps.length}`;
    els.live.textContent = "";
    els.back.disabled = at === 0;
    if (step.i !== undefined) api.mark(step.i, null);
    begin[step.kind](step);
  }

  function next() { go(at + 1); }

  function setActions(acts) {
    els.actions.innerHTML = acts.map(([act, text]) =>
      `<button class="button plain small" type="button" data-act="${act}">${text}</button>`).join("");
  }

  function prompt(head, hint) {
    els.prompt.textContent = head;
    els.hint.textContent = hint;
  }

  // ---------- each kind of step ----------

  const begin = {
    rest() {
      api.target(null);
      prompt("Hands off", "Put the controller down and don't touch it. This measures where the sticks sit at rest and checks that nothing reads as pressed.");
      setActions([]);
      st.samples = [[], []];
      st.pressed = new Set();
      st.triggerRest = {};
    },
    button(step) {
      api.target(step.i);
      prompt(`Press ${label(step.i)}`, api.where(step.i));
      setActions(step.optional
        ? [["skip", "Skip it, my system takes it"], ["fail", "It doesn't respond"]]
        : [["fail", "It doesn't respond"]]);
      Object.assign(st, { phase: "wait", wrong: new Map(), ghosts: new Set(), moved: new Set(), double: false });
    },
    trigger(step) {
      api.target(step.i);
      prompt(`Squeeze ${label(step.i)} all the way, then let go`, "Press it down to the end of its travel.");
      setActions([["short", "It won't go further"]]);
      Object.assign(st, { phase: "wait", peak: 0, ghosts: new Set(), moved: new Set() });
    },
    range(step) {
      api.target(10 + step.s);
      prompt(`Roll the ${side(step.s)} stick around its edge`, `Push it all the way out and turn it slowly, ${TURNS} full turns.`);
      setActions([["norange", "It won't go round"]]);
      Object.assign(st, { reach: new Array(SECTORS).fill(0), turned: 0, lastAngle: null });
    },
    centre(step) {
      api.target(10 + step.s);
      prompt(`Let go of the ${side(step.s)} stick`, "Let it spring back on its own.");
      setActions([]);
      Object.assign(st, { phase: "wait", samples: [] });
    },
    manual(step) {
      api.target(null);
      prompt(step.ask, step.hint);
      setActions([["yes", "It did"], ["no", "It didn't"]]);
    },
    rumble() {
      api.target(null);
      const sixaxis = api.sixaxis();
      prompt("Feel for two buzzes", "A heavy one, then a lighter one. Hold the controller." +
        (sixaxis ? " A Sixaxis looks like a DualShock 3 but has no motors at all." : ""));
      setActions([["both", "Felt both"], ["one", "Only one"], ["none", "Felt nothing"], ["again", "Play again"],
        ...(sixaxis ? [["sixaxis", "It's a Sixaxis"]] : [])]);
      playRumble();
    }
  };

  async function playRumble() {
    const ok = await api.rumble();
    if (!ok && running && steps[at] && steps[at].kind === "rumble") {
      add("skip", "Rumble: the browser couldn't drive the motors, so it wasn't tested");
      next();
    }
  }

  function act(a) {
    const step = steps[at];
    if (a === "fail") {
      const wrong = [...st.wrong.keys()].map(label);
      add("fail", wrong.length
        ? `${label(step.i)} doesn't respond. Pressing it may register as ${list(wrong)}`
        : `${label(step.i)} doesn't respond`);
      api.mark(step.i, "fail");
      return next();
    }
    if (a === "skip") { add("skip", `${label(step.i)} not tested: the system takes it`); return next(); }
    if (a === "stuck") {
      add("fail", `${label(step.i)} stays pressed after letting go`);
      api.mark(step.i, "fail");
      ignore.add(step.i);
      return next();
    }
    if (a === "short") {
      add("fail", `${label(step.i)} stops at ${fmt(st.peak)} and should reach 1`);
      api.mark(step.i, "fail");
      return next();
    }
    if (a === "sticking") {
      add("fail", `${label(step.i)} doesn't spring back (stays at ${fmt(st.last)})`);
      api.mark(step.i, "fail");
      return next();
    }
    if (a === "norange") {
      add("fail", `The ${side(step.s)} stick's range test wasn't finished`);
      api.mark(10 + step.s, "fail");
      return next();
    }
    if (a === "yes") { add("ok", step.ok); return next(); }
    if (a === "no") { add("fail", step.fail); return next(); }
    if (a === "sixaxis") { add("skip", "Rumble: a Sixaxis has no motors"); return next(); }
    if (a === "again") return playRumble();
    if (a === "both") { add("ok", "Rumble: both motors run"); return next(); }
    if (a === "one") { add("fail", "Rumble: only one motor runs"); return next(); }
    if (a === "none") { add("fail", "Rumble: neither motor runs"); return next(); }
  }

  // ---------- every frame ----------

  function frame(snap) {
    if (!running) return;
    const step = steps[at];
    const edges = snap.down.map((d, i) => d && !prevDown[i] && !ignore.has(i));
    prevDown = snap.down;
    tick[step.kind](step, snap, edges, snap.now - st.t0, snap.now);
  }

  // Other buttons set off, and sticks moved, while `held` is down.
  function watch(held, snap, edges) {
    const had = st.ghosts.size;
    edges.forEach((e, j) => { if (e && j !== held) st.ghosts.add(j); });
    if (api.standard()) {
      for (const j of [6, 7]) {
        if (j !== held && !ignore.has(j) && (snap.value[j] ?? 0) > GHOST) st.ghosts.add(j);
      }
    }
    if (st.ghosts.size > had) {
      els.live.textContent = `${list([...st.ghosts].map(label))} registered too. If you pressed it by accident, use Redo previous step after this one.`;
    }
    for (const s of [0, 1]) {
      if (held === 10 + s) continue;   // clicking a stick in nudges that stick
      const r = api.rest(s);
      const x = snap.axes[s * 2] ?? 0, y = snap.axes[s * 2 + 1] ?? 0;
      if (Math.hypot(x - r.x, y - r.y) > MOVED) st.moved.add(s);
    }
  }

  function reportSideEffects(name) {
    if (st.ghosts.size) add("fail", `Pressing ${name} also set off ${list([...st.ghosts].map(label))}`);
    if (st.moved.size) add("fail", `Pressing ${name} moved the ${list([...st.moved].map(side))} stick`);
  }

  const tick = {
    rest(step, snap, edges, t) {
      const left = SETTLE_MS + REST_MS - t;
      els.live.textContent = t < SETTLE_MS ? "Starting." : `Measuring, ${(left / 1000).toFixed(1)} s left.`;
      if (t < SETTLE_MS) return;
      snap.down.forEach((d, i) => { if (d) st.pressed.add(i); });
      if (api.standard()) {
        for (const j of [6, 7]) st.triggerRest[j] = Math.max(st.triggerRest[j] || 0, snap.value[j] ?? 0);
      }
      for (const s of [0, 1]) st.samples[s].push([snap.axes[s * 2] ?? 0, snap.axes[s * 2 + 1] ?? 0]);
      if (left > 0) return;

      const rest = st.samples.map(xs => {
        const mags = xs.map(([x, y]) => Math.hypot(x, y));
        const mean = a => a.reduce((p, q) => p + q, 0) / (a.length || 1);
        return {
          offset: mean(mags),
          jitter: mags.length ? Math.max(...mags) - Math.min(...mags) : 0,
          x: mean(xs.map(p => p[0])), y: mean(xs.map(p => p[1]))
        };
      });
      api.setRest(rest);
      rest.forEach((r, s) => {
        const v = api.classify(r.offset, r.jitter);
        const level = v.cls === "out" ? "fail" : v.cls === "low" ? "warn" : "ok";
        add(level, `${s ? "Right" : "Left"} stick at rest: ${v.text.toLowerCase()} (offset ${r.offset.toFixed(3)}, jitter ${r.jitter.toFixed(3)})`);
      });
      for (const i of st.pressed) {
        add("fail", `${label(i)} reads as pressed with nobody touching it`);
        api.mark(i, "fail");
        ignore.add(i);
      }
      for (const [j, v] of Object.entries(st.triggerRest)) {
        if (v > 0.1 && !st.pressed.has(Number(j))) add("warn", `${label(Number(j))} rests at ${fmt(v)} instead of 0`);
      }
      next();
    },

    button(step, snap, edges, t, now) {
      const i = step.i;
      if (st.phase === "wait") {
        if (edges[i]) {
          st.phase = "held"; st.heldAt = now;
          return;
        }
        edges.forEach((e, j) => {
          if (!e || j === i) return;
          st.wrong.set(j, (st.wrong.get(j) || 0) + 1);
          els.live.textContent = `That was ${label(j)}. Press ${label(i)}.`;
        });
        return;
      }
      if (st.phase === "held") {
        watch(i, snap, edges);
        if (!snap.down[i]) { st.phase = "released"; st.releasedAt = now; return; }
        if (now - st.heldAt > STUCK_MS && !st.stuckShown) {
          st.stuckShown = true;
          els.live.textContent = `${label(i)} still reads as pressed. Let go; if you already have, it's stuck.`;
          setActions([["stuck", "It's stuck"]]);
        }
        return;
      }
      // released: watch for a bounce, then move on
      if (edges[i]) {
        if (now - st.releasedAt < BOUNCE_MS) st.double = true;
        st.phase = "held"; st.heldAt = now;
        return;
      }
      if (now - st.releasedAt < NEXT_MS) return;

      const before = findings.length;
      if (st.double) add("fail", `${label(i)} fired twice on one press (a worn contact)`);
      reportSideEffects(label(i));
      const slips = [...st.wrong].filter(([, n]) => n > 1).map(([j]) => label(j));
      if (slips.length) add("warn", `${list(slips)} registered more than once while waiting for ${label(i)}`);
      const ok = findings.slice(before).every(f => f.level !== "fail");
      api.mark(i, ok ? "done" : "fail");
      if (ok && !step.optional) clean.add(at);
      if (ok && step.optional) add("ok", `${label(i)} works`);
      next();
    },

    trigger(step, snap, edges, t, now) {
      const i = step.i;
      const v = snap.value[i] ?? 0;
      st.last = v;
      if (v > st.peak) { st.peak = v; st.peakAt = now; }
      els.live.textContent = `Now ${fmt(v)}, furthest ${fmt(st.peak)}.`;

      if (st.phase === "wait") {
        if (v > 0.3) st.phase = "pulling";
        return;
      }
      watch(i, snap, edges);
      if (v < 0.05) {
        if (st.peak >= FULL) {
          reportSideEffects(label(i));
          const ok = !st.ghosts.size && !st.moved.size;
          if (ok) add("ok", `${label(i)} reaches full travel (${fmt(st.peak)}) and springs back`);
          api.mark(i, ok ? "done" : "fail");
          return next();
        }
        st.phase = "wait";
        els.live.textContent = `Reached ${fmt(st.peak)}. Squeeze it all the way to the end.`;
        return;
      }
      if (st.peak >= FULL && now - st.peakAt > STUCK_MS && !st.stuckShown) {
        st.stuckShown = true;
        setActions([["sticking", "It's not springing back"], ["short", "It won't go further"]]);
      }
    },

    range(step, snap) {
      const x = snap.axes[step.s * 2] ?? 0, y = snap.axes[step.s * 2 + 1] ?? 0;
      const mag = Math.hypot(x, y);
      if (mag > 0.5) {
        const angle = Math.atan2(y, x);
        const k = Math.floor(((angle + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * SECTORS) % SECTORS;
        st.reach[k] = Math.max(st.reach[k], mag);
        if (st.lastAngle !== null) {
          let d = angle - st.lastAngle;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          st.turned += Math.abs(d);
        }
        st.lastAngle = angle;
      } else {
        st.lastAngle = null;
      }
      const seen = st.reach.filter(r => r > 0.5).length;
      const turns = Math.min(TURNS, st.turned / (2 * Math.PI));
      els.live.textContent = `${seen} of ${SECTORS} directions, ${turns.toFixed(1)} of ${TURNS} turns.`;
      if (seen < SECTORS || turns < TURNS) return;

      const weak = new Set();
      let worst = 1;
      st.reach.forEach((r, k) => {
        if (r < REACH) {
          weak.add(COMPASS[Math.round(((k + 0.5) / SECTORS) * 8) % 8]);
          worst = Math.min(worst, r);
        }
      });
      const name = `The ${side(step.s)} stick`;
      if (weak.size) {
        add("fail", `${name} doesn't reach its edge toward ${list([...weak])} (as little as ${fmt(worst)})`);
        api.mark(10 + step.s, "fail");
      } else {
        add("ok", `${name} reaches its edge in every direction`);
      }
      next();
    },

    centre(step, snap, edges, t, now) {
      const x = snap.axes[step.s * 2] ?? 0, y = snap.axes[step.s * 2 + 1] ?? 0;
      const mag = Math.hypot(x, y);
      if (st.phase === "wait") {
        if (mag < 0.3) { st.phase = "settling"; st.since = now; }
        return;
      }
      if (mag >= 0.3) { st.phase = "wait"; st.samples = []; return; }
      if (now - st.since < 300) return;
      st.samples.push(mag);
      if (now - st.since < 700) return;

      const back = st.samples.reduce((a, b) => a + b, 0) / st.samples.length;
      const before = api.rest(step.s).offset;
      const name = `The ${side(step.s)} stick`;
      if (back > api.deadzone) {
        add("fail", `${name} doesn't return to centre: it sits at ${back.toFixed(3)} after moving (${before.toFixed(3)} before)`);
        api.mark(10 + step.s, "fail");
      } else if (back > before + 0.04) {
        add("warn", `${name} comes back slightly off centre: ${back.toFixed(3)}, against ${before.toFixed(3)} before`);
      } else {
        add("ok", `${name} returns to centre (${back.toFixed(3)})`);
      }
      next();
    },

    manual() {},
    rumble() {}
  };

  // ---------- the report ----------

  function finish() {
    running = false;
    api.target(null);
    const lines = report();
    const fails = findings.filter(f => f.level === "fail").length;
    const warns = findings.filter(f => f.level === "warn").length;
    els.verdict.textContent = fails ? `${fails} ${fails === 1 ? "problem" : "problems"} found`
      : warns ? `No faults, ${warns} ${warns === 1 ? "thing" : "things"} to look at` : "Everything passed";
    els.verdict.className = `guide-verdict status ${fails ? "out" : warns ? "low" : "in"}`;
    els.report.innerHTML = lines.map(l => `<li class="${l.level}"><span class="tag">${TAG[l.level]}</span> ${escape(l.text)}</li>`).join("");
    show("done");
    api.done();
  }

  const TAG = { fail: "Problem", warn: "Check", ok: "OK", skip: "Skipped" };
  const escape = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Problems first, then the rest in test order, with clean buttons as one line.
  function report() {
    const order = { fail: 0, warn: 1, ok: 2, skip: 3 };
    const lines = [...findings];
    if (buttonSteps) {
      const n = clean.size;
      lines.push({ level: n === buttonSteps ? "ok" : "fail", step: -1,
        text: n === buttonSteps ? `All ${buttonSteps} buttons respond cleanly`
          : `${n} of ${buttonSteps} buttons respond cleanly` });
    }
    return lines.sort((a, b) => order[a.level] - order[b.level] || a.step - b.step);
  }

  function text() {
    return report().map(l => `${TAG[l.level]}: ${l.text}`);
  }

  return { start, stop, frame, text, running: () => running, hasReport: () => !els.done.hidden };
}
