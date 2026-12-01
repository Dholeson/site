// Rut Breaker's interface. One module, plain DOM, no framework: render()
// rebuilds the current view from `state`, and every change goes through
// commit(), which saves to this device at once and syncs shortly after.
// Text fields save as you type without re-rendering, so focus is never lost.

import * as P from "./program.js";
import { pick } from "./praise.js";
import * as S from "./state.js";
import {
  Sync, device, newSecret, normalizeSecret, formatSecret, deriveKeys, fetchVault, deleteVault
} from "./vault.js";

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");

let sync = null;
let state = null;
let view = "today";
let syncInfo = { text: "", kind: "" };
let pendingRender = false;

// ---------- tiny DOM helpers ----------

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "value") value = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "checked" || k === "disabled") el[k] = !!v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  if (value !== undefined) el.value = value;
  return el;
}

const ICONS = {
  ring: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" stroke="currentColor" stroke-width="2"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  worry: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="7" width="17" height="12.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 11h17M9.5 15h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 7l1.5-3h7L17 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  plan: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12l2.2 2.2L15.5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  progress: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 15l4.5-4.5 3.5 3 6-6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};

function icon(name, cls = "ico") {
  const s = h("span", { class: cls });
  s.innerHTML = ICONS[name];
  return s;
}

const fmtTime = iso => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtDay = key => new Date(S.keyToUtc(key)).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const typing = () => {
  const a = document.activeElement;
  return a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "button" && a.type !== "checkbox"));
};

function toast(text) {
  if (!text) return;
  $toast.textContent = text;
  $toast.classList.remove("show");
  void $toast.offsetWidth;
  $toast.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.classList.remove("show"), 3400);
}

const praise = kind => toast(pick(kind, state.profile));

// ---------- state changes ----------

function commit(fn, { rerender = true } = {}) {
  fn(state);
  sync.save(state);
  if (rerender) render();
}

const now = () => new Date();
const stamp = () => Date.now();

function setProfile(patch) {
  state.profile = { ...state.profile, ...patch, u: stamp() };
}

function setNotes(patch) {
  state.notes = { ...state.notes, ...patch, u: stamp() };
}

function today() {
  const key = S.dayKey();
  if (!state.days[key] || state.days[key].r !== state.program.round) prepareToday();
  return { key, day: state.days[key] };
}

function patchDay(patch) {
  const { key, day } = today();
  state.days[key] = { ...day, ...patch, u: stamp() };
}

// Makes sure today's record exists (and is saved), noting a return after a gap.
function prepareToday() {
  const key = S.dayKey();
  const had = state.days[key] && state.days[key].r === state.program.round;
  if (had) return;
  const prev = S.lastOpenBefore(state, key);
  const { day } = S.ensureToday(state);
  if (prev && S.daysBetween(prev, key) >= 2) day.comeback = true;
  sync.save(state);
}

// Marks the order a tool belongs to as done: today's, if today's order uses
// that tool, otherwise the carried one (for therapist, the given day).
function completeAction(action, pdayHint) {
  const { key, day } = today();
  const todays = P.cardFor(day.pday, state.profile, day.swap);
  let target = null;
  if (todays.action === action && !S.resolution(state, day.pday) && (!pdayHint || pdayHint === day.pday)) {
    target = day.pday;
  } else {
    const open = S.stillOpen(state, day.pday + 1).find(d => d.action === action && (!pdayHint || d.day === pdayHint));
    if (open) target = open.day;
  }
  if (!target && pdayHint && pdayHint <= day.pday) {
    const r = S.resolution(state, pdayHint);
    if (!r || r.how !== "done") target = pdayHint;
  }
  if (!target) return false;
  const title = P.cardFor(target, state.profile).title;
  S.resolve(state, target, "done", key);
  S.addLog(state, key, "order", title, `o:${state.program.round}:${target}`);
  return true;
}

// ---------- shell ----------

const ALIASES = { safety: "plan", worry: "worries" };

function go(name) {
  name = ALIASES[name] || name;
  if (name === "checkin" && VIEWS.checkin.st && VIEWS.checkin.st.saved) VIEWS.checkin.st = null;
  view = name;
  render();
  window.scrollTo(0, 0);
}

function header() {
  const hour = new Date().getHours();
  const part = hour < 4 ? "Late night" : hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : hour < 22 ? "Evening" : "Late night";
  const name = state.profile.name ? `, ${state.profile.name}` : "";
  return h("header", { class: "top" },
    h("button", { class: "brand", onclick: () => go("today"), "aria-label": "Today" },
      h("span", { class: "brand-name" }, "Rut Breaker"),
      h("span", { class: "greet" }, `${part}${name}.`)),
    h("div", { class: "top-actions" },
      h("span", { class: `sync-dot ${syncInfo.kind}`, title: syncInfo.text, "aria-label": syncInfo.text, id: "syncdot" }),
      h("button", { class: "rough", onclick: () => go("reset"), "aria-label": "Rough moment" }, icon("ring"), h("span", null, "Rough moment")),
      h("button", { class: "icon-btn", onclick: () => go("settings"), "aria-label": "Settings" }, icon("gear"))));
}

function tabbar() {
  const tab = (name, label, ic) => h("button", {
    class: `tab${view === name ? " on" : ""}`, onclick: () => go(name), "aria-current": view === name ? "page" : null
  }, icon(ic), h("span", null, label));
  return h("nav", { class: "tabs" },
    tab("today", "Today", "today"), tab("worries", "Worries", "worry"),
    tab("plan", "Plan", "plan"), tab("progress", "Progress", "progress"));
}

function updateSyncDot() {
  const dot = document.getElementById("syncdot");
  if (dot) { dot.className = `sync-dot ${syncInfo.kind}`; dot.title = syncInfo.text; dot.setAttribute("aria-label", syncInfo.text); }
  const line = document.getElementById("syncline");
  if (line) line.textContent = syncInfo.text;
}

function render() {
  if (!state) return;
  if (typing()) { pendingRender = true; return; }
  pendingRender = false;
  if (!state.meta.introSeen) view = "intro";
  const fn = VIEWS[view] || VIEWS.today;
  const chrome = !["intro"].includes(view);
  $app.replaceChildren(...(chrome ? [header(), h("div", { class: "view" }, fn()), tabbar()] : [h("div", { class: "view" }, fn())]));
}

document.addEventListener("focusout", () => setTimeout(() => { if (pendingRender && !typing()) render(); }, 0));

// Text boxes grow with what's in them instead of scrolling inside the card.
function autosize(t) {
  t.style.height = "auto";
  t.style.height = `${t.scrollHeight + 2}px`;
}
document.addEventListener("input", e => { if (e.target.tagName === "TEXTAREA") autosize(e.target); });
new MutationObserver(() => document.querySelectorAll("#app textarea").forEach(autosize))
  .observe($app, { childList: true });

const back = (label = "Back to today", to = "today") => h("button", { class: "back", onclick: () => go(to) }, `← ${label}`);

function section(title, ...kids) {
  return h("section", { class: "card" }, title ? h("h2", null, title) : null, ...kids);
}

// ---------- Today ----------

