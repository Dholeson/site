// Rut Breaker's interface. One module, plain DOM, no framework: render()
// rebuilds the current view from `state`, and every change goes through
// commit(), which saves to this device at once and syncs shortly after.
// Text fields save as you type without re-rendering, so focus is never lost.
//
// The game layer (game.js) rides on the log: every logged thing carries a
// skill and XP, finds drop from orders, and commit() notices level-ups.

import * as P from "./program.js";
import * as G from "./game.js";
import * as A from "./agenda.js";
import * as W from "./water.js";
import { pick } from "./praise.js";
import { play, buzz } from "./sound.js";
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
  den: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 20.5V11L12 4l8.5 7v9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 20.5v-4.5a3 3 0 0 1 6 0v4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 20.5h19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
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

const soundOn = () => state && state.profile.sound !== false;
const praise = kind => toast(pick(kind, state.profile));

// Praise plus the XP it earned, and a little tick.
function reward(kind, got) {
  let text = pick(got && got.big ? "bigOne" : kind, state.profile);
  if (got && got.xp) {
    const sk = G.SKILL[got.sk];
    text += `   +${got.xp} ${sk.icon} ${sk.name}`;
    if (soundOn()) play("tick");
    buzz(12);
  }
  toast(text);
}

// ---------- celebrations ----------

const queue = [];
let showing = false;

function celebrate(evt) {
  queue.push(evt);
  if (!showing) { showing = true; setTimeout(showNext, 380); }
}

function showNext() {
  const evt = queue.shift();
  if (!evt || !state) { showing = false; return; }
  let cls, big, kicker, title, sub, sting, pattern;
  if (evt.type === "loot") {
    const it = evt.item;
    cls = `loot ${it.rarity}`; big = it.icon;
    kicker = `${G.RARITIES.find(r => r.id === it.rarity).label} find`;
    title = it.name; sub = P.fill(it.flavor, state.profile);
    sting = it.rarity; pattern = it.rarity === "legendary" ? [60, 60, 60, 60, 200] : it.rarity === "rare" ? [40, 50, 120] : [30];
  } else if (evt.type === "level") {
    cls = "level"; big = evt.skill.icon;
    kicker = "Level up"; title = `${evt.skill.name} ${evt.level}`;
    sub = `Total level ${evt.total}. ${evt.skill.about}`;
    sting = "level"; pattern = [40, 60, 40, 60, 160];
  } else {
    cls = "theme"; big = "🎨";
    kicker = "Unlocked"; title = `${evt.theme.name} theme`;
    sub = `${evt.theme.blurb} Switch to it in the Den.`;
    sting = "rare"; pattern = [40, 50, 120];
  }
  const particles = Array.from({ length: 16 }, (_, i) => {
    const p = h("span", { class: "spark-p" });
    p.style.setProperty("--a", `${(i / 16) * 360}deg`);
    p.style.setProperty("--d", `${70 + (i % 4) * 22}px`);
    return p;
  });
  const close = () => { overlay.remove(); setTimeout(showNext, 160); };
  const overlay = h("div", { class: `burst ${cls}`, role: "dialog", "aria-modal": "true", "aria-label": `${kicker}: ${title}`, onclick: close },
    h("div", { class: "burst-card", onclick: e => e.stopPropagation() },
      h("div", { class: "burst-icon" }, h("span", null, big), particles),
      h("p", { class: "eyebrow" }, kicker),
      h("h2", null, title),
      h("p", { class: "muted" }, sub),
      h("button", { class: "btn primary wide", onclick: close }, evt.type === "loot" ? "Into the den" : "Hell yes")));
  document.body.append(overlay);
  overlay.querySelector("button").focus();
  if (soundOn()) play(sting);
  buzz(pattern);
}

// ---------- state changes ----------

// Every change goes through here. It saves, re-renders, and celebrates any
// level-up or theme unlock the change caused.
function commit(fn, { rerender = true } = {}) {
  const before = G.levels(state);
  const out = fn(state);
  sync.save(state);
  const after = G.levels(state);
  for (const sk of G.SKILLS) {
    if (after.skills[sk.id].level > before.skills[sk.id].level) {
      celebrate({ type: "level", skill: sk, level: after.skills[sk.id].level, total: after.total });
    }
  }
  for (const th of G.THEMES) if (th.need > 0 && before.total < th.need && after.total >= th.need) celebrate({ type: "theme", theme: th });
  if (rerender) render();
  return out;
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

// Logs something that earned XP. A fixed id makes it once-only (re-logging
// the same id just overwrites it).
function earn(key, kind, text, sk, xp, id = S.newId("l:")) {
  S.addLog(state, key, kind, text, id, now(), { sk, xp });
  return { sk, xp };
}

// Rolls a find once per source. A miss is recorded too, so undo-and-redo
// can't re-roll.
function find(src, chance, minRarity = "common") {
  const id = `d:${src}`;
  if (state.loot[id]) return null;
  const t = now();
  if (Math.random() >= chance) { state.loot[id] = { u: t.getTime(), at: t.toISOString(), item: null }; return null; }
  const item = G.rollFind(Math.random, { minRarity, pity: G.sinceLegendary(state) });
  state.loot[id] = { u: t.getTime(), at: t.toISOString(), item: item.id };
  celebrate({ type: "loot", item });
  return item;
}

const ratings = () => state.ratings || {};

function cardOf(pday) {
  const { day } = today();
  return P.cardFor(pday, state.profile, pday === day.pday ? day.swap : null, ratings());
}

// Resolves an order: done, floor version, or skip. Big ones (the carried
// care orders) are worth more and always drop a rare-or-better find, as does
// the last order of each week.
function finishOrder(pday, how, key) {
  const prev = S.resolution(state, pday);
  if (prev && prev.how === "done" && how !== "done") return null;
  const card = cardOf(pday);
  const round = state.program.round;
  const id = `o:${round}:${pday}`;
  const sk = G.skillOfCard(card);
  S.resolve(state, pday, how, key);
  if (how === "done") {
    const got = earn(key, "order", card.title, sk, card.carry ? G.XP.bigOne : G.XP.order, id);
    find(`o:${round}:${pday}:done`, 1, card.carry || [7, 14, 21, 28].includes(pday) ? "rare" : "common");
    return { ...got, big: card.carry };
  }
  if (how === "floor") {
    const got = earn(key, "order", `Floor version: ${card.floor}`, sk, G.XP.floorVersion, id);
    find(`o:${round}:${pday}:floor`, 0.5);
    return got;
  }
  if (state.log[id]) state.log[id] = { ...state.log[id], del: true, u: stamp() };
  return null;
}

// Marks the order a tool belongs to as done: today's, if today's order uses
// that tool, otherwise the carried one (for therapist, the given day).
function completeAction(action, pdayHint) {
  const { key, day } = today();
  const todays = cardOf(day.pday);
  let target = null;
  if (todays.action === action && !S.resolution(state, day.pday) && (!pdayHint || pdayHint === day.pday)) {
    target = day.pday;
  } else if (day.ahead && cardOf(day.ahead).action === action && !S.resolution(state, day.ahead) && (!pdayHint || pdayHint === day.ahead)) {
    target = day.ahead;
  } else {
    const open = S.stillOpen(state, day.pday + 1).find(d => d.action === action && (!pdayHint || d.day === pdayHint));
    if (open) target = open.day;
  }
  if (!target && pdayHint && pdayHint <= day.pday) {
    const r = S.resolution(state, pdayHint);
    if (!r || r.how !== "done") target = pdayHint;
  }
  if (!target) return null;
  return finishOrder(target, "done", key);
}

// ---------- the order timer ----------

let timer = null;
try { timer = JSON.parse(localStorage.getItem("rut.timer") || "null"); } catch { timer = null; }

function minutesIn(time) {
  const m = /(\d+)\s*min/.exec(time || "");
  return m ? Number(m[1]) : null;
}

function startTimer(key, pday, mins) {
  timer = { end: Date.now() + mins * 60_000, key, pday, mins };
  try { localStorage.setItem("rut.timer", JSON.stringify(timer)); } catch { /* fine */ }
  if (soundOn()) play("tick");
  render();
}

function stopTimer() {
  timer = null;
  try { localStorage.removeItem("rut.timer"); } catch { /* fine */ }
}

const clock = ms => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

function tickOrderTimer() {
  if (!timer) return;
  const left = timer.end - Date.now();
  const el = document.getElementById("timer-left");
  if (left <= 0) {
    stopTimer();
    if (soundOn()) play("timer");
    buzz([200, 100, 200, 100, 300]);
    toast("Time! Did it happen? Tap Done, or the floor version if that's what you got.");
    notify("Time's up on today's order", "Did it happen? Tap Done, or the floor version.");
    if (state && !typing()) render();
    return;
  }
  if (el) el.textContent = `${clock(left)} left`;
}

// ---------- the pomodoro ----------
//
// One timer at a time, kept in localStorage so it survives a reload or a
// closed tab: { itemId, key, phase: "focus" | "break" | "ready", mins, end,
// left (when paused), paused }. Phases end by timestamp, so a phone that
// slept through the end catches up the moment it wakes.

let pomo = null;
try { pomo = JSON.parse(localStorage.getItem("rut.pomo") || "null"); } catch { pomo = null; }

function savePomo() {
  try { pomo ? localStorage.setItem("rut.pomo", JSON.stringify(pomo)) : localStorage.removeItem("rut.pomo"); } catch { /* fine */ }
}

// Asks once, the first time a timer starts. Only used while the app is in
// the background.
function askNotify() {
  try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch { /* not supported */ }
}

function notify(title, body) {
  try {
    if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted" || !navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(r => r.showNotification(title, {
      body, tag: "rut-timer", renotify: true, icon: "/rut/icon-192.png", badge: "/rut/icon-192.png", vibrate: [200, 100, 200]
    })).catch(() => {});
  } catch { /* not supported */ }
}

const agendaSkill = key => ((state.days[key] || {}).dayType === "off" ? "joy" : "craft");

function blocksToday(key) {
  return Object.values(state.log).filter(l => !l.del && l.kind === "focus" && l.key === key).length;
}

function startBlock(itemId) {
  const it = state.agenda[itemId];
  if (!it) return;
  const mins = A.nextBlockMins(it);
  pomo = { itemId, key: it.key, phase: "focus", mins, end: Date.now() + mins * 60_000, paused: false };
  focusItem = itemId;
  savePomo();
  askNotify();
  if (soundOn()) play("tick");
  go("focus");
}

function pausePomo() {
  if (!pomo || pomo.paused) return;
  pomo = { ...pomo, paused: true, left: Math.max(0, pomo.end - Date.now()) };
  savePomo(); render();
}

