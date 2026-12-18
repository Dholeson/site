// Water: a daily minimum and goal, one-tap amounts, and a pace check that
// nudges when you're behind. Pace is measured from when you woke up, not the
// clock (wake-up times vary): the minimum is due about 12 hours after waking.
// Pure helpers, no DOM.

export const UNITS = {
  oz: { label: "oz", min: 64, goal: 96, sizes: [8, 16, 24] },
  ml: { label: "ml", min: 2000, goal: 3000, sizes: [250, 500, 750] }
};

export const WINDOW_MIN = 12 * 60;
export const XP_MIN = 15;
export const XP_GOAL = 25;

const pos = v => (Number(v) > 0 ? Number(v) : 0);

export function settings(profile = {}) {
  const w = profile.water || {};
  const unit = UNITS[w.unit] ? w.unit : "oz";
  const d = UNITS[unit];
  const min = pos(w.min) || d.min;
  const goal = Math.max(pos(w.goal) || d.goal, min);
  const sizes = (Array.isArray(w.sizes) ? w.sizes.map(pos).filter(Boolean) : []).slice(0, 4);
  return { unit, label: d.label, min, goal, sizes: sizes.length ? sizes : d.sizes, remind: !!w.remind, every: pos(w.every) || 2 };
}

export function drinks(state, key) {
  return Object.entries(state.water || {})
    .filter(([, d]) => d && d.key === key && !d.del)
    .map(([id, d]) => ({ id, ...d }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function total(state, key) {
  return drinks(state, key).reduce((a, d) => a + pos(d.amt), 0);
}

const mins = hhmm => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };

// Minutes on a day that starts at 4 AM (so 1 AM is late, not early).
const rolled = (m, rollHour) => (m - rollHour * 60 + 1440) % 1440;

// How far behind the straight line from "woke up" to "minimum, 12 hours
// later" you are. wake is "HH:MM"; now is a Date.
export function pace({ total: had, min, wake = "09:00", now = new Date(), rollHour = 4 }) {
  const n = rolled(now.getHours() * 60 + now.getMinutes(), rollHour);
  const w = rolled(mins(wake || "09:00"), rollHour);
  const elapsed = Math.max(0, n - w);
  const expected = Math.round(min * Math.min(1, elapsed / WINDOW_MIN));
  const behind = Math.max(0, expected - had);
  return { expected, behind, elapsed };
}

// The nudge rule: behind by at least the smallest amount you'd drink, still
// under the minimum, and nothing logged in the last hour.
export function needsNudge({ had, s, p, lastAt, now = new Date() }) {
  if (had >= s.min || p.behind < Math.min(...s.sizes)) return false;
  return !lastAt || now - new Date(lastAt) >= 60 * 60_000;
}

// The smallest one-tap amount that gets you back on pace.
export function catchUp(s, behind) {
  return s.sizes.find(x => x >= behind) || s.sizes[s.sizes.length - 1];
}

// Reminder times for the calendar: every `every` hours, starting an hour
// after the first reminder and stopping an hour before the last.
export function reminderTimes(first = "10:00", last = "21:00", every = 2) {
  const out = [];
  const end = mins(last);
  for (let m = mins(first) + 60; m <= end - 60 && out.length < 10; m += every * 60) {
    out.push(`${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return out;
}