function checkinStrip(day) {
  const pickBtn = (field, n, label, extra) => h("button", {
    class: `pill${day[field] === n ? " on" : ""}`, onclick: () => commit(() => {
      patchDay({ [field]: n, ...(extra || {}) });
      if (field === "mood" && n === 1 && !day.floorDay) { patchDay({ floorDay: true }); praise("floorDay"); }
    })
  }, label);

  const setWake = minsAgo => commit(() => {
    const t = new Date(Date.now() - minsAgo * 60_000);
    const wake = S.clockOf(t);
    patchDay({ wake });
    const { key } = today();
    if (state.profile.anchor && S.nearAnchor(wake, state.profile.anchor)) {
      S.setFloor(state, key, "anchor", true, `Up near ${P.formatClock(state.profile.anchor)}`);
      praise("anchor");
    }
  });

  const filled = day.mood && day.anx && day.wake;
  if (filled && !checkinStrip.editing) {
    const moodWord = ["", "flattened", "heavy", "meh", "okay", "good"][day.mood];
    const anxWord = ["", "calm", "a little", "some", "a lot", "buzzing"][day.anx];
    return h("button", { class: "summary-line", onclick: () => { checkinStrip.editing = true; render(); } },
      `Today: ${moodWord} · anxiety ${anxWord} · up ${P.formatClock(day.wake)}`, h("span", { class: "muted" }, " · edit"));
  }

  return section(null,
    h("p", { class: "eyebrow" }, "Quick check, 10 seconds"),
    h("div", { class: "q" }, h("span", { class: "q-label" }, "How heavy is today?"),
      h("div", { class: "pills" }, ["Flattened", "Heavy", "Meh", "Okay", "Good"].map((l, i) => pickBtn("mood", i + 1, l)))),
    h("div", { class: "q" }, h("span", { class: "q-label" }, "Anxiety?"),
      h("div", { class: "pills" }, ["Calm", "A little", "Some", "A lot", "Buzzing"].map((l, i) => pickBtn("anx", i + 1, l)))),
    h("div", { class: "q" }, h("span", { class: "q-label" }, "Up since about"),
      h("div", { class: "pills" },
        h("button", { class: "pill", onclick: () => setWake(0) }, "Just now"),
        h("button", { class: "pill", onclick: () => setWake(60) }, "An hour ago"),
        h("button", { class: "pill", onclick: () => setWake(180) }, "3 hours ago"),
        h("input", { type: "time", class: "pill time", "aria-label": "Wake-up time", value: day.wake || "",
          onchange: e => { if (e.target.value) commit(() => patchDay({ wake: e.target.value })); } }))),
    filled ? h("button", { class: "link", onclick: () => { checkinStrip.editing = false; render(); } }, "Done") : null);
}

function orderCard(key, day) {
  const card = P.cardFor(day.pday, state.profile, day.swap);
  const res = S.resolution(state, day.pday);
  const phase = P.phaseFor(day.pday);
  const maint = day.pday > P.PROGRAM_DAYS;
  const eyebrow = maint ? `Maintenance · day ${day.pday}` : `Day ${day.pday} of ${P.PROGRAM_DAYS} · ${phase.name}`;
  const round = state.program.round;

  const resolve = how => commit(() => {
    S.resolve(state, day.pday, how, key);
    const id = `o:${round}:${day.pday}`;
    if (how === "done") S.addLog(state, key, "order", card.title, id);
    else if (how === "floor") S.addLog(state, key, "order", `Floor version: ${card.floor}`, id);
    else if (state.log[id]) state.log[id] = { ...state.log[id], del: true, u: stamp() };
  }) || praise(how === "done" ? "order" : how === "floor" ? "floorVersion" : "skip");

  const progress = h("div", { class: "dots", "aria-hidden": "true" },
    Array.from({ length: P.PROGRAM_DAYS }, (_, i) => {
      const r = S.resolution(state, i + 1);
      return h("span", { class: `d${r ? ` ${r.how}` : ""}${i + 1 === day.pday ? " now" : ""}` });
    }));

  if (res) {
    const next = P.cardFor(day.pday + 1, state.profile);
    const word = res.how === "done" ? "Done" : res.how === "floor" ? "Floor version done" : "Skipped";
    return h("section", { class: `card order resolved ${res.how}` },
      h("p", { class: "eyebrow" }, eyebrow),
      maint ? null : progress,
      h("h2", null, card.title),
      h("p", { class: "resolved-line" }, res.how !== "skip" ? icon("check", "ico ok") : null, `${word} · ${fmtTime(res.at)}`),
      h("p", { class: "muted" }, `Tomorrow: ${next.title}`),
      h("button", { class: "link", onclick: () => commit(() => {
        S.unresolve(state, day.pday);
        const id = `o:${round}:${day.pday}`;
        if (state.log[id]) state.log[id] = { ...state.log[id], del: true, u: stamp() };
      }) }, "Undo"));
  }

  const tool = card.action ? TOOL_LABELS[card.action] : null;
  const swapOpen = orderCard.swapOpen === key;
  return h("section", { class: `card order${day.floorDay ? " floorday" : ""}` },
    h("p", { class: "eyebrow" }, eyebrow),
    maint ? null : progress,
    h("p", { class: "kicker" }, "Today's order"),
    h("h2", { class: "order-title" }, card.title),
    day.floorDay
      ? h("div", { class: "floor-callout" }, h("strong", null, "Floor day. Just this: "), card.floor)
      : null,
    h("p", { class: `order-text${day.floorDay ? " dim" : ""}` }, card.order),
    h("div", { class: "chips" },
      h("span", { class: "chip" }, card.time),
      h("span", { class: "chip ghost" }, `Done when: ${card.done}`)),
    tool ? h("button", { class: "btn secondary wide", onclick: () => go(card.action) }, tool) : null,
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: () => resolve("done") }, icon("check"), "Done"),
      h("button", { class: "btn", onclick: () => resolve("floor") }, "Did the floor version")),
    h("details", { class: "why" }, h("summary", null, "Why this works"), h("p", null, card.why),
      h("p", { class: "muted" }, `Floor version: ${card.floor}`)),
    h("div", { class: "row-links" },
      !card.carry ? h("button", { class: "link", onclick: () => { orderCard.swapOpen = swapOpen ? null : key; render(); } }, "Swap for something else") : null,
      h("button", { class: "link", onclick: () => resolve("skip") }, "Not today")),
    swapOpen ? h("div", { class: "swaps" },
      P.swapsFor(card, [card.bankId]).slice(0, 4).map(b => {
        const c = P.cardFor(day.pday, state.profile, b.id);
        return h("button", { class: "swap", onclick: () => { orderCard.swapOpen = null; commit(() => patchDay({ swap: b.id })); } },
          h("strong", null, c.title), h("span", null, `${c.time} · ${c.order}`));
      }),
      day.swap ? h("button", { class: "link", onclick: () => { orderCard.swapOpen = null; commit(() => patchDay({ swap: null })); } }, "Back to the original order") : null)
      : null);
}

const TOOL_LABELS = {
  safety: "Open my safety plan",
  prescriber: "Open my prescriber message",
  checkin: "Start the check-in",
  anchor: "Pick my anchor",
  worry: "Open Worries",
  compassion: "Open the rewrite",
  therapist: "Open the therapist helper",
  runway: "Open the runway numbers",
  keepers: "Pick my keepers"
};