function resumePomo() {
  if (!pomo || !pomo.paused) return;
  pomo = { ...pomo, paused: false, end: Date.now() + pomo.left };
  savePomo(); render();
}

function addFive() {
  if (!pomo) return;
  if (pomo.paused) pomo = { ...pomo, left: pomo.left + 5 * 60_000, mins: pomo.mins + 5 };
  else pomo = { ...pomo, end: pomo.end + 5 * 60_000, mins: pomo.mins + 5 };
  savePomo(); render();
}

function stopPomo() {
  pomo = null;
  savePomo();
}

// A focus block finished: XP for it, time on the item, then a break.
function endFocus() {
  const it = state.agenda[pomo.itemId];
  const key = pomo.key;
  const got = commit(() => {
    if (it) state.agenda[pomo.itemId] = { ...it, spent: (it.spent || 0) + pomo.mins, u: stamp() };
    return earn(key, "focus", `Focus block: ${it ? it.title : "task"}`, agendaSkill(key), A.XP_BLOCK);
  }, { rerender: false });
  const mins = A.breakMins(blocksToday(key));
  pomo = { ...pomo, phase: "break", mins, end: Date.now() + mins * 60_000, paused: false };
  savePomo();
  if (soundOn()) play("timer");
  buzz([200, 100, 200, 100, 300]);
  const w = waterNow();
  const thirsty = w.had < w.s.min && w.p.behind > 0;
  reward("generic", got);
  notify("Focus block done", `Take ${mins}.${thirsty ? ` Grab water while you're up: you're ${w.p.behind} ${w.s.label} behind.` : ""} Then back to: ${it ? it.title : "your task"}.`);
  if (!typing()) render();
}

function endBreak() {
  pomo = { ...pomo, phase: "ready", paused: false };
  savePomo();
  if (soundOn()) play("uncommon");
  buzz([120, 80, 120]);
  toast("Break's over. Back to it, or pick the next thing.");
  notify("Break's over", "Back to it, or pick the next thing.");
  if (!typing()) render();
}

function tickPomo() {
  if (!pomo || pomo.paused || pomo.phase === "ready" || !state) return;
  const left = pomo.end - Date.now();
  if (left <= 0) return pomo.phase === "focus" ? endFocus() : endBreak();
  const text = clock(left);
  document.querySelectorAll(".pomo-left").forEach(el => { el.textContent = text; });
  const bar = document.getElementById("pomo-fill");
  if (bar) bar.style.width = `${Math.round((1 - left / (pomo.mins * 60_000)) * 100)}%`;
}

setInterval(() => { tickOrderTimer(); tickPomo(); }, 1000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tickPomo(); });

// ---------- shell ----------

const ALIASES = { safety: "plan", worry: "worries" };

function go(name) {
  name = ALIASES[name] || name;
  if (name === "checkin" && VIEWS.checkin.st && VIEWS.checkin.st.saved) VIEWS.checkin.st = null;
  view = name;
  render(true);
  window.scrollTo(0, 0);
}

function header() {
  const hour = new Date().getHours();
  const part = hour < 4 ? "Late night" : hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : hour < 22 ? "Evening" : "Late night";
  const name = state.profile.name ? `, ${state.profile.name}` : "";
  const lv = G.levels(state);
  return h("header", { class: "top" },
    h("button", { class: "brand", onclick: () => go("den"), "aria-label": `Total level ${lv.total}. Open the den` },
      h("span", { class: "brand-name" }, "Rut Breaker"),
      h("span", { class: "greet" }, h("span", { class: "lvl" }, `Lv ${lv.total}`), ` ${part}${name}.`)),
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
    tab("today", "Today", "today"), tab("worries", "Worries", "worry"), tab("den", "Den", "den"),
    tab("plan", "Plan", "plan"), tab("progress", "Progress", "progress"));
}

function updateSyncDot() {
  const dot = document.getElementById("syncdot");
  if (dot) { dot.className = `sync-dot ${syncInfo.kind}`; dot.title = syncInfo.text; dot.setAttribute("aria-label", syncInfo.text); }
  const line = document.getElementById("syncline");
  if (line) line.textContent = syncInfo.text;
}

function applyTheme() {
  const t = state && state.profile.theme;
  const ok = G.THEMES.find(x => x.id === t && x.need <= G.levels(state).total);
  document.documentElement.dataset.theme = ok ? ok.id : "den";
}

// Re-rendering is held while you type (so focus isn't lost), unless `force`:
// for actions that deliberately rebuild and then re-focus, like adding a step.
function render(force = false) {
  if (!state) return;
  if (typing() && force !== true) { pendingRender = true; return; }
  pendingRender = false;
  applyTheme();
  if (!state.meta.introSeen) view = "intro";
  const fn = VIEWS[view] || VIEWS.today;
  const chrome = view !== "intro";
  $app.replaceChildren(...(chrome ? [header(), h("div", { class: "view" }, pomoBar(), fn()), tabbar()] : [h("div", { class: "view" }, fn())]));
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

const VIEWS = {};

// ---------- Today ----------

function checkinStrip(day) {
  const { key } = today();
  const maybeQuick = () => {
    const d = state.days[key];
    if (d.mood && d.anx && d.wake && !state.log[`q:${key}`]) {
      earn(key, "quick", "Quick check", "rhythm", G.XP.quick, `q:${key}`);
      find(`q:${key}`, 0.25);
      return true;
    }
    return false;
  };

  const pickBtn = (field, n, label) => h("button", {
    class: `pill${day[field] === n ? " on" : ""}`, onclick: () => {
      let done = false;
      commit(() => {
        patchDay({ [field]: n });
        if (field === "mood" && n === 1 && !day.floorDay) patchDay({ floorDay: true });
        done = maybeQuick();
      });
      if (field === "mood" && n === 1 && !day.floorDay) praise("floorDay");
      else if (done) reward("checkin", { sk: "rhythm", xp: G.XP.quick });
    }
  }, label);

  const setWake = (minsAgo, exact) => {
    let near = false, done = false;
    commit(() => {
      const wake = exact || S.clockOf(new Date(Date.now() - minsAgo * 60_000));
      patchDay({ wake });
      if (state.profile.anchor && S.nearAnchor(wake, state.profile.anchor) && !S.floorDone(state.days[key], "anchor")) {
        S.setFloor(state, key, "anchor", true, `Up near ${P.formatClock(state.profile.anchor)}`, now(), { sk: "rhythm", xp: G.XP.floor.anchor });
        near = true;
      }
      done = maybeQuick();
    });
    if (near) reward("anchor", { sk: "rhythm", xp: G.XP.floor.anchor });
    else if (done) reward("checkin", { sk: "rhythm", xp: G.XP.quick });
  };

  const filled = day.mood && day.anx && day.wake;
  if (filled && !checkinStrip.editing) {
    const moodWord = ["", "flattened", "heavy", "meh", "okay", "good"][day.mood];
    const anxWord = ["", "calm", "a little", "some", "a lot", "buzzing"][day.anx];
    return h("button", { class: "summary-line", onclick: () => { checkinStrip.editing = true; render(); } },
      `Today: ${moodWord} · anxiety ${anxWord} · up ${P.formatClock(day.wake)}`, h("span", { class: "muted" }, " · edit"));
  }

  return section(null,
    h("p", { class: "eyebrow" }, `Quick check · 10 seconds · +${G.XP.quick} 🌙`),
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
          onchange: e => { if (e.target.value) setWake(0, e.target.value); } }))),
    filled ? h("button", { class: "link", onclick: () => { checkinStrip.editing = false; render(); } }, "Done") : null);
}

