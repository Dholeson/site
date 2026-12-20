// Something to say: picks a line for a character from a pool of lines that
// are data. A line is { id, t, w?, once?, if?: { key: test }, ask?: [answer] }.
// A test is a value (equal), [lo, hi] (in range), "?" (set) or "!" (unset),
// checked against a context the caller builds (time, mood, memories...).
// Lines it said lately weigh far less, so a big pool rarely repeats, and
// lines with conditions weigh more, so follow-ups win when they apply.
// An answer is { a, r?, set? }: set writes memories (null forgets one).
export const ok = (cond = {}, ctx) => Object.entries(cond).every(([k, v]) => {
  const x = ctx[k];
  return v == "?" ? x != null : v == "!" ? x == null : Array.isArray(v) ? x >= v[0] && x <= v[1] : x == v;
});
export function pick(lines, ctx, said = {}, now = Date.now(), rand = Math.random) {
  const c = lines.filter(l => ok(l.if, ctx) && !(l.once && said[l.id]));
  let sum = 0;
  const w = c.map(l => sum += (l.w ?? 1) * (l.if ? 4 : 1) * (said[l.id] ? Math.min(1, (now - said[l.id]) / 864e6) * .1 : 1));
  const r = rand() * sum;
  return c[w.findIndex(x => x > r)];
}
export const fill = (t, ctx) => t.replace(/\{(\w+)\}/g, (_, k) => ctx[k] ?? "");
export function remember(mem, set = {}) {
  for (const [k, v] of Object.entries(set)) v == null ? delete mem[k] : mem[k] = v;
  return mem;
}