function floorCard(key, day) {
  const items = P.floorFor(day.pday, state.profile, !!day.floorDay);
  return section(day.floorDay ? "The floor (floor day: just these)" : "The floor",
    h("ul", { class: "floor" }, items.map(it => {
      const done = S.floorDone(day, it.id) || (it.id === "anchor" && S.nearAnchor(day.wake, state.profile.anchor));
      return h("li", null, h("button", {
        class: `floor-item${done ? " done" : ""}`, "aria-pressed": done ? "true" : "false",
        onclick: () => commit(() => S.setFloor(state, key, it.id, !done, it.label)) || (!done && praise(it.id))
      },
        h("span", { class: "box" }, done ? icon("check") : null),
        h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, it.label), h("span", { class: "fl-tip" }, it.tip))));
    })),
    h("label", { class: "switch" },
      h("input", { type: "checkbox", checked: !!day.floorDay, onchange: e => commit(() => patchDay({ floorDay: e.target.checked })) || (e.target.checked && praise("floorDay")) }),
      h("span", null, "Floor day: rough day, only the core three count")));
}

function sparkCard(key, day) {
  const sparks = state.profile.sparks || [];
  if (!sparks.length) return null;
  const res = S.resolution(state, day.pday);
  return section(res ? "You earned a spark" : "After the order: a spark",
    h("p", { class: "muted" }, res ? "Go do one. No guilt, it's part of the program." : "Fun is part of the program, not a reward for being perfect."),
    h("div", { class: "pills" }, sparks.map(sp => h("button", {
      class: "pill", onclick: () => commit(() => S.addLog(state, key, "spark", `Spark: ${sp}`)) || praise("generic")
    }, sp))));
}

function doneToday(key) {
  const items = S.logFor(state, key);
  const t = S.totals(state);
  return section("Done today",
    items.length
      ? h("ul", { class: "ledger" }, items.map(l => h("li", null, h("span", { class: "time" }, fmtTime(l.at)), l.text)))
      : h("p", { class: "muted" }, "Nothing yet. One tap on the floor and this starts filling up."),
    h("p", { class: "muted small" }, `${t.done} things done across ${t.days} day${t.days === 1 ? "" : "s"} you showed up.`),
    h("button", { class: `btn wide${new Date().getHours() >= 19 || new Date().getHours() < 4 ? " primary" : ""}`, onclick: () => go("close") }, "Close the day"));
}

const VIEWS = {};

VIEWS.today = () => {
  const { key, day } = today();
  const out = [];

  if (day.comeback) {
    out.push(h("section", { class: "card banner" },
      h("p", null, pick("comeback", state.profile)),
      h("button", { class: "link", onclick: () => commit(() => patchDay({ comeback: false })) }, "Got it")));
  }

  const prevKey = S.lastOpenBefore(state, key);
  const prev = prevKey && state.days[prevKey];
  if (prev && prev.intention && S.daysBetween(prevKey, key) === 1 && !day.intentionSeen) {
    out.push(h("section", { class: "card banner soft" },
      h("p", { class: "eyebrow" }, "Yesterday-you said the first move is"),
      h("p", { class: "big" }, `“${prev.intention}”`),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => commit(() => { S.addLog(state, key, "first", `First move: ${prev.intention}`); patchDay({ intentionSeen: true }); }) || praise("generic") }, "Did it"),
        h("button", { class: "btn", onclick: () => commit(() => patchDay({ intentionSeen: true })) }, "Later"))));
  }

  const phase = P.phaseFor(day.pday);
  if ((day.pday === phase.days?.[0] || (day.pday === P.PROGRAM_DAYS + 1)) && !day.phaseSeen) {
    out.push(h("section", { class: "card banner soft" },
      h("p", { class: "eyebrow" }, phase.n <= 4 ? `Week ${phase.n}: ${phase.name}` : phase.name),
      h("p", null, phase.intro),
      h("button", { class: "link", onclick: () => commit(() => patchDay({ phaseSeen: true })) }, "Let's go")));
  }

  out.push(checkinStrip(day));

  if (day.pday > P.PROGRAM_DAYS && S.checkinDue(state, key)) {
    out.push(h("section", { class: "card banner" },
      h("p", null, "Weekly check-in is due."),
      h("button", { class: "btn primary", onclick: () => go("checkin") }, "Start the check-in")));
  }

  const open = S.stillOpen(state, day.pday);
  if (open.length) {
    out.push(section("Still open",
      h("p", { class: "muted small" }, "These stay here until they're done. You asked to be reminded until it happens."),
      h("ul", { class: "open-list" }, open.map(d => {
        const c = P.cardFor(d.day, state.profile);
        return h("li", null, h("button", { class: "open-item", onclick: () => go(d.action) },
          h("strong", null, c.title), h("span", null, c.floor ? `Smallest step: ${c.floor}` : "")));
      }))));
  }

  out.push(orderCard(key, day));

  if (day.pday === P.PROGRAM_DAYS && S.resolution(state, P.PROGRAM_DAYS) && !state.program.chose) {
    out.push(section("What's next?",
      h("p", null, "You finished the 28 days. Pick one:"),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => commit(() => { state.program = { ...state.program, chose: "rotation", u: stamp() }; }) }, "My keeper rotation"),
        h("button", { class: "btn", onclick: () => { if (confirm("Start the 28 days over from day 1? Your history, plan and check-ins stay.")) commit(() => S.restartProgram(state)); } }, "Run the 28 days again"))));
  }

  out.push(floorCard(key, day));
  out.push(sparkCard(key, day));
  out.push(doneToday(key));
  return out;
};

// ---------- Rough moment ----------

VIEWS.reset = () => {
  const dog = state.profile.dog;
  const breathe = h("div", { class: "breathe" },
    h("div", { class: "orb", id: "orb" }),
    h("p", { class: "breathe-cue", id: "cue" }, "Ready when you are."),
    h("p", { class: "muted small", id: "rounds" }, ""));
  const startBtn = h("button", { class: "btn primary wide", onclick: () => runBreathing(startBtn) }, "Start breathing (about 2 minutes)");

  return [
    back(),
    h("section", { class: "card" },
      h("h1", null, "Rough moment"),
      h("p", null, "Three minutes. You don't have to feel better yet, just follow along."),
      h("h2", null, "1. Breathe out longer than you breathe in"),
      breathe, startBtn,
      h("h2", null, "2. Cold"),
      h("p", null, "Splash cold water on your face, or hold something cold for 30 seconds. It slows your heart down fast."),
      h("h2", null, "3. Then pick one"),
      h("ul", { class: "plain" },
        h("li", null, dog ? `Walk ${dog} with a podcast or a call in your ears.` : "Walk with a podcast or a call in your ears."),
        h("li", null, "Put on music you love, loud."),
        h("li", null, "Message someone from your plan. Just 'hey, rough night'."),
        h("li", null, "Do the next tiny thing: water, food, or the floor.")),
      h("button", { class: "btn wide", onclick: () => { const { key } = today(); commit(() => S.addLog(state, key, "reset", "Rode out a rough moment")); praise("reset"); } }, "I rode it out")),
    h("section", { class: "card help" },
      h("h2", null, "Still bad? This is what these are for."),
      h("div", { class: "actions" },
        h("a", { class: "btn primary", href: "tel:988" }, "Call 988"),
        h("a", { class: "btn primary", href: "sms:988" }, "Text 988"),
        h("button", { class: "btn", onclick: () => go("plan") }, "Open my plan")),
      h("p", { class: "muted small" }, "988 is free, confidential, and open all day and night in the US. If you're in danger right now, call 911."))
  ];
};