// The order card for a program day: today's (pday = day.pday), or one pulled
// forward with "Get ahead". `last` marks the bottom order card, which shows
// what's next.
function orderCard(key, day, pday = day.pday, { last = true } = {}) {
  const ahead = pday !== day.pday;
  const card = cardOf(pday);
  const res = S.resolution(state, pday);
  const phase = P.phaseFor(pday);
  const maint = pday > P.PROGRAM_DAYS;
  const eyebrow = ahead ? `Getting ahead · day ${pday} of ${P.PROGRAM_DAYS}`
    : maint ? `Maintenance · day ${pday}` : `Day ${pday} of ${P.PROGRAM_DAYS} · ${phase.name}`;
  const round = state.program.round;
  const sk = G.SKILL[G.skillOfCard(card)];

  const resolve = how => {
    const got = commit(() => finishOrder(pday, how, key));
    if (timer && timer.key === key && timer.pday === pday) stopTimer();
    if (how === "skip") praise("skip");
    else reward(how === "done" ? (ahead ? "ahead" : "order") : "floorVersion", got);
  };

  const progress = ahead ? null : h("div", { class: "dots", "aria-hidden": "true" },
    Array.from({ length: P.PROGRAM_DAYS }, (_, i) => {
      const r = S.resolution(state, i + 1);
      return h("span", { class: `d${r ? ` ${r.how}` : ""}${i + 1 === pday ? " now" : ""}` });
    }));

  if (res) {
    const next = P.cardFor(S.nextPday(state), state.profile, null, ratings());
    const word = res.how === "done" ? "Done" : res.how === "floor" ? "Floor version done" : "Skipped";
    const ck = P.cardKey(card);
    const rated = ratings()[ck] && ratings()[ck].v;
    const rate = v => commit(() => { state.ratings[ck] = { u: stamp(), v: rated === v ? 0 : v }; }) || toast(v > 0 ? "Noted: more like this." : "Noted: it won't come back in your rotation.");
    const extraId = `x:${round}:${pday}`;
    const aheadTo = !ahead ? S.aheadPday(state, day) : null;
    return h("section", { class: `card order resolved ${res.how}` },
      h("p", { class: "eyebrow" }, eyebrow),
      maint ? null : progress,
      h("h2", null, card.title),
      h("p", { class: "resolved-line" }, res.how !== "skip" ? icon("check", "ico ok") : null, `${word} · ${fmtTime(res.at)}`),
      res.how === "done" && !state.log[extraId]
        ? h("button", { class: "btn secondary wide", onclick: () => {
            const got = commit(() => earn(key, "extra", `Went further on: ${card.title}`, sk.id, G.XP.extra, extraId));
            reward("order", got);
          } }, `Went further than asked? +${G.XP.extra} ${sk.icon}`)
        : null,
      h("div", { class: "rate" },
        h("span", { class: "muted small" }, "Playtest this order:"),
        h("button", { class: `thumb${rated > 0 ? " on" : ""}`, onclick: () => rate(1), "aria-label": "More like this" }, "👍"),
        h("button", { class: `thumb${rated < 0 ? " on" : ""}`, onclick: () => rate(-1), "aria-label": "Less like this" }, "👎")),
      last && !aheadTo ? h("p", { class: "muted" }, `Tomorrow: ${next.title}`) : null,
      aheadTo ? h("button", { class: "btn primary wide", onclick: () => { commit(() => patchDay({ ahead: aheadTo })); toast("Tomorrow's order, now. Once a day."); } },
        `Get ahead: do day ${aheadTo} now`) : null,
      aheadTo ? h("p", { class: "muted small center" }, `Day ${aheadTo}: ${P.cardFor(aheadTo, state.profile, null, ratings()).title}. Or try a side quest below.`) : null,
      h("button", { class: "link", onclick: () => commit(() => {
        S.unresolve(state, pday);
        const id = `o:${round}:${pday}`;
        if (state.log[id]) state.log[id] = { ...state.log[id], del: true, u: stamp() };
      }) }, "Undo"));
  }

  const tool = card.action ? TOOL_LABELS[card.action] : null;
  const swapOpen = orderCard.swapOpen === key;
  const mins = minutesIn(card.time);
  const running = timer && timer.key === key && timer.pday === pday;
  const kicker = card.carry
    ? `Big one · +${G.XP.bigOne} ${sk.icon} ${sk.name} · guaranteed rare find`
    : `${ahead ? "Tomorrow's order, today" : "Today's order"} · +${G.XP.order} ${sk.icon} ${sk.name} · a find`;
  return h("section", { class: `card order${day.floorDay ? " floorday" : ""}${card.carry ? " big" : ""}` },
    h("p", { class: "eyebrow" }, eyebrow),
    maint ? null : progress,
    h("p", { class: "kicker" }, kicker),
    h("h2", { class: "order-title" }, card.title),
    day.floorDay
      ? h("div", { class: "floor-callout" }, h("strong", null, "Floor day. Just this: "), card.floor)
      : null,
    h("p", { class: `order-text${day.floorDay ? " dim" : ""}` }, card.order),
    h("div", { class: "chips" },
      h("span", { class: "chip" }, card.time),
      h("span", { class: "chip ghost" }, `Done when: ${card.done}`)),
    running
      ? h("div", { class: "timer" }, h("span", { class: "timer-left", id: "timer-left" }, "…"),
          h("button", { class: "link", onclick: () => { stopTimer(); render(); } }, "Stop the clock"))
      : mins ? h("button", { class: "btn secondary wide", onclick: () => startTimer(key, pday, mins) }, `Start the clock: ${mins} min`) : null,
    tool ? h("button", { class: "btn secondary wide", onclick: () => go(card.action) }, tool) : null,
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: () => resolve("done") }, icon("check"), "Done"),
      h("button", { class: "btn", onclick: () => resolve("floor") }, `Floor version (+${G.XP.floorVersion})`)),
    h("details", { class: "why" }, h("summary", null, "Why this works"), h("p", null, card.why),
      h("p", { class: "muted" }, `Floor version: ${card.floor}`)),
    h("div", { class: "row-links" },
      !card.carry && !ahead ? h("button", { class: "link", onclick: () => { orderCard.swapOpen = swapOpen ? null : key; render(); } }, "Swap for something else") : null,
      ahead
        ? h("button", { class: "link", onclick: () => commit(() => patchDay({ ahead: null })) }, "Put it back for tomorrow")
        : h("button", { class: "link", onclick: () => resolve("skip") }, "Not today")),
    swapOpen && !ahead ? h("div", { class: "swaps" },
      P.swapsFor(card, [card.bankId], state.profile, ratings()).slice(0, 5).map(b => {
        const c = P.cardFor(pday, state.profile, b.id, ratings());
        const bs = G.SKILL[G.skillOfCard(c)];
        return h("button", { class: "swap", onclick: () => { orderCard.swapOpen = null; commit(() => patchDay({ swap: b.id })); } },
          h("strong", null, `${bs.icon} ${c.title}`), h("span", null, `${c.time} · ${c.order}`));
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
      // Water is the tracker's: done at the minimum, and a tap logs a drink.
      if (it.id === "water") {
        const w = waterNow(key);
        const ok = w.had >= w.s.min;
        return h("li", null, h("button", { class: `floor-item${ok ? " done" : ""}`, onclick: () => addWater(w.s.sizes[0]) },
          h("span", { class: "box" }, ok ? icon("check") : null),
          h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, `Water: ${w.had} of ${w.s.min} ${w.s.label}`),
            h("span", { class: "fl-tip" }, ok ? "Minimum done." : `Tap to log ${w.s.sizes[0]} ${w.s.label}. The tracker's below.`)),
          h("span", { class: "fl-xp" }, `+${W.XP_MIN} 🧺`)));
      }
      const done = S.floorDone(day, it.id) || (it.id === "anchor" && S.nearAnchor(day.wake, state.profile.anchor));
      const sk = G.FLOOR_SKILL[it.id], xp = G.XP.floor[it.id];
      return h("li", null, h("button", {
        class: `floor-item${done ? " done" : ""}`, "aria-pressed": done ? "true" : "false",
        onclick: () => {
          commit(() => {
            S.setFloor(state, key, it.id, !done, it.label, now(), { sk, xp });
            if (!done) find(`f:${key}:${it.id}`, 0.08);
          });
          if (!done) reward(it.id, { sk, xp });
        }
      },
        h("span", { class: "box" }, done ? icon("check") : null),
        h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, it.label), h("span", { class: "fl-tip" }, it.tip)),
        h("span", { class: "fl-xp" }, `+${xp} ${G.SKILL[sk].icon}`)));
    })),
    h("label", { class: "switch" },
      h("input", { type: "checkbox", checked: !!day.floorDay, onchange: e => { commit(() => patchDay({ floorDay: e.target.checked })); if (e.target.checked) praise("floorDay"); } }),
      h("span", null, "Floor day: rough day, only the core three count")));
}

function sparkCard(key, day) {
  const sparks = state.profile.sparks || [];
  if (!sparks.length) return null;
  const res = S.resolution(state, day.pday);
  return section(res ? "You earned a spark" : "After the order: a spark",
    h("p", { class: "muted" }, res ? "Go do one. No guilt: fun is part of the program." : "Fun is part of the program, not a reward for being perfect."),
    h("div", { class: "pills" }, sparks.map(sp => {
      const id = `s:${key}:${sp}`;
      const did = state.log[id] && !state.log[id].del;
      return h("button", {
        class: `pill${did ? " on" : ""}`, onclick: () => {
          if (did) { toast("Already logged today. Enjoy it anyway."); return; }
          const got = commit(() => earn(key, "spark", `Spark: ${sp}`, "joy", G.XP.spark, id));
          reward("generic", got);
        }
      }, sp);
    })));
}

// Optional extras once today's order is resolved. Each can be done once a
// day; finds from them are capped per day so the collection lasts.
function sideCard(key, day) {
  if (!S.resolution(state, day.pday)) return null;
  const prefix = `sq:${key}:`;
  const done = Object.entries(state.log).filter(([id, l]) => id.startsWith(prefix) && !l.del);
  const doneIds = done.map(([id]) => id.slice(prefix.length));
  const seed = [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) + (sideCard.reroll || 0) * 977;
  const quests = P.sideQuests(state.profile, ratings(), [...doneIds, day.swap].filter(Boolean), seed);
  const findsToday = Object.entries(state.loot).filter(([id, l]) => id.startsWith(`d:${prefix}`) && l.item).length;
  const finds = findsToday < G.SIDE_FINDS_PER_DAY;
  return section("Side quests",
    h("p", { class: "muted small" }, `Optional, as many as you like. +${G.XP.side} XP each${finds ? `, and a shot at a find (${G.SIDE_FINDS_PER_DAY - findsToday} left today)` : ". Today's side-quest finds are used up; XP still counts"}.`),
    h("ul", { class: "quests" }, quests.map(b => {
      const c = P.cardFor(day.pday, state.profile, b.id, ratings());
      const s = G.SKILL[G.skillOfCard(c)];
      return h("li", { class: "quest" },
        h("div", { class: "quest-head" }, h("strong", null, `${s.icon} ${c.title}`), h("span", { class: "chip" }, c.time)),
        h("p", null, c.order),
        h("button", { class: "btn wide", onclick: () => {
          const got = commit(() => {
            const g = earn(key, "side", `Side quest: ${c.title}`, G.skillOfCard(c), G.XP.side, `${prefix}${b.id}`);
            if (finds) find(`${prefix}${b.id}`, 0.35);
            return g;
          });
          reward("side", got);
        } }, `Done · +${G.XP.side} ${s.icon}`));
    })),
    done.length ? h("p", { class: "muted small" }, `Cleared today: ${done.map(([, l]) => l.text.replace(/^Side quest: /, "")).join(", ")}`) : null,
    h("button", { class: "link", onclick: () => { sideCard.reroll = (sideCard.reroll || 0) + 1; render(); } }, "Show me different ones"));
}

// ---------- water ----------

// Where today stands. Nudges only count pace once the wake-up time is known
// (from the quick check or the anchor), so a late riser isn't "behind" at noon.
function waterNow(key = S.dayKey()) {
  const s = W.settings(state.profile);
  const day = state.days[key] || {};
  const had = W.total(state, key);
  const wake = day.wake || state.profile.anchor || "09:00";
  const p = W.pace({ total: had, min: s.min, wake });
  const last = W.drinks(state, key).pop() || null;
  const known = !!(day.wake || state.profile.anchor);
  const nudge = known && p.elapsed < 15 * 60 && W.needsNudge({ had, s, p, lastAt: last && last.at });
  return { s, had, p, last, nudge, key };
}

function addWater(amt) {
  const key = S.dayKey();
  const s = W.settings(state.profile);
  const got = commit(() => {
    state.water[S.newId("h:")] = { u: stamp(), key, at: now().toISOString(), amt };
    const had = W.total(state, key);
    let hit = null;
    if (had >= s.min && !state.log[`w:min:${key}`]) hit = earn(key, "water", `Hit the water minimum (${s.min} ${s.label})`, "upkeep", W.XP_MIN, `w:min:${key}`);
    if (had >= s.goal && !state.log[`w:goal:${key}`]) {
      hit = earn(key, "water", `Hit the water goal (${s.goal} ${s.label})`, "upkeep", W.XP_GOAL, `w:goal:${key}`);
      find(`w:${key}`, 0.5);
    }
    return hit;
  });
  const had = W.total(state, key);
  if (got) reward("water", got);
  else {
    if (soundOn()) play("tick");
    buzz(12);
    toast(`💧 +${amt} ${s.label}. ${had} of ${s.min} today.`);
  }
}

