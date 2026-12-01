// Today's agenda: brain-dump what's on your plate, get help sorting it from
// Claude (or just turn the dump into a list), give each item a time estimate,
// and work through it with a simple pomodoro timer. Pure helpers, no DOM, so
// the tests can import them.

export const FOCUS_MIN = 25;
export const BREAK_MIN = 5;
export const LONG_BREAK_MIN = 15;
export const LONG_EVERY = 4;
export const DEFAULT_MIN = 25;
export const XP_ITEM = 20;
export const XP_BLOCK = 10;
export const FINDS_PER_DAY = 2;

// "25m", "25 min", "1h", "1.5h", "1h30m", "1 h 30 min", "90 minutes" -> minutes.
// A unit must not run into more letters ("5 more" is not 5 minutes), but may
// run into digits ("1h30m").
const DURATION = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)(?![a-z])(?:\s*(\d+)\s*(?:m|min|mins|minute|minutes)(?![a-z]))?|(\d+)\s*(?:m|min|mins|minute|minutes)(?![a-z])/i;

export function parseDuration(text) {
  const m = DURATION.exec(text || "");
  if (!m) return null;
  if (m[1]) return Math.round(parseFloat(m[1]) * 60 + (m[2] ? Number(m[2]) : 0));
  return Number(m[3]);
}

const clampMins = m => Math.max(5, Math.min(240, Math.round(m)));

// Turns pasted text (Claude's plan, or a brain dump) into items. One item per
// line; bullets, numbering and checkboxes are dropped; a duration anywhere on
// the line becomes the estimate (default 25 min). Headings and blank lines
// are skipped.
export function parsePlan(text) {
  const items = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.trim();
    if (!line || /^#+\s/.test(line) || /^[-=*_]{3,}$/.test(line)) continue;
    line = line.replace(/\*\*|__/g, "").trim();
    line = line.replace(/^(?:[-*•–]\s*)?(?:\d+[.)]\s*)?(?:\[[ xX]?\]\s*)?/, "").trim();
    const mins = parseDuration(line);
    let title = mins == null ? line : line.replace(DURATION, " ");
    title = title.replace(/\(\s*\)|\[\s*\]/g, " ").replace(/^[\s|:–—-]+|[\s|:–—-]+$/g, "").replace(/\s{2,}/g, " ").trim();
    if (!title || (mins == null && /:$/.test(line))) continue;
    items.push({ title: title.slice(0, 140), mins: clampMins(mins == null ? DEFAULT_MIN : mins) });
    if (items.length >= 25) break;
  }
  return items;
}

export function fmtMins(m) {
  m = Math.max(0, Math.round(m || 0));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}

const MOOD = ["", "flattened", "heavy", "meh", "okay", "good"];
const ANX = ["", "calm", "a little anxious", "somewhat anxious", "very anxious", "buzzing"];

// The prompt for "Plan it with Claude". It asks for the plan back in the
// exact one-line format parsePlan reads.
export function claudePrompt({ dump = "", dayType = "work", hours = "", mood = 0, anx = 0, order = null } = {}) {
  const lines = [
    "Help me plan today. I have ADHD, so keep it realistic: a short list that actually gets done beats a long one.",
    "",
    `Kind of day: ${dayType === "off" ? "a day off (rest counts as a real item)" : "a work day"}`
  ];
  if (hours) lines.push(`Time I really have: about ${hours} hours`);
  if (mood || anx) lines.push(`How I'm doing right now: ${[MOOD[mood], ANX[anx]].filter(Boolean).join(", ")}`);
  if (order) lines.push(`Already on today's list: ${order.title} (${order.time})`);
  lines.push("", "Brain dump (unsorted):", ...String(dump).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => `- ${l}`), "",
    "Please:",
    "1. Ask me at most two quick questions, only if something is genuinely unclear.",
    "2. Pick what matters today, most important first, at most 6 items, and say what can wait.",
    "3. Break anything big into a first step I can start in under 30 minutes.",
    "4. Give honest time estimates, and leave slack for breaks and transitions.",
    "5. End with the final agenda in exactly this format, one item per line, so I can paste it back into my app:",
    "25m First task",
    "45m Second task");
  return lines.join("\n");
}

// claude.ai pre-fills a new chat from ?q=. Long prompts go by clipboard only.
export function claudeUrl(prompt) {
  return prompt.length <= 6000 ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : "https://claude.ai/new";
}

// The next focus block for an item: 25 minutes, or what's left of its
// estimate if that's less (at least 5). Past the estimate, a full block.
export function nextBlockMins(item) {
  const left = (item.mins || DEFAULT_MIN) - (item.spent || 0);
  return left <= 0 ? FOCUS_MIN : Math.min(FOCUS_MIN, Math.max(5, left));
}

// Every fourth block today earns a long break.
export function breakMins(blocksToday) {
  return blocksToday > 0 && blocksToday % LONG_EVERY === 0 ? LONG_BREAK_MIN : BREAK_MIN;
}

// A day's items in order, without removed ones.
export function itemsFor(state, key) {
  return Object.entries(state.agenda || {})
    .filter(([, a]) => a && a.key === key && !a.del)
    .map(([id, a]) => ({ id, ...a }))
    .sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0) || (a.u ?? 0) - (b.u ?? 0));
}

// Unfinished items from the most recent earlier day that had any, not yet
// carried over.
export function carryable(state, key) {
  const keys = [...new Set(Object.values(state.agenda || {}).filter(a => a && !a.del && a.key < key).map(a => a.key))].sort();
  const prev = keys[keys.length - 1];
  if (!prev) return { from: null, items: [] };
  return { from: prev, items: itemsFor(state, prev).filter(a => !a.done && !a.carried) };
}