function runBreathing(btn) {
  const orb = document.getElementById("orb");
  const cue = document.getElementById("cue");
  const rounds = document.getElementById("rounds");
  if (!orb) return;
  clearTimeout(runBreathing.t);
  const total = 12;
  let n = 0;
  btn.textContent = "Stop";
  btn.onclick = () => { clearTimeout(runBreathing.t); cue.textContent = "Stopped. That still counts."; orb.style.transform = "scale(1)"; btn.textContent = "Start again"; btn.onclick = () => runBreathing(btn); };
  const steps = [
    { text: "Breathe in through your nose…", ms: 2200, scale: 1.45 },
    { text: "…and a little more on top.", ms: 1100, scale: 1.6 },
    { text: "Long, slow breath out through your mouth.", ms: 6000, scale: 1 }
  ];
  let i = 0;
  const tick = () => {
    if (!document.body.contains(orb)) return;
    if (i === 0) { n++; rounds.textContent = `Breath ${n} of ${total}`; }
    if (n > total) { cue.textContent = "Done. Notice anything shift, even a little?"; rounds.textContent = ""; btn.textContent = "Again"; btn.onclick = () => runBreathing(btn); return; }
    const s = steps[i];
    cue.textContent = s.text;
    orb.style.transitionDuration = `${s.ms}ms`;
    orb.style.transform = `scale(${s.scale})`;
    i = (i + 1) % steps.length;
    runBreathing.t = setTimeout(tick, s.ms);
  };
  tick();
}

// ---------- Safety plan ----------

VIEWS.plan = () => {
  const s = state.safety;
  const onToday = (() => {
    const { day } = today();
    const c = P.cardFor(day.pday, state.profile, day.swap);
    return (c.action === "safety" && !S.resolution(state, day.pday)) || S.stillOpen(state, day.pday).some(d => d.action === "safety");
  })();
  return [
    h("section", { class: "card help" },
      h("h1", null, "My safety plan"),
      h("p", null, "For the days the dark thoughts get loud. Work down the list until something helps."),
      h("div", { class: "actions" },
        h("a", { class: "btn primary", href: "tel:988" }, "Call 988"),
        h("a", { class: "btn primary", href: "sms:988" }, "Text 988"),
        h("a", { class: "btn", href: "https://988lifeline.org/chat/", target: "_blank", rel: "noopener" }, "Chat online")),
      h("p", { class: "muted small" }, "In danger right now: 911 or the nearest ER.")),
    P.SAFETY_SECTIONS.map((sec, i) => section(`${i + 1}. ${sec.title}`,
      h("p", { class: "muted small" }, sec.hint),
      h("textarea", { rows: Math.max(3, (s[sec.id] || "").split("\n").length + 1), value: s[sec.id] || "", "aria-label": sec.title,
        oninput: e => commit(() => { state.safety = { ...state.safety, [sec.id]: e.target.value, u: stamp() }; }, { rerender: false }) }))),
    h("section", { class: "card" },
      h("p", { class: "muted small" }, "Take a screenshot of this page so you have it even without signal. Edits save as you type."),
      onToday ? h("button", { class: "btn primary wide", onclick: () => { commit(() => completeAction("safety")); praise("order"); go("today"); } }, "It's mine now") : null)
  ];
};

// ---------- Prescriber, therapist ----------

async function copy(text, done = "Copied.") {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { toast("Couldn't copy. Long-press the text to copy it."); }
}

VIEWS.prescriber = () => {
  const text = state.notes.prescriber || P.TEMPLATES.prescriber;
  return [
    back(),
    section("Message to your prescriber",
      h("p", null, "Edit anything that isn't true. Then send it however you normally reach them: patient portal, text, or read it out on a call."),
      h("textarea", { rows: 12, value: text, "aria-label": "Prescriber message",
        oninput: e => commit(() => setNotes({ prescriber: e.target.value }), { rerender: false }) }),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => copy(document.querySelector("textarea").value, "Message copied. Paste it in.") }, "Copy message"),
        h("button", { class: "btn primary", onclick: () => { commit(() => completeAction("prescriber")); praise("order"); go("today"); } }, "I sent it")),
      h("p", { class: "muted small" }, "No portal? Call the office and say: 'I need to send a message to my prescriber, it's about my medication and mood.' Then read this out."))
  ];
};

VIEWS.therapist = () => {
  const tmpl = P.TEMPLATES.therapist.replace("[your name]", state.profile.name || "[your name]");
  const { day } = today();
  return [
    back(),
    section("Find a therapist",
      h("ol", { class: "plain" },
        h("li", null, "Your insurance's member site has a 'find a provider' search. Filter for behavioral or mental health."),
        h("li", null, h("a", { href: "https://www.psychologytoday.com/us/therapists", target: "_blank", rel: "noopener" }, "Psychology Today's directory"),
          " lets you filter by issue (depression, anxiety, ADHD), insurance, and telehealth."),
        h("li", null, "Or ask your prescriber: 'Who do you refer people to?'")),
      h("h2", null, "Your shortlist"),
      h("textarea", { rows: 4, value: state.notes.therapists || "", placeholder: "One per line: name, email or phone",
        oninput: e => commit(() => setNotes({ therapists: e.target.value }), { rerender: false }) }),
      h("button", { class: "btn primary wide", onclick: () => { commit(() => completeAction("therapist", 16)); praise("order"); go("today"); } }, "Saved my shortlist")),
    section("Message to send them",
      h("p", { class: "tmpl" }, tmpl),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => copy(tmpl, "Template copied.") }, "Copy template"),
        day.pday >= 20 || S.resolution(state, 16)
          ? h("button", { class: "btn primary", onclick: () => { commit(() => completeAction("therapist", 20)); praise("order"); go("today"); } }, "I sent them")
          : null))
  ];
};

// ---------- Worries ----------

VIEWS.worries = () => {
  const { key } = today();
  const all = Object.entries(state.worries).filter(([, w]) => !w.del);
  const parked = all.filter(([, w]) => w.status === "parked").sort(([, a], [, b]) => (a.at < b.at ? -1 : 1));
  const steps = all.filter(([, w]) => w.status === "next" && !w.doneAt);
  const wt = state.profile.worryTime || "19:00";
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const inWindow = nowMin >= S.minutesOf(wt) && nowMin < S.minutesOf(wt) + 30;
  const processing = VIEWS.worries.processing || inWindow;

  const input = h("textarea", { rows: 2, placeholder: "What's looping?", "aria-label": "New worry" });
  const park = () => {
    const text = input.value.trim();
    if (!text) return;
    commit(() => { state.worries[S.newId("w:")] = { u: stamp(), at: now().toISOString(), key, text, status: "parked" }; });
    praise("worryParked");
  };

  const setW = (id, patch) => commit(() => { state.worries[id] = { ...state.worries[id], ...patch, u: stamp() }; });

  return [
    section("Park a worry",
      h("p", { class: "muted" }, `Get it out of your head. It waits here until your worry window at ${P.formatClock(wt)}.`),
      input,
      h("button", { class: "btn primary wide", onclick: park }, "Park it")),
    section(processing ? "Worry window: go through the box" : `Parked (${parked.length})`,
      parked.length ? null : h("p", { class: "muted" }, "Nothing parked. Nice."),
      h("ul", { class: "worries" }, parked.map(([id, w]) => h("li", { class: "worry" },
        h("p", null, w.text),
        processing ? h("div", { class: "worry-actions" },
          h("input", { type: "text", placeholder: "Something I can do this week…", id: `ns-${id}` }),
          h("div", { class: "actions" },
            h("button", { class: "btn", onclick: () => {
              const v = document.getElementById(`ns-${id}`).value.trim();
              if (!v) { toast("Write the next step first, even a tiny one."); return; }
              setW(id, { status: "next", next: v }); praise("worryDone");
            } }, "Next step"),
            h("button", { class: "btn", onclick: () => { setW(id, { status: "released" }); praise("worryDone"); } }, "Can't control it: let it go")))
          : null))),
      !processing && parked.length ? h("button", { class: "btn wide", onclick: () => { VIEWS.worries.processing = true; render(); } }, "Open the window now") : null),
    steps.length ? section("Next steps from worries",
      h("ul", { class: "floor" }, steps.map(([id, w]) => h("li", null, h("button", { class: "floor-item", onclick: () => {
        commit(() => { state.worries[id] = { ...w, doneAt: now().toISOString(), u: stamp() }; S.addLog(state, key, "worry", `Did: ${w.next}`); });
        praise("order");
      } }, h("span", { class: "box" }), h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, w.next), h("span", { class: "fl-tip" }, `For: ${w.text}`))))))) : null,
    section("Your worry window",
      h("p", { class: "muted small" }, "15 minutes each evening when worrying is allowed. Outside it, park and move on."),
      h("input", { type: "time", value: wt, "aria-label": "Worry window time",
        onchange: e => { if (e.target.value) commit(() => setProfile({ worryTime: e.target.value })); } }))
  ];
};