function undoWater() {
  const { last } = waterNow();
  if (!last) return;
  commit(() => { state.water[last.id] = { ...state.water[last.id], del: true, u: stamp() }; });
  toast("Took that one back.");
}

function waterStatus({ s, had, p }) {
  if (had >= s.goal) return { text: "Goal hit. Elite hydration.", cls: "ok" };
  if (had >= s.min) return { text: `Minimum done. ${s.goal - had} ${s.label} more for the goal.`, cls: "ok" };
  if (p.behind >= Math.min(...s.sizes)) return { text: `Behind pace by ${p.behind} ${s.label}. ${W.catchUp(s, p.behind)} ${s.label} now catches you up.`, cls: "warn" };
  return { text: had ? "On pace." : "Nothing yet. Start with one glass.", cls: "muted" };
}

function waterCard(key) {
  const w = waterNow(key);
  const { s, had } = w;
  const st = waterStatus(w);
  const fill = h("span", { class: "fill" });
  fill.style.width = `${Math.min(100, (had / s.goal) * 100)}%`;
  const mark = h("span", { class: "min-mark", title: `Minimum: ${s.min} ${s.label}` });
  mark.style.left = `${(s.min / s.goal) * 100}%`;
  return h("section", { class: `card water${st.cls === "warn" ? " behind" : ""}` },
    h("div", { class: "water-head" },
      h("h2", null, "💧 Water"),
      h("span", { class: "water-num" }, String(had), h("span", { class: "muted" }, ` / ${s.min} ${s.label}`))),
    h("div", { class: "wbar" }, fill, mark),
    h("p", { class: `small ${st.cls}` }, st.text, h("span", { class: "muted" }, `  Goal: ${s.goal}.`)),
    h("div", { class: "pills" },
      s.sizes.map(x => h("button", { class: "pill water-add", onclick: () => addWater(x) }, `+${x} ${s.label}`)),
      w.last ? h("button", { class: "link", onclick: undoWater }, "Undo") : null));
}

function waterBanner() {
  const w = waterNow();
  if (!w.nudge) return null;
  const amt = W.catchUp(w.s, w.p.behind);
  return h("section", { class: "card banner water-nudge" },
    h("p", null, h("strong", null, "💧 Water check. "), `You're ${w.p.behind} ${w.s.label} behind pace. ${amt} ${w.s.label} now gets you back on track.`),
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: () => addWater(amt) }, `+${amt} ${w.s.label}, done`),
      w.s.sizes[0] !== amt ? h("button", { class: "btn", onclick: () => addWater(w.s.sizes[0]) }, `+${w.s.sizes[0]}`) : null));
}

// Background nudge while the app is open but not in front, at most every 90
// minutes. With the app fully closed, only calendar reminders can reach you.
function tickWater() {
  if (!state || !sync) return;
  const w = waterNow();
  if (!w.nudge) return;
  const lastNudge = Number(localStorage.getItem("rut.waterNudge") || 0);
  if (Date.now() - lastNudge < 90 * 60_000) return;
  const amt = W.catchUp(w.s, w.p.behind);
  if (document.hidden) notify("💧 Water check", `You're ${w.p.behind} ${w.s.label} behind pace. ${amt} ${w.s.label} now catches you up.`);
  else toast(`💧 Water check: ${w.p.behind} ${w.s.label} behind pace. ${amt} ${w.s.label} catches you up.`);
  try { localStorage.setItem("rut.waterNudge", String(Date.now())); } catch { /* fine */ }
}
setInterval(tickWater, 60_000);

// A slim bar while a pomodoro runs, on every main screen. Tap to open it.
function pomoBar() {
  if (!pomo || view === "focus") return null;
  const it = state.agenda[pomo.itemId];
  const label = pomo.phase === "focus" ? "Focus" : pomo.phase === "break" ? "Break" : "Break's over";
  const left = pomo.paused ? clock(pomo.left) : pomo.phase === "ready" ? "" : clock(Math.max(0, pomo.end - Date.now()));
  return h("button", { class: `pomo-bar ${pomo.phase}`, onclick: () => go("focus") },
    h("span", { class: "pomo-dot" }),
    h("strong", null, `${label}${pomo.paused ? " (paused)" : ""}`),
    h("span", { class: "pomo-title" }, it ? it.title : ""),
    left ? h("span", { class: "pomo-left mono" }, left) : h("span", null, "Tap"));
}

function addAgendaItems(key, list) {
  const existing = A.itemsFor(state, key);
  let ord = existing.length ? Math.max(...existing.map(i => i.ord || 0)) + 1 : 0;
  for (const it of list) {
    state.agenda[S.newId("a:")] = { u: stamp(), key, title: it.title, mins: it.mins, spent: 0, done: false, ord: ord++ };
  }
}

function setAgendaDone(key, id, done) {
  const it = state.agenda[id];
  state.agenda[id] = { ...it, done, doneAt: done ? now().toISOString() : null, u: stamp() };
  const logId = `ag:${key}:${id}`;
  if (!done) {
    if (state.log[logId]) state.log[logId] = { ...state.log[logId], del: true, u: stamp() };
    return null;
  }
  const got = earn(key, "agenda", `Agenda: ${it.title}`, agendaSkill(key), A.XP_ITEM, logId);
  const findsToday = Object.entries(state.loot).filter(([lid, l]) => lid.startsWith(`d:ag:${key}:`) && l.item).length;
  if (findsToday < A.FINDS_PER_DAY) find(`ag:${key}:${id}`, 0.2);
  return got;
}

function agendaCard(key, day) {
  const items = A.itemsFor(state, key);
  if (!items.length) {
    return section("Today's agenda",
      h("p", { class: "muted" }, day.dayType === "off"
        ? "Day off? Plan what you want out of it, rest included."
        : "Brain-dump what's on your plate, sort it with Claude, then work through it with a focus timer."),
      h("button", { class: "btn primary wide", onclick: () => go("agenda") }, "Figure out today's agenda"));
  }
  const left = items.filter(i => !i.done);
  const minsLeft = left.reduce((a, i) => a + Math.max(0, i.mins - (i.spent || 0)), 0);
  return section(`Today's agenda · ${items.length - left.length}/${items.length}`,
    left.length
      ? h("ul", { class: "agenda mini" }, left.slice(0, 3).map(i => h("li", null,
          h("button", { class: "ag-title linkish", onclick: () => openItem(i.id) }, i.title),
          h("span", { class: "chip" }, A.fmtMins(i.mins)),
          h("button", { class: "play", "aria-label": `Start a focus block on ${i.title}`, onclick: () => startBlock(i.id) }, "▶"))))
      : h("p", null, "All done. That's the whole list. Good boy."),
    left.length ? h("p", { class: "muted small" }, `About ${A.fmtMins(minsLeft)} left${left.length > 3 ? ` · ${left.length - 3} more` : ""}.`) : null,
    h("div", { class: "actions" },
      left.length && !pomo ? h("button", { class: "btn primary", onclick: () => startBlock(left[0].id) }, `▶ Start: ${left[0].title.slice(0, 24)}${left[0].title.length > 24 ? "…" : ""}`) : null,
      h("button", { class: "btn", onclick: () => go("agenda") }, "Open agenda")));
}

function denStrip() {
  const lv = G.levels(state);
  const next = G.nextUnlock(lv.total);
  const col = G.collection(state);
  const prevNeed = [...G.THEMES].reverse().find(t => t.need <= lv.total)?.need || 0;
  const pct = next ? (lv.total - prevNeed) / (next.need - prevNeed) : 1;
  const bar = h("span", { class: "bar" }, h("span", { class: "fill" }));
  bar.firstChild.style.width = `${Math.round(pct * 100)}%`;
  return h("button", { class: "card strip", onclick: () => go("den") },
    h("span", { class: "strip-top" },
      h("strong", null, `Total level ${lv.total}`),
      h("span", { class: "muted small" }, `Finds ${col.found}/${col.total}`)),
    bar,
    h("span", { class: "muted small" }, next ? `${next.need - lv.total} more level${next.need - lv.total === 1 ? "" : "s"} to unlock the ${next.name} theme` : "Every theme unlocked."));
}

function doneToday(key) {
  const items = S.logFor(state, key);
  const xp = items.reduce((a, l) => a + (l.xp || 0), 0);
  const t = S.totals(state);
  return section("Done today",
    items.length
      ? h("ul", { class: "ledger" }, items.map(l => h("li", null, h("span", { class: "time" }, fmtTime(l.at)), h("span", { class: "grow" }, l.text),
          l.xp ? h("span", { class: "muted small" }, `+${l.xp}`) : null)))
      : h("p", { class: "muted" }, "Nothing yet. One tap on the floor and this starts filling up."),
    h("p", { class: "muted small" }, `${xp} XP today · ${t.done} things done across ${t.days} day${t.days === 1 ? "" : "s"} you showed up.`),
    h("button", { class: `btn wide${new Date().getHours() >= 19 || new Date().getHours() < 4 ? " primary" : ""}`, onclick: () => go("close") }, `Close the day (+${G.XP.close} 🌙)`));
}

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
        h("button", { class: "btn primary", onclick: () => {
          const got = commit(() => { patchDay({ intentionSeen: true }); return earn(key, "first", `First move: ${prev.intention}`, "rhythm", G.XP.first, `fm:${key}`); });
          reward("generic", got);
        } }, `Did it (+${G.XP.first} 🌙)`),
        h("button", { class: "btn", onclick: () => commit(() => patchDay({ intentionSeen: true })) }, "Later"))));
  }

  const phase = P.phaseFor(day.pday);
  if ((day.pday === phase.days?.[0] || day.pday === P.PROGRAM_DAYS + 1) && !day.phaseSeen) {
    out.push(h("section", { class: "card banner soft" },
      h("p", { class: "eyebrow" }, phase.n <= 4 ? `Week ${phase.n}: ${phase.name}` : phase.name),
      h("p", null, phase.intro),
      h("button", { class: "link", onclick: () => commit(() => patchDay({ phaseSeen: true })) }, "Let's go")));
  }

  out.push(waterBanner());
  out.push(checkinStrip(day));

  if (day.pday > P.PROGRAM_DAYS && S.checkinDue(state, key)) {
    out.push(h("section", { class: "card banner" },
      h("p", null, `Weekly check-in is due. +${G.XP.check} 🔥 and an uncommon-or-better find.`),
      h("button", { class: "btn primary", onclick: () => go("checkin") }, "Start the check-in")));
  }

  const open = S.stillOpen(state, day.pday);
  if (open.length) {
    out.push(section("Still open",
      h("p", { class: "muted small" }, `Big ones: +${G.XP.bigOne} XP and a guaranteed rare find each. They wait here until they're done.`),
      h("ul", { class: "open-list" }, open.map(d => {
        const c = P.cardFor(d.day, state.profile);
        return h("li", null, h("button", { class: "open-item", onclick: () => go(d.action) },
          h("strong", null, c.title), h("span", null, `Smallest step: ${c.floor}`)));
      }))));
  }

  out.push(orderCard(key, day, day.pday, { last: !day.ahead }));
  if (day.ahead && day.ahead !== day.pday) out.push(orderCard(key, day, day.ahead, { last: true }));
  out.push(agendaCard(key, day));
  out.push(denStrip());

  if (day.pday === P.PROGRAM_DAYS && S.resolution(state, P.PROGRAM_DAYS) && !state.program.chose) {
    out.push(section("What's next?",
      h("p", null, "You finished the 28 days. Pick one:"),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => commit(() => { state.program = { ...state.program, chose: "rotation", u: stamp() }; }) }, "My keeper rotation"),
        h("button", { class: "btn", onclick: () => { if (confirm("Start the 28 days over from day 1? Your history, levels, finds and check-ins stay.")) commit(() => S.restartProgram(state)); } }, "Run the 28 days again"))));
  }

  out.push(waterCard(key));
  out.push(floorCard(key, day));
  out.push(sideCard(key, day));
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
      h("button", { class: "btn wide", onclick: () => {
        const { key } = today();
        const got = commit(() => earn(key, "reset", "Rode out a rough moment", "nerve", G.XP.reset));
        reward("reset", got);
      } }, `I rode it out (+${G.XP.reset} 🔥)`)),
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
    const c = cardOf(day.pday);
    const a = day.ahead ? cardOf(day.ahead) : null;
    return (c.action === "safety" && !S.resolution(state, day.pday))
      || (a && a.action === "safety" && !S.resolution(state, day.ahead))
      || S.stillOpen(state, day.pday).some(d => d.action === "safety");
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
      h("textarea", { rows: 3, value: s[sec.id] || "", "aria-label": sec.title,
        oninput: e => commit(() => { state.safety = { ...state.safety, [sec.id]: e.target.value, u: stamp() }; }, { rerender: false }) }))),
    h("section", { class: "card" },
      h("p", { class: "muted small" }, "Take a screenshot of this page so you have it even without signal. Edits save as you type."),
      onToday ? h("button", { class: "btn primary wide", onclick: () => { const got = commit(() => completeAction("safety")); reward("order", got); go("today"); } }, `It's mine now (+${G.XP.bigOne} 🔥)`) : null)
  ];
};

