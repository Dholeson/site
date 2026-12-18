// 8192 Tokens viewer: shows a sealed edition's (or kit module's) source cut
// into the tokens it was counted in. Part of the shell.
//   /8192/view?e=001-slug     an edition, its files and the kit modules it banked
//   /8192/view?k=name@1       one kit module

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString("en-US");
const q = new URLSearchParams(location.search);
const SAFE = /^[a-z0-9@-]+$/;

const getJSON = async u => { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const getText = async u => { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.text(); };

// Character ranges a visitor actually reads: text between HTML tags (outside
// <script>/<style>/comments), title/alt/placeholder/aria-label attributes, and
// JS string literals that look like prose. A heuristic, and labelled as one.
function readable(path, text) {
  const ranges = [];
  const add = (a, b) => { if (b > a) ranges.push([a, b]); };
  if (/\.html$/.test(path)) {
    const skip = /<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi;
    const blocked = [...text.matchAll(skip)].map(m => [m.index, m.index + m[0].length]);
    const inBlocked = i => blocked.some(([a, b]) => i >= a && i < b);
    for (const m of text.matchAll(/>([^<]+)</g)) if (!inBlocked(m.index) && /\S/.test(m[1])) add(m.index + 1, m.index + 1 + m[1].length);
    for (const m of text.matchAll(/\b(?:title|alt|placeholder|aria-label)="([^"]+)"/g)) if (!inBlocked(m.index)) add(m.index + m[0].indexOf('"') + 1, m.index + m[0].length - 1);
  }
  if (/\.(m?js)$/.test(path)) {
    for (const m of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) if (/[A-Za-z]{2,}[\s,.!?:]+[A-Za-z]/.test(m[2])) add(m.index + 1, m.index + 1 + m[2].length);
  }
  return ranges;
}

function render(path, text, lengths) {
  const pre = $("src");
  pre.textContent = "";
  const ranges = readable(path, text);
  const frag = document.createDocumentFragment();
  let i = 0, n = 0, words = 0;
  for (const len of lengths) {
    const s = text.slice(i, i + len);
    const span = document.createElement("span");
    span.textContent = s;
    const ws = !/\S/.test(s);
    span.className = ws ? "ws" : `t${n++ % 2}`;
    if (!ws && ranges.some(([a, b]) => i < b && i + len > a)) { span.classList.add("w"); words++; }
    frag.append(span);
    i += len;
  }
  if (i < text.length) frag.append(document.createTextNode(text.slice(i)));
  pre.append(frag);
  return { tokens: lengths.length, words, drift: i !== text.length };
}

function tabs(items, show) {
  const box = $("tabs");
  box.textContent = "";
  items.forEach((it, idx) => {
    const b = document.createElement("button");
    b.textContent = it.label;
    if (it.kit) b.className = "kitfile";
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => {
      box.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", "true");
      show(it);
    };
    box.append(b);
    if (idx === 0) b.click();
  });
}

async function show(it) {
  const text = await getText(it.url);
  const r = render(it.path, text, it.lengths);
  $("note").textContent = `${fmt(r.tokens)} tokens. Where one emoji or accented letter was split across tokens, the pieces are shown as one. ` +
    `Roughly ${fmt(r.words)} of them are words a visitor reads; that part is an estimate.` +
    (r.drift ? " This file no longer matches its sealed token map." : "");
}

for (const [box, cls] of [["t-plain", "plain"], ["t-words", "words"]])
  $(box).onchange = e => $("src").classList.toggle(cls, e.target.checked);

try {
  const e = q.get("e"), k = q.get("k");
  if (e && SAFE.test(e)) {
    const rec = await getJSON(`/8192/${e}/tokens.json`);
    document.title = `${rec.title} / Read the tokens`;
    $("title").textContent = rec.title || e;
    $("open").href = `/8192/${e}/`;
    $("stat").innerHTML = "";
    $("stat").append(Object.assign(document.createElement("b"), { textContent: fmt(rec.own) }),
      ` of ${fmt(rec.budget)} tokens` + (rec.inherited ? `, plus ${fmt(rec.inherited)} from the kit (${rec.uses.join(", ")})` : "") +
      `. Counted with ${rec.counter}, under rules v${rec.rules}.`);
    const files = [...rec.files].sort((a, b) => (b.path === "index.html") - (a.path === "index.html"));
    const items = files.map(f => ({ label: `${f.path} (${fmt(f.tokens)})`, path: f.path, url: `/8192/${e}/${f.path}`, lengths: f.lengths }));
    for (const name of rec.introduces) {
      const t = await getJSON(`/8192/kit/${name}.tokens.json`);
      items.push({ label: `kit/${name}.js (banked here)`, kit: true, path: `${name}.js`, url: `/8192/kit/${name}.js`, lengths: t.lengths });
    }
    tabs(items, show);
  } else if (k && SAFE.test(k)) {
    const [kit, t] = await Promise.all([getJSON("/8192/kit/kit.json"), getJSON(`/8192/kit/${k}.tokens.json`)]);
    const m = kit[k];
    $("title").textContent = `kit/${k}`;
    $("open").href = `/8192/${m.paid_by}/`;
    $("open").textContent = `Banked by ${m.paid_by}`;
    $("stat").textContent = `${fmt(m.tokens)} tokens. Cost ${fmt(m.cost)}${m.from ? `, as a change to ${m.from}` : ""}.`;
    tabs([{ label: `${k}.js`, path: `${k}.js`, url: `/8192/kit/${k}.js`, lengths: t.lengths }], show);
  } else {
    $("title").textContent = "Nothing to view";
    $("note").textContent = "Open this from an edition on the 8192 Tokens page.";
  }
} catch (err) {
  $("title").textContent = "Couldn't load that";
  $("note").textContent = String(err.message || err);
}