// ---------- Check-in ----------

VIEWS.checkin = () => {
  const st = VIEWS.checkin.st || (VIEWS.checkin.st = { i: 0, phq: [], gad: [] });
  const qs = [...P.PHQ9.map(t => ["phq", t]), ...P.GAD7.map(t => ["gad", t])];
  if (st.i >= qs.length) return checkinResults(st);
  const [which, text] = qs[st.i];
  const idx = which === "phq" ? st.i : st.i - P.PHQ9.length;
  return [
    h("button", { class: "back", onclick: () => { VIEWS.checkin.st = null; go("today"); } }, "← Not now"),
    h("section", { class: "card checkin" },
      h("p", { class: "eyebrow" }, `${st.i + 1} of ${qs.length} · over the last 2 weeks, how often have you been bothered by:`),
      h("h2", { class: "q-text" }, text),
      h("div", { class: "answers" }, P.ANSWERS.map((a, v) => h("button", {
        class: `answer${st[which][idx] === v ? " on" : ""}`, onclick: () => { st[which][idx] = v; st.i++; render(); }
      }, a))),
      st.i > 0 ? h("button", { class: "link", onclick: () => { st.i--; render(); } }, "← Previous question") : null)
  ];
};

function checkinResults(st) {
  const prev = S.checksSorted(state).pop() || null;
  const current = { phq: st.phq, gad: st.gad };
  if (!st.saved) {
    const { key } = today();
    commit(() => {
      state.checks[S.newId("c:")] = { u: stamp(), at: now().toISOString(), key, phq: st.phq, gad: st.gad };
      S.addLog(state, key, "checkin", "Weekly check-in");
      completeAction("checkin");
    }, { rerender: false });
    st.saved = true;
    st.prev = prev;
    setTimeout(() => praise("checkin"), 300);
  }
  const flags = S.checkFlags(current, st.prev);
  const p = S.score(st.phq), g = S.score(st.gad);
  const delta = (a, b) => (b == null ? "" : a === b ? " (same as last time)" : a < b ? ` (down ${b - a} from last time)` : ` (up ${a - b} from last time)`);
  const out = [
    h("section", { class: "card" },
      h("h1", null, "Check-in saved"),
      h("div", { class: "scores" },
        h("div", { class: "score" }, h("span", { class: "num" }, p), h("span", { class: "of" }, "/27"), h("span", { class: "lbl" }, `Depression (PHQ-9): ${P.phqBand(p)}${delta(p, st.prev && st.prev.phqScore)}`)),
        h("div", { class: "score" }, h("span", { class: "num" }, g), h("span", { class: "of" }, "/21"), h("span", { class: "lbl" }, `Anxiety (GAD-7): ${P.gadBand(g)}${delta(g, st.prev && st.prev.gadScore)}`))),
      h("p", { class: "muted small" }, "These are screening scores, not a diagnosis. They're most useful as a trend, and to show your prescriber.")),
  ];
  if (flags.urgent) {
    out.push(h("section", { class: "card help" },
      h("h2", null, "Please reach out today"),
      h("p", null, "You marked thoughts of being better off dead on more than half the days. That's heavy to carry alone, and you don't have to. Call or text 988, or someone from your plan."),
      h("div", { class: "actions" },
        h("a", { class: "btn primary", href: "tel:988" }, "Call 988"),
        h("a", { class: "btn primary", href: "sms:988" }, "Text 988"),
        h("button", { class: "btn", onclick: () => go("plan") }, "Open my plan"))));
  } else if (flags.safety) {
    out.push(h("section", { class: "card help" },
      h("h2", null, "About that last question"),
      h("p", null, "It isn't zero. Your plan is one tap away, and this is worth telling your prescriber. Your message is ready to send."),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => go("plan") }, "Open my plan"),
        h("button", { class: "btn", onclick: () => go("prescriber") }, "Prescriber message"))));
  }
  if (flags.callPrescriber && !flags.urgent) {
    out.push(section(null, h("p", null, flags.worse
      ? "Your depression score went up 5 or more since last time. That's worth a message to your prescriber this week, not next month."
      : "Your depression score is in the severe range. That's worth a message to your prescriber this week."),
      h("button", { class: "btn", onclick: () => go("prescriber") }, "Open my prescriber message")));
  }
  if (flags.better) out.push(section(null, h("p", null, "Down 5 or more points since last time. That's a real change, not noise. Whatever you've been doing, keep doing it.")));
  out.push(section("The trend", trendChart()));
  out.push(h("button", { class: "btn primary wide", onclick: () => { VIEWS.checkin.st = null; go("today"); } }, "Back to today"));
  return out;
}

// ---------- Anchor, runway, rewrite, keepers ----------

VIEWS.anchor = () => {
  const times = S.wakeTimes(state);
  const suggestion = S.suggestAnchor(state);
  const input = h("input", { type: "time", value: state.profile.anchor || suggestion || "10:00", "aria-label": "Anchor time" });
  return [
    back(),
    section("Your wake-up anchor",
      h("p", null, "Pick the time you'll be up most days, even after a bad night. Start near where you already are; you can nudge it earlier later."),
      times.length ? wakeChart(times) : h("p", { class: "muted" }, "No wake-up times logged yet. Pick something realistic."),
      suggestion ? h("p", null, "Your middle wake-up time lately: ", h("strong", null, P.formatClock(suggestion)), ".") : null,
      input,
      h("button", { class: "btn primary wide", onclick: () => {
        if (!input.value) return;
        commit(() => { setProfile({ anchor: input.value }); completeAction("anchor"); });
        toast(`Anchor set: ${P.formatClock(input.value)}. Now set an alarm for it.`);
        go("today");
      } }, "Set my anchor"),
      h("p", { class: "muted small" }, "Then set a phone alarm for it. In the first half hour after it goes off, get some daylight."))
  ];
};