// ---------- Prescriber, therapist ----------

async function copy(text, done = "Copied.") {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { toast("Couldn't copy. Long-press the text to copy it."); }
}

VIEWS.prescriber = () => {
  const text = state.notes.prescriber || P.TEMPLATES.prescriber;
  const ta = h("textarea", { rows: 12, value: text, "aria-label": "Prescriber message",
    oninput: e => commit(() => setNotes({ prescriber: e.target.value }), { rerender: false }) });
  return [
    back(),
    section("Message to your prescriber",
      h("p", null, "Edit anything that isn't true. Then send it however you normally reach them: patient portal, text, or read it out on a call."),
      ta,
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => copy(ta.value, "Message copied. Paste it in.") }, "Copy message"),
        h("button", { class: "btn primary", onclick: () => { const got = commit(() => completeAction("prescriber")); reward("order", got); go("today"); } }, `I sent it (+${G.XP.bigOne} 🔥)`)),
      h("p", { class: "muted small" }, "No portal? Call the office and say: 'I need to send a message to my prescriber, it's about my medication and mood.' Then read this out."))
  ];
};

VIEWS.therapist = () => {
  const tmpl = P.TEMPLATES.therapist.replace("[your name]", state.profile.name || "[your name]");
  const { day } = today();
  const done = pd => { const got = commit(() => completeAction("therapist", pd)); reward("order", got); go("today"); };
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
      h("button", { class: "btn primary wide", onclick: () => done(16) }, "Saved my shortlist")),
    section("Message to send them",
      h("p", { class: "tmpl" }, tmpl),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => copy(tmpl, "Template copied.") }, "Copy template"),
        day.pday >= 20 || (day.ahead || 0) >= 20 || S.resolution(state, 16)
          ? h("button", { class: "btn primary", onclick: () => done(20) }, "I sent them")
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
    const got = commit(() => {
      state.worries[S.newId("w:")] = { u: stamp(), at: now().toISOString(), key, text, status: "parked" };
      return earn(key, "worry", "Parked a worry", "nerve", G.XP.park);
    });
    reward("worryParked", got);
  };

  const handle = (id, patch, text) => {
    const got = commit(() => {
      state.worries[id] = { ...state.worries[id], ...patch, u: stamp() };
      return earn(key, "worry", text, "nerve", G.XP.worryDone);
    });
    reward("worryDone", got);
  };

  return [
    section("Park a worry",
      h("p", { class: "muted" }, `Get it out of your head. It waits here until your worry window at ${P.formatClock(wt)}.`),
      input,
      h("button", { class: "btn primary wide", onclick: park }, `Park it (+${G.XP.park} 🔥)`)),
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
              handle(id, { status: "next", next: v }, "Gave a worry a next step");
            } }, "Next step"),
            h("button", { class: "btn", onclick: () => handle(id, { status: "released" }, "Let a worry go") }, "Can't control it: let it go")))
          : null))),
      !processing && parked.length ? h("button", { class: "btn wide", onclick: () => { VIEWS.worries.processing = true; render(); } }, "Open the window now") : null),
    steps.length ? section("Next steps from worries",
      h("ul", { class: "floor" }, steps.map(([id, w]) => h("li", null, h("button", { class: "floor-item", onclick: () => {
        const got = commit(() => {
          state.worries[id] = { ...w, doneAt: now().toISOString(), u: stamp() };
          return earn(key, "worry", `Did: ${w.next}`, "nerve", G.XP.step);
        });
        reward("order", got);
      } }, h("span", { class: "box" }), h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, w.next), h("span", { class: "fl-tip" }, `For: ${w.text}`)),
        h("span", { class: "fl-xp" }, `+${G.XP.step} 🔥`)))))) : null,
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
      h("div", { class: "qbar" }, h("span", { class: "fill", style: `width:${Math.round((st.i / qs.length) * 100)}%` })),
      h("h2", { class: "q-text" }, text),
      h("div", { class: "answers" }, P.ANSWERS.map((a, v) => h("button", {
        class: `answer${st[which][idx] === v ? " on" : ""}`, onclick: () => { st[which][idx] = v; st.i++; render(); }
      }, a))),
      st.i > 0 ? h("button", { class: "link", onclick: () => { st.i--; render(); } }, "← Previous question") : null)
  ];
};

function checkinResults(st) {
  const current = { phq: st.phq, gad: st.gad };
  if (!st.saved) {
    st.prev = S.checksSorted(state).pop() || null;
    const { key } = today();
    const id = S.newId("c:");
    commit(() => {
      state.checks[id] = { u: stamp(), at: now().toISOString(), key, phq: st.phq, gad: st.gad };
      earn(key, "checkin", "Weekly check-in", "nerve", G.XP.check);
      find(`c:${id}`, 1, "uncommon");
      completeAction("checkin");
    }, { rerender: false });
    st.saved = true;
    setTimeout(() => reward("checkin", { sk: "nerve", xp: G.XP.check }), 200);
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
      h("p", { class: "muted small" }, "These are screening scores, not a diagnosis. They're most useful as a trend, and to show your prescriber."))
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
        const got = commit(() => { setProfile({ anchor: input.value }); return completeAction("anchor"); });
        if (got) reward("order", got);
        else toast(`Anchor set: ${P.formatClock(input.value)}.`);
        go("today");
      } }, "Set my anchor"),
      h("p", { class: "muted small" }, "Then set a phone alarm for it. Waking near it ticks a floor item by itself (+15 🌙)."))
  ];
};

VIEWS.runway = () => {
  const n = state.notes;
  const months = () => {
    const must = parseFloat(String(n.runwayMust).replace(/[^0-9.]/g, ""));
    const saved = parseFloat(String(n.runwaySaved).replace(/[^0-9.]/g, ""));
    return must > 0 && saved >= 0 ? (saved / must).toFixed(1) : null;
  };
  const line = () => (months() ? `Runway: about ${months()} months.` : "Runway: fill in both numbers.");
  const out = h("p", { class: "big", id: "runway" }, line());
  const upd = patch => { commit(() => setNotes(patch), { rerender: false }); Object.assign(n, patch); document.getElementById("runway").textContent = line(); };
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
      h("button", { class: "btn primary wide", onclick: () => { const got = commit(() => completeAction("runway")); reward("order", got); go("today"); } }, "Done"))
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
        const got = commit(() => {
          state.journal[S.newId("j:")] = { u: stamp(), at: now().toISOString(), a: a.value.trim(), b: b.value.trim() };
          const order = completeAction("compassion");
          const j = earn(key, "compassion", "Rewrote the failure voice", "nerve", G.XP.compassion);
          return order || j;
        });
        reward("order", got); go("today");
      } }, `Save (+${G.XP.compassion} 🔥)`)),
    past.length ? section("Earlier rewrites", h("ul", { class: "plain" }, past.map(j => h("li", null, h("span", { class: "muted" }, j.a), h("br"), h("strong", null, j.b))))) : null
  ];
};

