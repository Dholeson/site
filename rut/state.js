// Rut Breaker's state: plain JSON, built so two devices can edit offline and
// merge later without losing anything.
//
// Every record carries `u` (ms timestamp of its last change). Collections are
// maps of id -> record, and merge() keeps the newer record per id. Deletions
// are tombstones (`del: true`), so a removal on one device isn't undone by the
// other. A day's floor ticks merge per item. No DOM in here: the tests import it.

import { PROGRAM_DAYS, DAYS, PHQ9, GAD7 } from "./program.js";

export const VERSION = 1;

// A "day" rolls over at 4 AM, so 2 AM is still the night before.
export const ROLL_HOUR = 4;

const pad = n => String(n).padStart(2, "0");

export function dayKey(d = new Date()) {
  const x = new Date(d.getTime() - ROLL_HOUR * 3600_000);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

export function keyToUtc(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(fromKey, toKey) {
  return Math.round((keyToUtc(toKey) - keyToUtc(fromKey)) / 86_400_000);
}

export function addDays(key, n) {
  const t = new Date(keyToUtc(key) + n * 86_400_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function clockOf(d) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function minutesOf(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function newId(prefix = "") {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
}

export function emptyState(now = new Date()) {
  const u = now.getTime();
  return {
    v: VERSION,
    meta: { u, created: now.toISOString(), introSeen: false },
    profile: { u, name: "", dog: "", meds: "", sparks: [], worryTime: "19:00", anchor: "", nudgeTime: "13:00", keepers: [], custom: [], theme: "den", sound: true },
    program: { u, round: 1, start: dayKey(now) },
    safety: { u, warning: "", coping: "", distract: "", people: "", pros: "988: call or text, any hour\nEmergency: 911", safer: "", reason: "" },
    notes: { u, prescriber: "", therapists: "", runwayMust: "", runwaySaved: "", firstMove: "" },
    resolved: {},
    days: {},
    worries: {},
    checks: {},
    log: {},
    journal: {},
    loot: {},
    ratings: {},
    agenda: {},
    water: {}
  };
}

const MAPS = ["resolved", "days", "worries", "checks", "log", "journal", "loot", "ratings", "agenda", "water"];

// ---------- merge ----------

const newer = (a, b) => (!a ? b : !b ? a : (b.u || 0) > (a.u || 0) ? b : a);

function mergeMap(a = {}, b = {}, mergeOne = newer) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? mergeOne(out[k], v) : v;
  return out;
}

function mergeDay(a, b) {
  const base = newer(a, b);
  return { ...base, f: mergeMap(a.f, b.f) };
}

export function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  return {
    v: Math.max(a.v || 1, b.v || 1),
    meta: newer(a.meta, b.meta),
    profile: newer(a.profile, b.profile),
    program: newer(a.program, b.program),
    safety: newer(a.safety, b.safety),
    notes: newer(a.notes, b.notes),
    resolved: mergeMap(a.resolved, b.resolved),
    days: mergeMap(a.days, b.days, mergeDay),
    worries: mergeMap(a.worries, b.worries),
    checks: mergeMap(a.checks, b.checks),
    log: mergeMap(a.log, b.log),
    journal: mergeMap(a.journal, b.journal),
    loot: mergeMap(a.loot, b.loot),
    ratings: mergeMap(a.ratings, b.ratings),
    agenda: mergeMap(a.agenda, b.agenda),
    water: mergeMap(a.water, b.water)
  };
}

// Fills in anything an older or partial state is missing.
export function normalize(s) {
  const base = emptyState(new Date(s?.meta?.created || Date.now()));
  const out = { ...base, ...s };
  for (const k of ["meta", "profile", "program", "safety", "notes"]) out[k] = { ...base[k], ...(s?.[k] || {}) };
  for (const k of MAPS) out[k] = { ...(s?.[k] || {}) };
  for (const k of ["sparks", "keepers", "custom"]) if (!Array.isArray(out.profile[k])) out.profile[k] = [];
  return out;
}

// ---------- the program pointer ----------

const rkey = (s, pday) => `${s.program.round}:${pday}`;

// A resolution is { how: "done" | "floor" | "skip" }. Undo writes how "open"
// (a newer record, so the undo survives a merge) instead of deleting.
export function resolution(s, pday) {
  const r = s.resolved[rkey(s, pday)];
  return r && r.how !== "open" ? r : null;
}

// The first program day this round that hasn't been done, floored or skipped.
export function nextPday(s) {
  let n = 1;
  while (resolution(s, n)) n++;
  return n;
}

// Today's day record, created on first open. One program day per calendar
// day; an unresolved order simply waits (missed days are absorbed).
export function ensureToday(s, now = new Date()) {
  const key = dayKey(now);
  let day = s.days[key];
  if (!day || day.r !== s.program.round) {
    day = { ...(day || {}), u: now.getTime(), r: s.program.round, pday: nextPday(s), f: day?.f || {} };
    s.days[key] = day;
    s.meta = { ...s.meta, u: now.getTime() };
  }
  return { key, day };
}

// The most recent day before today that was opened at all.
export function lastOpenBefore(s, key) {
  const keys = Object.keys(s.days).filter(k => k < key).sort();
  return keys.length ? keys[keys.length - 1] : null;
}

export function resolve(s, pday, how, key, now = new Date()) {
  const k = rkey(s, pday);
  const prev = resolution(s, pday);
  // Once a day is done it stays done; a later floor or skip doesn't downgrade it.
  if (prev && prev.how === "done" && how !== "done") return prev;
  s.resolved[k] = { u: now.getTime(), how, at: now.toISOString(), key };
  return s.resolved[k];
}

export function unresolve(s, pday, now = new Date()) {
  s.resolved[rkey(s, pday)] = { u: now.getTime(), how: "open", at: now.toISOString() };
}

// Getting ahead: once today's order is resolved, the next one can be pulled
// into today, once per day. Weekly check-ins (7, 14, 21, 28) keep their
// rhythm and are never pulled forward. Returns that program day, or null.
export const WEEKLY = [7, 14, 21, 28];

export function aheadPday(s, day) {
  if (!day || day.ahead || !resolution(s, day.pday)) return null;
  const n = nextPday(s);
  if (n > PROGRAM_DAYS || WEEKLY.includes(n)) return null;
  return n;
}

// Carried orders from earlier days that aren't done yet (oldest first, max 3).
export function stillOpen(s, beforePday) {
  const out = [];
  for (const d of DAYS) {
    if (!d.carry || d.day >= beforePday) continue;
    const r = resolution(s, d.day);
    if (!r || r.how !== "done") out.push(d);
    if (out.length === 3) break;
  }
  return out;
}

export function restartProgram(s, now = new Date()) {
  s.program = { u: now.getTime(), round: s.program.round + 1, start: dayKey(now) };
  const { key } = ensureToday(s, now);
  return key;
}

// ---------- floor, log ----------

// `extra` carries the game fields: { sk: skill id, xp: amount }.
export function setFloor(s, key, item, value, label, now = new Date(), extra = {}) {
  const day = s.days[key];
  day.f = { ...(day.f || {}), [item]: { v: !!value, u: now.getTime() } };
  const id = `f:${key}:${item}`;
  s.log[id] = { u: now.getTime(), at: now.toISOString(), key, kind: "floor", text: label, del: !value, ...extra };
}

export function floorDone(day, item) {
  return !!(day.f && day.f[item] && day.f[item].v);
}

export function addLog(s, key, kind, text, id = newId("l:"), now = new Date(), extra = {}) {
  s.log[id] = { u: now.getTime(), at: now.toISOString(), key, kind, text, del: false, ...extra };
  return id;
}

export function logFor(s, key) {
  return Object.values(s.log).filter(l => !l.del && l.key === key).sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function totals(s) {
  const live = Object.values(s.log).filter(l => !l.del);
  const showedUp = new Set(live.map(l => l.key));
  return { done: live.length, days: showedUp.size };
}

// ---------- wake times ----------

export function wakeTimes(s, lastN = 14) {
  return Object.entries(s.days)
    .filter(([, d]) => d.wake)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-lastN)
    .map(([key, d]) => ({ key, wake: d.wake }));
}

// Median wake time, rounded to 15 minutes. Times before the 4 AM roll-over
// count as late (25:30 rather than 01:30) so a 1 AM and an 11 AM don't average
// to dawn.
export function suggestAnchor(s) {
  const mins = wakeTimes(s).map(w => {
    const m = minutesOf(w.wake);
    return m < ROLL_HOUR * 60 ? m + 1440 : m;
  }).sort((a, b) => a - b);
  if (!mins.length) return "";
  const mid = mins.length % 2 ? mins[(mins.length - 1) / 2] : (mins[mins.length / 2 - 1] + mins[mins.length / 2]) / 2;
  const r = Math.round(mid / 15) * 15 % 1440;
  return `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
}

export function nearAnchor(wake, anchor, slack = 60) {
  if (!wake || !anchor) return false;
  const d = Math.abs(minutesOf(wake) - minutesOf(anchor));
  return Math.min(d, 1440 - d) <= slack;
}

// ---------- check-ins ----------

export function score(answers) {
  return answers.reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0);
}

export function checksSorted(s) {
  return Object.entries(s.checks)
    .filter(([, c]) => !c.del && c.phq?.length === PHQ9.length && c.gad?.length === GAD7.length)
    .map(([id, c]) => ({ id, ...c, phqScore: score(c.phq), gadScore: score(c.gad) }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function checkinDue(s, key) {
  const last = checksSorted(s).pop();
  if (!last) return true;
  return daysBetween(last.key, key) >= 7;
}

// What the app should say after a check-in. Thresholds: PHQ-9 item 9 above
// zero always surfaces the safety plan; a score of 20+ or a rise of 5+ is
// worth a call to the prescriber; a drop of 5+ is a real improvement.
export function checkFlags(current, previous) {
  const item9 = current.phq[8] || 0;
  const flags = { item9, urgent: item9 >= 2, safety: item9 >= 1, callPrescriber: false, better: false, worse: false };
  const p = score(current.phq);
  if (p >= 20) flags.callPrescriber = true;
  if (previous) {
    const prev = score(previous.phq);
    if (p - prev >= 5) { flags.worse = true; flags.callPrescriber = true; }
    if (prev - p >= 5) flags.better = true;
  }
  return flags;
}

export { PROGRAM_DAYS };