VIEWS.runway = () => {
  const n = state.notes;
  const months = () => {
    const must = parseFloat(String(n.runwayMust).replace(/[^0-9.]/g, ""));
    const saved = parseFloat(String(n.runwaySaved).replace(/[^0-9.]/g, ""));
    return must > 0 && saved >= 0 ? (saved / must).toFixed(1) : null;
  };
  const out = h("p", { class: "big", id: "runway" }, months() ? `Runway: about ${months()} months.` : "Runway: fill in both numbers.");
  const upd = patch => commit(() => setNotes(patch), { rerender: false }) || (document.getElementById("runway").textContent = months() ? `Runway: about ${months()} months.` : "Runway: fill in both numbers.");
  return [
    back(),
    section("Put edges on the money worry",
      h("label", { class: "field" }, "Must-pay each month (rent, bills, minimums, food)",
        h("input", { type: "text", inputmode: "decimal", value: n.runwayMust || "", placeholder: "$", oninput: e => upd({ runwayMust: e.target.value }) })),
      h("label", { class: "field" }, "Saved, or could get to quickly",
        h("input", { type: "text", inputmode: "decimal", value: n.runwaySaved || "", placeholder: "$", oninput: e => upd({ runwaySaved: e.target.value }) })),
      out,
      h("label", { class: "field" }, "If my income stopped, the first thing I'd do is…",
        h("textarea", { rows: 3, value: n.firstMove || "", oninput: e => commit(() => setNotes({ firstMove: e.target.value }), { rerender: false }) })),
      h("p", { class: "muted small" }, "These numbers stay encrypted in your vault. Nobody else sees them."),
      h("button", { class: "btn primary wide", onclick: () => { commit(() => completeAction("runway")); praise("order"); go("today"); } }, "Done"))
  ];
};

VIEWS.compassion = () => {
  const dog = state.profile.dog;
  const a = h("textarea", { rows: 3, placeholder: "e.g. 'You've wasted months. Everyone else has it together.'" });
  const b = h("textarea", { rows: 4, placeholder: dog ? `What would you say to a friend, or to ${dog}, after the month you've had?` : "What would you say to a friend after the month you've had?" });
  const past = Object.values(state.journal).filter(j => !j.del).sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 5);
  return [
    back(),
    section("Rewrite the failure voice",
      h("label", { class: "field" }, "What the harsh voice says", a),
      h("label", { class: "field" }, "What you'd say to someone you love in your exact spot", b),
      h("button", { class: "btn primary wide", onclick: () => {
        if (!a.value.trim() || !b.value.trim()) { toast("Both boxes, even a few words each."); return; }
        const { key } = today();
        commit(() => {
          state.journal[S.newId("j:")] = { u: stamp(), at: now().toISOString(), a: a.value.trim(), b: b.value.trim() };
          S.addLog(state, key, "compassion", "Rewrote the failure voice");
          completeAction("compassion");
        });
        praise("order"); go("today");
      } }, "Save")),
    past.length ? section("Earlier rewrites", h("ul", { class: "plain" }, past.map(j => h("li", null, h("span", { class: "muted" }, j.a), h("br"), h("strong", null, j.b))))) : null
  ];
};

VIEWS.keepers = () => {
  const chosen = new Set(state.profile.keepers || []);
  const candidates = P.DAYS.filter(d => !d.carry && d.action !== "checkin" && d.action !== "keepers");
  return [
    back(),
    section("Name what helped",
      h("p", null, "Mark up to 5. After day 28, your daily order rotates through these."),
      h("ul", { class: "floor" }, candidates.map(d => {
        const on = chosen.has(d.day);
        const c = P.cardFor(d.day, state.profile);
        const r = S.resolution(state, d.day);
        return h("li", null, h("button", { class: `floor-item${on ? " done" : ""}`, onclick: () => {
          if (!on && chosen.size >= 5) { toast("Five max. Unmark one first."); return; }
          commit(() => setProfile({ keepers: on ? [...chosen].filter(x => x !== d.day) : [...chosen, d.day] }));
        } }, h("span", { class: "box" }, on ? icon("check") : null),
          h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, c.title), h("span", { class: "fl-tip" }, r ? (r.how === "skip" ? "skipped" : "you did this") : "not reached yet"))));
      })),
      h("button", { class: "btn primary wide", onclick: () => { if (!chosen.size) { toast("Mark at least one."); return; } commit(() => completeAction("keepers")); praise("order"); go("today"); } }, "These are my keepers"))
  ];
};

// ---------- Close the day ----------

VIEWS.close = () => {
  const { key, day } = today();
  const items = S.logFor(state, key);
  const dog = state.profile.dog;
  const ideas = [
    state.profile.meds ? "Meds with food, then the order" : "Food, then the order",
    dog ? `Water, then ${dog} out` : "Water, then outside for 5 minutes",
    "Open Rut Breaker before my phone feed"
  ];
  const input = h("input", { type: "text", value: day.intention || "", placeholder: "When I wake up, I'll…", "aria-label": "Tomorrow's first move" });
  return [
    back(),
    section("Close the day",
      items.length
        ? [h("p", null, `You did ${items.length} thing${items.length === 1 ? "" : "s"} today:`),
           h("ul", { class: "ledger" }, items.map(l => h("li", null, h("span", { class: "time" }, fmtTime(l.at)), l.text)))]
        : h("p", null, "Quiet day. You still opened this, and that's not nothing."),
      h("h2", null, "Tomorrow's first move"),
      h("p", { class: "muted small" }, "Decide it now, so morning-you doesn't have to."),
      input,
      h("div", { class: "pills" }, ideas.map(i => h("button", { class: "pill", onclick: () => { input.value = i; } }, i))),
      h("button", { class: "btn primary wide", onclick: () => {
        commit(() => patchDay({ intention: input.value.trim(), closedAt: now().toISOString() }));
        praise("closeDay"); go("today");
      } }, "Close the day"))
  ];
};

// ---------- Progress ----------

function trendChart() {
  const checks = S.checksSorted(state);
  if (!checks.length) return h("p", { class: "muted" }, "No check-ins yet. The first one is on day 7.");
  const W = 320, H = 150, L = 26, R = 10, T = 12, B = 24;
  const x = i => checks.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (checks.length - 1);
  const y = v => T + (H - T - B) * (1 - v / 27);
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Check-in scores over time" });
  svg.append(el("line", { x1: L, x2: W - R, y1: y(10), y2: y(10), class: "thresh" }));
  svg.append(el("text", { x: 2, y: y(10) + 4, class: "axis" }, "10"));
  svg.append(el("text", { x: 2, y: y(0) + 4, class: "axis" }, "0"));
  svg.append(el("text", { x: 2, y: y(27) + 8, class: "axis" }, "27"));
  for (const [field, cls] of [["phqScore", "phq"], ["gadScore", "gad"]]) {
    svg.append(el("polyline", { points: checks.map((c, i) => `${x(i)},${y(c[field])}`).join(" "), class: `line ${cls}` }));
    checks.forEach((c, i) => {
      svg.append(el("circle", { cx: x(i), cy: y(c[field]), r: 3.5, class: `pt ${cls}` }));
      // Depression labels sit below their point, anxiety labels above, so
      // close scores don't print on top of each other.
      const dy = cls === "phq" ? (c.phqScore <= c.gadScore ? 16 : -8) : (c.gadScore < c.phqScore ? 16 : -8);
      svg.append(el("text", { x: x(i), y: y(c[field]) + dy, class: `lab ${cls}`, "text-anchor": "middle" }, String(c[field])));
    });
  }
  checks.forEach((c, i) => {
    if (checks.length <= 6 || i === 0 || i === checks.length - 1) {
      svg.append(el("text", { x: x(i), y: H - 6, class: "axis", "text-anchor": "middle" }, new Date(c.at).toLocaleDateString([], { month: "short", day: "numeric" })));
    }
  });
  return h("div", null, svg,
    h("p", { class: "legend" }, h("span", { class: "key phq" }), "Depression (PHQ-9) ", h("span", { class: "key gad" }), "Anxiety (GAD-7) ", h("span", { class: "muted" }, "· dashed line: 10, where 'moderate' starts")));
}