VIEWS.keepers = () => {
  const chosen = new Set(state.profile.keepers || []);
  const candidates = P.DAYS.filter(d => !d.carry && d.action !== "checkin" && d.action !== "keepers");
  return [
    back(),
    section("Name what helped",
      h("p", null, "Mark up to 5. After day 28, your daily order rotates through these. Your 👍 ratings are flagged."),
      h("ul", { class: "floor" }, candidates.map(d => {
        const on = chosen.has(d.day);
        const c = P.cardFor(d.day, state.profile);
        const r = S.resolution(state, d.day);
        const liked = ratings()[`d${d.day}`] && ratings()[`d${d.day}`].v > 0;
        return h("li", null, h("button", { class: `floor-item${on ? " done" : ""}`, onclick: () => {
          if (!on && chosen.size >= 5) { toast("Five max. Unmark one first."); return; }
          commit(() => setProfile({ keepers: on ? [...chosen].filter(x => x !== d.day) : [...chosen, d.day] }));
        } }, h("span", { class: "box" }, on ? icon("check") : null),
          h("span", { class: "fl-text" }, h("span", { class: "fl-label" }, `${liked ? "👍 " : ""}${c.title}`), h("span", { class: "fl-tip" }, r ? (r.how === "skip" ? "skipped" : "you did this") : "not reached yet"))));
      })),
      h("button", { class: "btn primary wide", onclick: () => { if (!chosen.size) { toast("Mark at least one."); return; } const got = commit(() => completeAction("keepers")); reward("order", got); go("today"); } }, "These are my keepers"))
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
  const xp = items.reduce((a, l) => a + (l.xp || 0), 0);
  return [
    back(),
    section("Close the day",
      items.length
        ? [h("p", null, `You did ${items.length} thing${items.length === 1 ? "" : "s"} today, for ${xp} XP:`),
           h("ul", { class: "ledger" }, items.map(l => h("li", null, h("span", { class: "time" }, fmtTime(l.at)), l.text)))]
        : h("p", null, "Quiet day. You still opened this, and that's not nothing."),
      h("h2", null, "Tomorrow's first move"),
      h("p", { class: "muted small" }, "Decide it now, so morning-you doesn't have to. Doing it tomorrow is worth +15 🌙."),
      input,
      h("div", { class: "pills" }, ideas.map(i => h("button", { class: "pill", onclick: () => { input.value = i; } }, i))),
      h("button", { class: "btn primary wide", onclick: () => {
        const got = commit(() => {
          patchDay({ intention: input.value.trim(), closedAt: now().toISOString() });
          if (state.log[`c:${key}`]) return null;
          const g = earn(key, "close", "Closed the day", "rhythm", G.XP.close, `c:${key}`);
          find(`c:${key}`, 0.35);
          return g;
        });
        reward("closeDay", got); go("today");
      } }, "Close the day"))
  ];
};

// ---------- Agenda and focus ----------

const ESTIMATES = [10, 15, 25, 30, 45, 60, 90, 120];

VIEWS.agenda = () => {
  const { key, day } = today();
  const items = A.itemsFor(state, key);
  const dayType = day.dayType || "work";
  const open = items.filter(i => !i.done);
  const planned = open.reduce((a, i) => a + Math.max(0, i.mins - (i.spent || 0)), 0);
  const have = parseFloat(day.hours) || 0;
  const carry = A.carryable(state, key);

  const patchItem = (id, patch) => commit(() => { state.agenda[id] = { ...state.agenda[id], ...patch, u: stamp() }; });
  const estSelect = (value, onchange) => h("select", { class: "est", onchange, "aria-label": "Estimate" },
    [...new Set([...ESTIMATES, value])].sort((a, b) => a - b).map(m => h("option", { value: m, selected: m === value ? "" : null }, A.fmtMins(m))));

  const dump = h("textarea", { rows: 5, value: day.dump || "", placeholder: "Everything on your mind for today, one per line. Messy is fine.",
    "aria-label": "Brain dump", oninput: e => commit(() => patchDay({ dump: e.target.value }), { rerender: false }) });
  const pasted = h("textarea", { rows: 4, placeholder: "25m First task\n45m Second task", "aria-label": "Plan from Claude" });
  const newTitle = h("input", { type: "text", placeholder: "Add a task", "aria-label": "New task" });
  const newMins = estSelect(25, () => {});

  const order = (() => { const c = cardOf(day.pday); return S.resolution(state, day.pday) ? null : c; })();
  const claude = h("a", { class: "btn primary", href: "https://claude.ai/new", target: "_blank", rel: "noopener", onclick: e => {
    if (!dump.value.trim()) { e.preventDefault(); toast("Dump something first, even three words."); return; }
    const p = A.claudePrompt({ dump: dump.value, dayType, hours: day.hours, mood: day.mood, anx: day.anx, order });
    e.currentTarget.href = A.claudeUrl(p);
    copy(p, "Copied for Claude too. If it didn't fill in, paste it.");
  } }, "Plan it with Claude");

  const addFrom = (list, msg) => {
    if (!list.length) { toast("Couldn't find any tasks in that."); return; }
    commit(() => addAgendaItems(key, list));
    toast(msg(list.length));
  };

  return [
    back(),
    section("Today's agenda",
      h("div", { class: "pills" },
        h("button", { class: `pill${dayType === "work" ? " on" : ""}`, onclick: () => commit(() => patchDay({ dayType: "work" })) }, "Work day"),
        h("button", { class: `pill${dayType === "off" ? " on" : ""}`, onclick: () => commit(() => patchDay({ dayType: "off" })) }, "Day off")),
      h("label", { class: "field inline" }, "Hours I really have today",
        h("input", { type: "text", inputmode: "decimal", value: day.hours || "", placeholder: "e.g. 4", class: "short",
          oninput: e => commit(() => patchDay({ hours: e.target.value }), { rerender: false }), onchange: () => render() })),
      items.length ? h("p", { class: `muted small${have && planned > have * 60 ? " warn" : ""}` },
        `${A.fmtMins(planned)} left on the list${have ? ` · you have about ${have}h` : ""}.`,
        have && planned > have * 60 ? " That's more than you have: cut or move something, and future-you will thank you." : "") : null,
      items.length ? h("ul", { class: "agenda" }, items.map((i, idx) => h("li", { class: `ag-item${i.done ? " done" : ""}` },
        h("button", { class: "box-btn", "aria-pressed": i.done ? "true" : "false", "aria-label": i.done ? "Mark not done" : "Mark done", onclick: () => {
          const got = commit(() => setAgendaDone(key, i.id, !i.done));
          if (!i.done) reward("order", got);
        } }, h("span", { class: "box" }, i.done ? icon("check") : null)),
        h("span", { class: "ag-main" },
          h("button", { class: "ag-title linkish", onclick: () => openItem(i.id) }, i.title),
          h("span", { class: "fl-tip" },
            i.spent ? `${A.fmtMins(i.spent)} focused · ` : "",
            Array.isArray(i.steps) && i.steps.length ? `${i.steps.filter(s => s.done).length}/${i.steps.length} steps · ` : "",
            i.notes ? "📝 · " : "",
            estSelect(i.mins, e => patchItem(i.id, { mins: Number(e.target.value) })))),
        !i.done ? h("button", { class: "play", "aria-label": `Start a focus block on ${i.title}`, onclick: () => startBlock(i.id) }, "▶") : null,
        idx > 0 ? h("button", { class: "mini-btn", "aria-label": "Move up", onclick: () => commit(() => {
          const prev = items[idx - 1];
          state.agenda[i.id] = { ...state.agenda[i.id], ord: prev.ord ?? idx - 1, u: stamp() };
          state.agenda[prev.id] = { ...state.agenda[prev.id], ord: i.ord ?? idx, u: stamp() };
        }) }, "↑") : null,
        h("button", { class: "mini-btn", "aria-label": "Remove", onclick: () => patchItem(i.id, { del: true }) }, "✕"))))
        : h("p", { class: "muted" }, "Nothing on the list yet. Dump it all below, then sort it with Claude or turn it into a list yourself."),
      h("div", { class: "add-row" }, newTitle, newMins,
        h("button", { class: "btn", onclick: () => {
          const t = newTitle.value.trim();
          if (!t) return;
          commit(() => addAgendaItems(key, [{ title: t, mins: Number(newMins.value) || 25 }]));
        } }, "Add")),
      carry.items.length ? h("button", { class: "btn wide", onclick: () => commit(() => {
        addAgendaItems(key, carry.items.map(c => ({ title: c.title, mins: Math.max(5, c.mins - (c.spent || 0)) })));
        for (const c of carry.items) state.agenda[c.id] = { ...state.agenda[c.id], carried: true, u: stamp() };
      }) }, `Bring over ${carry.items.length} unfinished from ${fmtDay(carry.from)}`) : null),
    section("1. Brain dump",
      h("p", { class: "muted small" }, "Get it all out of your head first. Sorting comes after."),
      dump,
      h("div", { class: "actions" },
        claude,
        h("button", { class: "btn", onclick: () => addFrom(A.parsePlan(dump.value), n => `${n} task${n === 1 ? "" : "s"} added. Set the times, then hit ▶.`) }, "Make it a list myself")),
      h("p", { class: "muted small" }, "Claude opens with your dump, the kind of day, your hours and how you're doing, and hands back a short plan with times.")),
    section("2. Got a plan back?",
      h("p", { class: "muted small" }, "Paste Claude's final list here. Lines like '25m Answer emails' become tasks with times."),
      pasted,
      h("button", { class: "btn primary wide", onclick: () => { addFrom(A.parsePlan(pasted.value), n => `${n} task${n === 1 ? "" : "s"} on the agenda. Hit ▶ on the first one.`); pasted.value = ""; } }, "Use this plan"))
  ];
};

// "Working on" mode: the task, its timer, notes, an optional step list, and
// a quick-capture box that drops stray to-dos onto today's list without
// leaving the task. Works with or without a running timer.
let focusItem = null;
const captured = [];

function openItem(id) {
  focusItem = id;
  go("focus");
}

function patchAgenda(id, patch, opts) {
  return commit(() => { state.agenda[id] = { ...state.agenda[id], ...patch, u: stamp() }; }, opts);
}

VIEWS.focus = () => {
  const id = pomo ? pomo.itemId : focusItem;
  const it = id && state.agenda[id];
  if (!it || it.del) {
    return [back("Back to agenda", "agenda"), section("Nothing in focus",
      h("p", null, "Pick something on your agenda: tap its name to work on it, or ▶ to start a focus block."),
      h("button", { class: "btn primary wide", onclick: () => go("agenda") }, "Open agenda"))];
  }
  const key = it.key;
  const rest = A.itemsFor(state, key).filter(i => !i.done && i.id !== id);
  const running = pomo && pomo.itemId === id;
  const left = running ? (pomo.paused ? pomo.left : Math.max(0, pomo.end - Date.now())) : 0;
  const label = !running ? "Working on" : pomo.phase === "focus" ? `Working on · focus ${pomo.mins} min` : pomo.phase === "break" ? `Break · ${pomo.mins} min` : "Break's over";
  const steps = Array.isArray(it.steps) ? it.steps : [];
  const w = waterNow();

  const done = () => {
    const got = commit(() => {
      if (running && pomo.phase === "focus") {
        const spent = Math.round((pomo.mins * 60_000 - left) / 60_000);
        state.agenda[id] = { ...state.agenda[id], spent: (it.spent || 0) + spent, u: stamp() };
      }
      return setAgendaDone(key, id, true);
    });
    if (running) stopPomo();
    focusItem = null;
    reward("order", got);
    if (rest[0]) { focusItem = rest[0].id; render(); toast(`Next up: ${rest[0].title}`); }
    else go("today");
  };

  const toggleStep = sid => {
    const s = steps.find(x => x.id === sid);
    const next = steps.map(x => (x.id === sid ? { ...x, done: !x.done } : x));
    const got = commit(() => {
      state.agenda[id] = { ...state.agenda[id], steps: next, u: stamp() };
      const logId = `st:${id}:${sid}`;
      if (!s.done) return earn(key, "step", `Step: ${s.text}`, agendaSkill(key), 5, logId);
      if (state.log[logId]) state.log[logId] = { ...state.log[logId], del: true, u: stamp() };
      return null;
    });
    if (got) { if (soundOn()) play("tick"); buzz(12); toast(`Step done.   +5 ${G.SKILL[got.sk].icon}`); }
  };

  const stepInput = h("input", { type: "text", placeholder: "Add a step", "aria-label": "New step",
    onkeydown: e => { if (e.key === "Enter") addStep(); } });
  function addStep() {
    const t = stepInput.value.trim();
    if (!t) return;
    patchAgenda(id, { steps: [...steps, { id: S.newId("s"), text: t.slice(0, 140), done: false }] }, { rerender: false });
    render(true);
    const el = document.querySelector('input[aria-label="New step"]');
    if (el) el.focus();
  }

  const capInput = h("input", { type: "text", placeholder: "e.g. email Sam back, buy dog food", "aria-label": "Quick capture",
    onkeydown: e => { if (e.key === "Enter") capture(); } });
  function capture() {
    const t = capInput.value.trim();
    if (!t) return;
    const parsed = A.parsePlan(t)[0] || { title: t, mins: A.DEFAULT_MIN };
    commit(() => addAgendaItems(S.dayKey(), [parsed]), { rerender: false });
    captured.push(parsed.title);
    capInput.value = "";
    toast(`On the list: ${parsed.title}. Back to it.`);
    const list = document.getElementById("captured");
    if (list) list.textContent = `Added while working: ${captured.slice(-5).join(" · ")}`;
  }

  let timerBlock;
  if (running && pomo.phase !== "ready") {
    const fill = h("span", { class: "fill", id: "pomo-fill" });
    fill.style.width = `${Math.round((1 - left / (pomo.mins * 60_000)) * 100)}%`;
    timerBlock = [
      h("div", { class: "focus-clock pomo-left mono" }, clock(left)),
      h("div", { class: "bar big" }, fill),
      h("div", { class: "actions" },
        pomo.paused ? h("button", { class: "btn primary", onclick: resumePomo }, "Resume") : h("button", { class: "btn", onclick: pausePomo }, "Pause"),
        h("button", { class: "btn", onclick: addFive }, "+5 min"),
        pomo.phase === "break" ? h("button", { class: "btn", onclick: () => startBlock(id) }, "Skip the break") : null)
    ];
  } else {
    timerBlock = h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: () => startBlock(id) },
        running ? "▶ Back to it" : `▶ Start a focus block (${A.nextBlockMins(it)} min)`),
      running && rest[0] ? h("button", { class: "btn", onclick: () => startBlock(rest[0].id) }, `▶ Next: ${rest[0].title.slice(0, 22)}${rest[0].title.length > 22 ? "…" : ""}`) : null);
  }

  return [
    back("Back to agenda", "agenda"),
    h("section", { class: `card focus ${running ? pomo.phase : "idle"}` },
      h("p", { class: "eyebrow" }, label),
      h("h1", { class: "focus-title" }, it.title),
      h("p", { class: "muted small" }, `${A.fmtMins(it.mins)} estimate${it.spent ? ` · ${A.fmtMins(it.spent)} in so far` : ""}${steps.length ? ` · ${steps.filter(s => s.done).length}/${steps.length} steps` : ""}`),
      timerBlock,
      h("p", { class: "muted" }, !running ? "Just this one thing. Phone face down if you can."
        : pomo.phase === "focus" ? "Just this one thing. Phone face down if you can."
        : pomo.phase === "break" ? "Stand up, drink water, look out a window. Not the feed."
        : "Another block, or move on?"),
      running && pomo.phase !== "focus" && w.had < w.s.min
        ? h("div", { class: "pills center-pills" }, h("span", { class: "muted small" }, `💧 ${w.had}/${w.s.min}`),
            w.s.sizes.slice(0, 2).map(x => h("button", { class: "pill water-add", onclick: () => addWater(x) }, `+${x} ${w.s.label}`)))
        : null,
      !it.done ? h("button", { class: "btn wide secondary", onclick: done }, `✓ Done with this task (+${A.XP_ITEM})`) : h("p", { class: "ok" }, "Done."),
      running ? h("button", { class: "link", onclick: () => { stopPomo(); render(); } }, "Stop the timer") : null),
    section("Steps",
      h("p", { class: "muted small" }, "Optional. Break it down so the next move is obvious."),
      steps.length ? h("ul", { class: "steps" }, steps.map(s => h("li", { class: s.done ? "done" : "" },
        h("button", { class: "box-btn", onclick: () => toggleStep(s.id), "aria-label": s.done ? "Mark step not done" : "Mark step done" },
          h("span", { class: "box" }, s.done ? icon("check") : null)),
        h("span", { class: "step-text" }, s.text),
        h("button", { class: "mini-btn", "aria-label": "Remove step", onclick: () => patchAgenda(id, { steps: steps.filter(x => x.id !== s.id) }) }, "✕")))) : null,
      h("div", { class: "add-row" }, stepInput, h("button", { class: "btn", onclick: addStep }, "Add"))),
    section("Notes",
      h("textarea", { rows: 4, value: it.notes || "", placeholder: "Anything you want to remember about this task.", "aria-label": "Task notes",
        oninput: e => patchAgenda(id, { notes: e.target.value }, { rerender: false }) })),
    section("Remembered something?",
      h("p", { class: "muted small" }, "Drop it here and keep going. It lands on today's list. Add a time like '10m' if you know it."),
      h("div", { class: "add-row" }, capInput, h("button", { class: "btn primary", onclick: capture }, "Add to list")),
      h("p", { class: "muted small", id: "captured" }, captured.length ? `Added while working: ${captured.slice(-5).join(" · ")}` : ""))
  ];
};