function wakeChart(times) {
  const W = 320, rowH = 14, H = times.length * rowH + 22;
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Wake-up times" });
  const L = 48, R = 8;
  const xOf = hhmm => { let m = S.minutesOf(hhmm) - S.ROLL_HOUR * 60; if (m < 0) m += 1440; return L + (m / 1440) * (W - L - R); };
  for (const t of ["06:00", "12:00", "18:00", "00:00"]) {
    svg.append(el("line", { x1: xOf(t), x2: xOf(t), y1: 0, y2: H - 18, class: "grid" }));
    svg.append(el("text", { x: xOf(t), y: H - 4, class: "axis", "text-anchor": "middle" }, P.formatClock(t)));
  }
  times.forEach((t, i) => {
    const yy = i * rowH + 9;
    svg.append(el("text", { x: 0, y: yy + 4, class: "axis" }, fmtDay(t.key).split(",")[0]));
    svg.append(el("circle", { cx: xOf(t.wake), cy: yy, r: 4, class: "pt wake" }));
  });
  if (state.profile.anchor) svg.append(el("line", { x1: xOf(state.profile.anchor), x2: xOf(state.profile.anchor), y1: 0, y2: H - 18, class: "anchor-line" }));
  return svg;
}

VIEWS.progress = () => {
  const t = S.totals(state);
  const key = S.dayKey();
  const last14 = Array.from({ length: 14 }, (_, i) => S.addDays(key, i - 13));
  const moodClass = d => (d && d.mood ? `m${d.mood}` : "none");
  const byDay = {};
  for (const l of Object.values(state.log)) if (!l.del) (byDay[l.key] = byDay[l.key] || []).push(l);
  const dayKeys = Object.keys(byDay).sort().reverse();
  const times = S.wakeTimes(state);
  return [
    h("section", { class: "card stats" },
      h("div", { class: "stat" }, h("span", { class: "num" }, t.done), h("span", { class: "lbl" }, "things done")),
      h("div", { class: "stat" }, h("span", { class: "num" }, t.days), h("span", { class: "lbl" }, "days you showed up")),
      h("div", { class: "stat" }, h("span", { class: "num" }, Math.min(S.nextPday(state) - 1, P.PROGRAM_DAYS)), h("span", { class: "lbl" }, `of ${P.PROGRAM_DAYS} days`))),
    section("Last two weeks",
      h("div", { class: "mood-row" }, last14.map(k => {
        const d = state.days[k];
        return h("div", { class: "mood-cell" }, h("span", { class: `mood-dot ${moodClass(d)}`, title: d && d.mood ? `${k}: ${["", "flattened", "heavy", "meh", "okay", "good"][d.mood]}` : `${k}: no check` }),
          h("span", { class: "mood-day" }, fmtDay(k).slice(0, 2)));
      })),
      h("p", { class: "legend" }, h("span", { class: "mood-dot m1" }), "flattened ", h("span", { class: "mood-dot m3" }), "meh ", h("span", { class: "mood-dot m5" }), "good"),
      h("p", { class: "muted small" }, "No streaks here on purpose. A missed day doesn't erase anything.")),
    section("Check-ins", trendChart(),
      h("button", { class: "btn wide", onclick: () => { VIEWS.checkin.st = null; go("checkin"); } }, "Take a check-in now")),
    times.length >= 3 ? section("Wake-up times", wakeChart(times)) : null,
    section("Everything you've done",
      dayKeys.length ? dayKeys.slice(0, 30).map((k, i) => h("details", { class: "daylog", open: i === 0 },
        h("summary", null, `${fmtDay(k)} · ${byDay[k].length}`),
        h("ul", { class: "ledger" }, byDay[k].sort((a, b) => (a.at < b.at ? -1 : 1)).map(l => h("li", null, h("span", { class: "time" }, fmtTime(l.at)), l.text)))))
        : h("p", { class: "muted" }, "It starts with the first tap."))
  ];
};

// ---------- Settings ----------

function link() {
  return `${location.origin}/rut/#k=${sync.secret}`;
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function nudgeIcs(time) {
  const [hh, mm] = time.split(":");
  const start = S.addDays(S.dayKey(), 1).replace(/-/g, "") + `T${hh}${mm}00`;
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const url = `${location.origin}/rut/`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//dhole.dev//Rut Breaker//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:rut-nudge-${S.newId()}@dhole.dev`, `DTSTAMP:${dtstamp}`, `DTSTART:${start}`,
    "DURATION:PT10M", "RRULE:FREQ=DAILY", "SUMMARY:Rut Breaker: today's order",
    `DESCRIPTION:Open ${url} and do today's order. The floor version counts.`, `URL:${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Rut Breaker: today's order", "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", ""
  ].join("\r\n");
}

VIEWS.settings = () => {
  const p = state.profile;
  const field = (label, k, attrs = {}) => h("label", { class: "field" }, label,
    h("input", { type: "text", value: Array.isArray(p[k]) ? p[k].join(", ") : (p[k] || ""), ...attrs,
      oninput: e => commit(() => setProfile({ [k]: k === "sparks" ? e.target.value.split(",").map(x => x.trim()).filter(Boolean) : e.target.value }), { rerender: false }) }));
  const nudge = h("input", { type: "time", value: p.nudgeTime || "13:00", "aria-label": "Nudge time" });
  let showCode = VIEWS.settings.showCode;
  return [
    back(),
    section("Your devices",
      h("p", null, "Open your private link once on each device (phone, laptop, PC) and it stays signed in. Everything syncs, encrypted, through dhole.dev."),
      h("p", { class: "muted small" }, "Anyone with the link can open your program, so keep it to yourself."),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => copy(link(), "Link copied. Send it to your other device.") }, "Copy my link"),
        h("button", { class: "btn", onclick: () => { VIEWS.settings.showCode = !showCode; render(); } }, showCode ? "Hide code" : "Show code")),
      showCode ? h("p", { class: "code" }, formatSecret(sync.secret)) : null,
      showCode ? h("p", { class: "muted small" }, "On another device: open dhole.dev/rut, choose 'I have a code', and type this.") : null,
      h("details", { class: "why" }, h("summary", null, "Add it to your home screen"),
        h("p", null, h("strong", null, "iPhone: "), "open your link in Safari, tap Share, then Add to Home Screen."),
        h("p", null, h("strong", null, "Android: "), "open your link in Chrome, tap ⋮, then Add to Home screen or Install app."),
        h("p", null, h("strong", null, "PC or laptop: "), "bookmark your link, or in Chrome or Edge use Install from the address bar."))),
    section("Daily nudge",
      h("p", { class: "muted" }, "Adds a daily calendar reminder that opens Rut Breaker. Your calendar app does the nagging."),
      nudge,
      h("button", { class: "btn wide", onclick: () => { commit(() => setProfile({ nudgeTime: nudge.value }), { rerender: false }); download("rut-breaker-nudge.ics", nudgeIcs(nudge.value || "13:00"), "text/calendar"); } }, "Download calendar reminder")),
    section("About you",
      field("What should I call you?", "name"),
      field("Your dog's name (blank if none)", "dog"),
      field("Your meds, as you'd like them on the floor list (blank to hide)", "meds"),
      field("Your sparks: things that still give you a little lift, comma-separated", "sparks"),
      h("label", { class: "field" }, "Wake-up anchor",
        h("input", { type: "time", value: p.anchor || "", onchange: e => commit(() => setProfile({ anchor: e.target.value }), { rerender: false }) })),
      h("label", { class: "field" }, "Worry window",
        h("input", { type: "time", value: p.worryTime || "19:00", onchange: e => commit(() => setProfile({ worryTime: e.target.value }), { rerender: false }) }))),
    section("Program",
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => { commit(() => { state.meta = { ...state.meta, introSeen: false, u: stamp() }; }); } }, "How this works"),
        h("button", { class: "btn", onclick: () => { if (confirm("Restart the 28 days from day 1? Your history, plan and check-ins stay.")) { commit(() => S.restartProgram(state)); go("today"); } } }, "Restart the 28 days"))),
    section("Sync and data",
      h("p", { id: "syncline", class: "muted" }, syncInfo.text || "…"),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => sync.pull().then(() => { state = sync.state; render(); toast("Synced."); }) }, "Sync now"),
        h("button", { class: "btn", onclick: () => download("rut-breaker-export.json", JSON.stringify(state, null, 2), "application/json") }, "Export my data")),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => { if (confirm("Sign this device out? Your program stays on your other devices and the server. You'll need your link or code to get back in.")) { device.forget(sync.keys.id); location.replace("/rut/"); } } }, "Sign this device out"),
        h("button", { class: "btn danger", onclick: async () => {
          if (!confirm("Delete your whole program, everywhere? This can't be undone.")) return;
          if (!confirm("Really delete it all: check-ins, plan, history?")) return;
          const ok = await deleteVault(sync.keys);
          if (!ok) { toast("Couldn't reach the server. Nothing was deleted."); return; }
          device.forget(sync.keys.id);
          location.replace("/rut/");
        } }, "Delete everything")))
  ];
};

// ---------- First run ----------

VIEWS.intro = () => [
  h("section", { class: "card intro" },
    h("p", { class: "eyebrow" }, "Rut Breaker"),
    h("h1", null, state.profile.name ? `Hey ${state.profile.name}. Here's how this works.` : "Here's how this works."),
    h("ol", { class: "rules" }, P.RULES.map(r => h("li", null, r))),
    h("p", { class: "muted" }, "Four weeks: Floor, Rhythm, Momentum, Own it. Then you keep what worked."),
    h("button", { class: "btn primary wide", onclick: () => { commit(() => { state.meta = { ...state.meta, introSeen: true, u: stamp() }; }); go("today"); } }, "Show me today's order"))
];

function welcome(error) {
  const codeInput = h("input", { type: "text", placeholder: "Paste your link or type your code", autocapitalize: "characters", autocomplete: "off", spellcheck: "false" });
  const nameInput = h("input", { type: "text", placeholder: "What should I call you?" });
  const dogInput = h("input", { type: "text", placeholder: "Your dog's name (optional)" });
  $app.replaceChildren(h("div", { class: "view" },
    h("section", { class: "card intro" },
      h("p", { class: "eyebrow" }, "Rut Breaker"),
      h("h1", null, "A day-by-day way out of a rut."),
      h("p", null, "One small order a day, a daily floor of basics, and real praise for doing them. Missed days are absorbed. Nothing to catch up on, ever."),
      error ? h("p", { class: "error" }, error) : null),
    section("I have a link or code",
      codeInput,
      h("button", { class: "btn primary wide", onclick: async () => {
        const secret = normalizeSecret(codeInput.value);
        if (!secret) { toast("That doesn't look like a Rut Breaker code."); return; }
        try {
          const keys = await deriveKeys(secret);
          const remote = await fetchVault(keys);
          if (!remote) { toast("No program found for that code."); return; }
        } catch { toast("Couldn't reach dhole.dev. Check your connection."); return; }
        location.replace(`/rut/#k=${secret}`);
        location.reload();
      } }, "Open my program")),
    section("Start fresh",
      nameInput, dogInput,
      h("button", { class: "btn wide", onclick: () => {
        const secret = newSecret();
        const s = S.emptyState();
        s.profile = { ...s.profile, name: nameInput.value.trim(), dog: dogInput.value.trim(), u: Date.now() };
        start(secret, s);
      } }, "Start my program"),
      h("p", { class: "muted small" }, "Your program is encrypted on this device before it's synced. Only your private link can open it."))));
}

// ---------- boot ----------

async function start(secret, fresh = null) {
  device.setSecret(secret);
  if (!location.hash.includes(secret)) history.replaceState(null, "", `/rut/#k=${secret}`);
  sync = new Sync(secret, {
    onChange: s => { state = s; render(); },
    onStatus: (text, kind) => {
      if (kind === "deleted") {
        device.forget(sync.keys && sync.keys.id);
        history.replaceState(null, "", "/rut/");
        state = null;
        return welcome("This program was deleted from another device.");
      }
      syncInfo = { text, kind };
      updateSyncDot();
    }
  });
  state = await sync.open();
  if (fresh && !state) { state = fresh; sync.save(state); }
  if (state) { prepareToday(); render(); }
  else $app.replaceChildren(h("p", { class: "boot" }, "Opening your program…"));

  await sync.pull();
  if (!sync.state) {
    state = S.emptyState();
    sync.save(state);
  } else {
    state = sync.state;
  }
  prepareToday();
  render();

  let lastKey = S.dayKey();
  const refresh = () => {
    if (S.dayKey() !== lastKey) { lastKey = S.dayKey(); prepareToday(); render(); }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { refresh(); sync.pull().then(() => { state = sync.state; }); }
    else sync.flush();
  });
  window.addEventListener("online", () => sync.push());
  window.addEventListener("pagehide", () => sync.flush());
  setInterval(refresh, 60_000);
}

function registerSW() {
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("/rut/sw.js", { scope: "/rut/" }).catch(() => {});
  }
}

export async function boot() {
  registerSW();
  // A link opened into an already-open tab only changes the fragment, which
  // doesn't reload the page: start over with the new code.
  window.addEventListener("hashchange", () => {
    const s = normalizeSecret(location.hash);
    if (s && (!sync || sync.secret !== s)) location.reload();
  });
  const hasHash = /[#&]k=/.test(location.hash);
  const fromHash = normalizeSecret(location.hash);
  if (hasHash && !fromHash) return welcome("That link looks cut off. Paste the whole thing, or type your code.");
  const secret = fromHash || device.secret();
  if (!secret) return welcome();
  try {
    await start(secret);
  } catch (err) {
    console.error(err);
    $app.replaceChildren(h("div", { class: "view" }, section("Something went wrong opening your program",
      h("p", null, String(err && err.message || err)),
      h("button", { class: "btn wide", onclick: () => location.reload() }, "Try again"))));
  }
}