// ---------- Den ----------

VIEWS.den = () => {
  const lv = G.levels(state);
  const col = G.collection(state);
  const next = G.nextUnlock(lv.total);
  const current = document.documentElement.dataset.theme || "den";
  return [
    h("section", { class: "card den-head" },
      h("p", { class: "eyebrow" }, "The den"),
      h("h1", null, `Total level ${lv.total}`),
      h("p", { class: "muted" }, `${lv.xp.toLocaleString()} XP earned. ${next ? `${next.need - lv.total} more levels to unlock ${next.name}.` : "Every theme unlocked."} XP never goes down. Missed days cost nothing.`)),
    section("Skills",
      h("div", { class: "skills" }, G.SKILLS.map(s => {
        const x = lv.skills[s.id];
        const bar = h("span", { class: "bar" }, h("span", { class: "fill" }));
        bar.firstChild.style.width = `${Math.round(x.pct * 100)}%`;
        return h("button", { class: "skill", onclick: () => toast(`${s.icon} ${s.name}: ${s.about} ${x.to - x.xp} XP to level ${x.level + 1}.`) },
          h("span", { class: "skill-icon" }, s.icon),
          h("span", { class: "skill-name" }, s.name),
          h("span", { class: "skill-lv" }, x.level),
          bar);
      }))),
    section(`Finds · ${col.found} of ${col.total}`,
      h("p", { class: "muted small" }, "Every finished order drops one. Big ones and the end of each week drop rare or better. Legendaries are… legendary."),
      h("div", { class: "finds" }, G.LOOT.map(it => {
        const n = col.counts[it.id] || 0;
        return n
          ? h("button", { class: `find ${it.rarity}`, onclick: () => toast(`${it.icon} ${it.name}: ${P.fill(it.flavor, state.profile)}`), "aria-label": it.name },
              h("span", { class: "find-icon" }, it.icon), n > 1 ? h("span", { class: "find-n" }, `×${n}`) : null)
          : h("span", { class: `find locked ${it.rarity}`, title: `${it.rarity} · not found yet` }, h("span", { class: "find-icon" }, "?"));
      }))),
    section("Themes",
      h("div", { class: "themes" }, G.THEMES.map(t => {
        const open = lv.total >= t.need;
        return h("button", { class: `theme-tile t-${t.id}${current === t.id ? " on" : ""}`, disabled: !open,
          onclick: () => { commit(() => setProfile({ theme: t.id })); toast(`${t.name} theme on.`); } },
          h("span", { class: "swatch" }),
          h("span", { class: "theme-name" }, t.name),
          h("span", { class: "muted small" }, open ? t.blurb : `Total level ${t.need}`));
      }))),
    section("Sound and buzz",
      h("label", { class: "switch" },
        h("input", { type: "checkbox", checked: state.profile.sound !== false, onchange: e => { commit(() => setProfile({ sound: e.target.checked }), { rerender: false }); if (e.target.checked) play("uncommon"); } }),
        h("span", null, "Chiptune stings on finds and level-ups")))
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

// A plain-text week summary to paste to Claude for tuning. Leaves out the
// safety plan, worry text and notes.
function weekReport() {
  const key = S.dayKey();
  const keys = Array.from({ length: 7 }, (_, i) => S.addDays(key, i - 6));
  const days = keys.map(k => state.days[k]).filter(Boolean);
  const log = Object.values(state.log).filter(l => !l.del && keys.includes(l.key));
  const res = Object.values(state.resolved).filter(r => r && keys.includes(r.key) && r.how !== "open");
  const count = how => res.filter(r => r.how === how).length;
  const floorIds = ["meds", "food", "out", "water", "body", "ping", "anchor"];
  const floorLine = floorIds.map(id => `${id} ${days.filter(d => d.f && d.f[id] && d.f[id].v).length}/${days.length}`).join(", ");
  const avg = f => { const v = days.map(d => d[f]).filter(Boolean); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "n/a"; };
  const checks = S.checksSorted(state);
  const last = checks[checks.length - 1], first = checks[0];
  const lv = G.levels(state);
  const rated = Object.entries(state.ratings || {}).filter(([, r]) => r && r.v);
  const titleOf = k => (k.startsWith("d") ? P.cardFor(Number(k.slice(1)), state.profile).title : P.cardFor(1, state.profile, k.slice(2)).title);
  const { day } = today();
  return [
    `Rut Breaker week report, ${fmtDay(keys[0])} to ${fmtDay(key)}`,
    `Program: day ${day.pday}${day.pday <= P.PROGRAM_DAYS ? ` of ${P.PROGRAM_DAYS} (${P.phaseFor(day.pday).name})` : " (maintenance)"}. Opened the app ${days.length} of 7 days.`,
    `Orders: ${count("done")} done, ${count("floor")} floor version, ${count("skip")} skipped.`,
    `Floor: ${floorLine}.`,
    `Heaviness (1 flattened to 5 good): avg ${avg("mood")}. Anxiety (1 calm to 5 buzzing): avg ${avg("anx")}.`,
    `Wake-ups: ${days.map(d => d.wake).filter(Boolean).map(P.formatClock).join(", ") || "none logged"}${state.profile.anchor ? `. Anchor: ${P.formatClock(state.profile.anchor)}` : ""}.`,
    last ? `Check-in: PHQ-9 ${last.phqScore}, GAD-7 ${last.gadScore}${first && first !== last ? ` (first on record: ${first.phqScore} and ${first.gadScore})` : ""}.` : "Check-in: none yet.",
    `XP this week: ${log.reduce((a, l) => a + (l.xp || 0), 0)}. Total level ${lv.total} (${G.SKILLS.map(s => `${s.name} ${lv.skills[s.id].level}`).join(", ")}). Finds ${G.collection(state).found}/${G.LOOT.length}.`,
    rated.length ? `Playtest ratings: ${rated.map(([k, r]) => `${r.v > 0 ? "👍" : "👎"} ${titleOf(k)}`).join("; ")}.` : "Playtest ratings: none yet.",
    `Worries handled: ${log.filter(l => l.kind === "worry" && l.text !== "Parked a worry").length}, parked: ${log.filter(l => l.text === "Parked a worry").length}.`,
    (() => {
      const s = W.settings(state.profile);
      const totals = keys.map(k => W.total(state, k));
      const logged = totals.filter(t => t > 0);
      if (!logged.length) return "Water: not logged this week.";
      return `Water (min ${s.min}, goal ${s.goal} ${s.label}): minimum hit ${totals.filter(t => t >= s.min).length}/7 days, goal ${totals.filter(t => t >= s.goal).length}/7, average ${Math.round(logged.reduce((a, b) => a + b, 0) / logged.length)} ${s.label} on days logged.`;
    })(),
    (() => {
      const ag = Object.values(state.agenda || {}).filter(a => a && !a.del && keys.includes(a.key));
      if (!ag.length) return "Agenda: not used this week.";
      const est = ag.filter(a => a.done && a.spent).map(a => a.spent / a.mins);
      return `Agenda: ${ag.filter(a => a.done).length} of ${ag.length} items done, ${log.filter(l => l.kind === "focus").length} focus blocks` +
        (est.length ? `, actual time was ${Math.round((est.reduce((x, y) => x + y, 0) / est.length) * 100)}% of my estimates on average.` : ".");
    })(),
    "",
    "What I want changed:"
  ].join("\n");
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
    section("Tune it with Claude",
      h("p", { class: "muted" }, "Copy your week and paste it to Claude (Sundays are good). It's numbers and your ratings only: no plan, no worry text."),
      h("button", { class: "btn primary wide", onclick: () => copy(weekReport(), "Week report copied. Paste it to Claude.") }, "Copy my week for Claude")),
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

// Daily calendar reminders: the first move, the order, closing the day, and
// optionally water every few hours in between.
function nudgesIcs(times, water = []) {
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const url = `${location.origin}/rut/`;
  const tomorrow = S.addDays(S.dayKey(), 1).replace(/-/g, "");
  const events = [
    ["first", times.first, "Rut Breaker: first move", "Do the first move you picked last night. Then open Rut Breaker."],
    ["order", times.order, "Rut Breaker: today's order", "Open Rut Breaker and do today's order. The floor version counts."],
    ["close", times.close, "Rut Breaker: close the day", "Tick the floor, close the day, pick tomorrow's first move."],
    ...water.map((t, i) => [`water${i}`, t, "💧 Water check", "Drink something, then log it in Rut Breaker."])
  ].filter(([, t]) => t);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//dhole.dev//Rut Breaker//EN", "CALSCALE:GREGORIAN"];
  for (const [id, t, summary, desc] of events) {
    const [hh, mm] = t.split(":");
    lines.push("BEGIN:VEVENT", `UID:rut-${id}-${S.newId()}@dhole.dev`, `DTSTAMP:${dtstamp}`, `DTSTART:${tomorrow}T${hh}${mm}00`,
      "DURATION:PT10M", "RRULE:FREQ=DAILY", `SUMMARY:${summary}`, `DESCRIPTION:${desc} ${url}`, `URL:${url}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${summary}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR", "");
  return lines.join("\r\n");
}

VIEWS.settings = () => {
  const p = state.profile;
  const field = (label, k, attrs = {}) => h("label", { class: "field" }, label,
    h("input", { type: "text", value: Array.isArray(p[k]) ? p[k].join(", ") : (p[k] || ""), ...attrs,
      oninput: e => commit(() => setProfile({ [k]: k === "sparks" ? e.target.value.split(",").map(x => x.trim()).filter(Boolean) : e.target.value }), { rerender: false }) }));
  const tFirst = h("input", { type: "time", value: p.anchor || "10:00", "aria-label": "First move reminder" });
  const tOrder = h("input", { type: "time", value: p.nudgeTime || "13:00", "aria-label": "Order reminder" });
  const tClose = h("input", { type: "time", value: p.closeTime || "21:30", "aria-label": "Close the day reminder" });
  const ws = W.settings(p);
  const wRemind = h("input", { type: "checkbox", checked: ws.remind, "aria-label": "Water reminders" });
  const wEvery = h("select", { class: "est", "aria-label": "Water reminder interval" },
    [1, 2, 3].map(n => h("option", { value: n, selected: n === ws.every ? "" : null }, `every ${n}h`)));
  const setWater = patch => commit(() => setProfile({ water: { ...(state.profile.water || {}), ...patch } }), { rerender: false });
  const showCode = VIEWS.settings.showCode;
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
        h("p", null, h("strong", null, "Android: "), "open your link in Chrome, tap ⋮, then Add to Home screen or Install app."),
        h("p", null, h("strong", null, "iPhone: "), "open your link in Safari, tap Share, then Add to Home Screen."),
        h("p", null, h("strong", null, "PC or laptop: "), "bookmark your link, or in Chrome or Edge use Install from the address bar."))),
    section("Daily nudges",
      h("p", { class: "muted" }, "Three repeating reminders in your phone's calendar, so the app comes to you. Your calendar does the nagging."),
      h("label", { class: "field" }, "First move", tFirst),
      h("label", { class: "field" }, "Today's order", tOrder),
      h("label", { class: "field" }, "Close the day", tClose),
      h("label", { class: "switch" }, wRemind, h("span", null, "Water reminders between them, "), wEvery),
      h("button", { class: "btn primary wide", onclick: () => {
        setWater({ remind: wRemind.checked, every: Number(wEvery.value) });
        commit(() => setProfile({ nudgeTime: tOrder.value, closeTime: tClose.value }), { rerender: false });
        const water = wRemind.checked ? W.reminderTimes(tFirst.value, tClose.value, Number(wEvery.value)) : [];
        download("rut-breaker-nudges.ics", nudgesIcs({ first: tFirst.value, order: tOrder.value, close: tClose.value }, water), "text/calendar");
      } }, "Add the nudges to my calendar"),
      h("p", { class: "muted small" }, "Calendar reminders fire even when the app is closed. Downloading again adds a second set, so delete the old ones first if you change times.")),
    section("💧 Water",
      h("p", { class: "muted small" }, "Your daily minimum (the floor) and goal, and the amounts you tap to log."),
      h("div", { class: "pills" }, Object.keys(W.UNITS).map(u => h("button", { class: `pill${ws.unit === u ? " on" : ""}`, onclick: () => {
        if (u === ws.unit) return;
        const d = W.UNITS[u];
        commit(() => setProfile({ water: { ...(p.water || {}), unit: u, min: d.min, goal: d.goal, sizes: d.sizes } }));
      } }, u))),
      h("label", { class: "field inline" }, `Minimum (${ws.label})`,
        h("input", { type: "text", inputmode: "numeric", class: "short", value: ws.min, oninput: e => setWater({ min: Number(e.target.value) || 0 }) })),
      h("label", { class: "field inline" }, `Goal (${ws.label})`,
        h("input", { type: "text", inputmode: "numeric", class: "short", value: ws.goal, oninput: e => setWater({ goal: Number(e.target.value) || 0 }) })),
      h("label", { class: "field" }, `Tap amounts (${ws.label}), comma-separated, e.g. your glass and your bottle`,
        h("input", { type: "text", inputmode: "numeric", value: ws.sizes.join(", "),
          oninput: e => setWater({ sizes: e.target.value.split(",").map(x => Number(x.trim())).filter(x => x > 0).slice(0, 4) }) }))),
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
        h("button", { class: "btn", onclick: () => { if (confirm("Restart the 28 days from day 1? Your history, levels, finds, plan and check-ins stay.")) { commit(() => S.restartProgram(state)); go("today"); } } }, "Restart the 28 days"))),
    section("Sync and data",
      h("p", { id: "syncline", class: "muted" }, syncInfo.text || "…"),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => sync.pull().then(() => { state = sync.state; render(); toast("Synced."); }) }, "Sync now"),
        h("button", { class: "btn", onclick: () => download("rut-breaker-export.json", JSON.stringify(state, null, 2), "application/json") }, "Export my data")),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => { if (confirm("Sign this device out? Your program stays on your other devices and the server. You'll need your link or code to get back in.")) { device.forget(sync.keys.id); location.replace("/rut/"); } } }, "Sign this device out"),
        h("button", { class: "btn danger", onclick: async () => {
          if (!confirm("Delete your whole program, everywhere? This can't be undone.")) return;
          if (!confirm("Really delete it all: check-ins, plan, history, levels, finds?")) return;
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
    h("p", null, "Everything you do earns XP in one of seven skills. Every finished order drops a find for your den. Levels unlock themes. Nothing ever goes down."),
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
  if (!state) return;
  prepareToday();
  render();

  let lastKey = S.dayKey();
  const refresh = () => {
    if (S.dayKey() !== lastKey) { lastKey = S.dayKey(); prepareToday(); render(); }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { refresh(); sync.pull().then(() => { if (sync.state) state = sync.state; }); }
    else sync.flush();
  });
  window.addEventListener("online", () => sync.push());
  window.addEventListener("pagehide", () => sync.flush());
  setInterval(refresh, 60_000);
}

function registerSW() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  // When a new version takes over a page that was already running an older
  // one, reload once so the page and its modules are all the same version.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded || typing()) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register("/rut/sw.js", { scope: "/rut/", updateViaCache: "none" })
    .then(reg => reg.update())
    .catch(() => {});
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
