// 8192 Tokens hub: lists editions.json and kit/kit.json. Part of the shell.

const BUDGET = 8192;
const fmt = n => n.toLocaleString("en-US");
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(k => k != null));
  return e;
};

const get = async url => {
  try { const r = await fetch(url, { cache: "no-cache" }); return r.ok ? r.json() : null; }
  catch { return null; }
};

const number = ed => ed.kind === "kit drop" ? `Kit drop ${ed.id.slice(1, 3)}` : `#${ed.id.slice(0, 3)}`;
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

function meter(ed) {
  const budget = ed.budget || BUDGET;
  const bar = el("span", { className: "meter" }, el("span", { className: "own" }));
  bar.firstChild.style.width = `${Math.min(100, (ed.own / budget) * 100)}%`;
  if (ed.inherited) {
    const inh = el("span", { className: "inh" });
    inh.style.width = `${Math.min(100, (ed.inherited / budget) * 100)}%`;
    bar.append(inh);
  }
  return el("p", { className: "count num" }, bar,
    `${fmt(ed.own)} of ${fmt(budget)}`,
    ed.inherited ? `, plus ${fmt(ed.inherited)} from the kit` : "");
}

function row(ed) {
  const title = (ed.title || ed.id).replace(/^#\d+\s+/, "");
  return el("li", { className: "ed" },
    el("p", { className: "ed-no num", textContent: number(ed) }),
    el("div", {},
      el("h3", {}, el("a", { href: `/8192/${ed.id}/`, textContent: title })),
      el("p", { textContent: ed.blurb }),
      meter(ed),
      el("p", { className: "ed-links" },
        el("a", { href: `/8192/${ed.id}/`, textContent: "Play it" }),
        el("a", { href: `/8192/view?e=${encodeURIComponent(ed.id)}`, textContent: "Read the tokens" }))));
}

const [editions, kit] = await Promise.all([get("/8192/editions.json"), get("/8192/kit/kit.json")]);
const eds = (editions || []).slice().reverse();
const mods = Object.entries(kit || {});
const shipped = eds.filter(e => e.kind === "edition").length;

document.getElementById("facts").textContent = eds.length
  ? `${plural(shipped, "edition", "editions")} so far, ${fmt(eds.reduce((a, e) => a + e.own, 0))} tokens shipped, ${plural(mods.length, "module", "modules")} in the kit.`
  : "";

const list = document.getElementById("editions");
if (eds.length) list.append(...eds.map(row));
else list.replaceWith(el("p", { className: "part-note", textContent: "Nothing shipped yet. #001 is being planned." }));

const kitList = document.getElementById("kit-list");
if (mods.length) {
  kitList.append(el("table", { className: "kit" },
    el("thead", {}, el("tr", {}, ...["Module", "Tokens", "Banked by", "Cost"].map(h => el("th", { scope: "col", textContent: h })))),
    el("tbody", {}, ...mods.map(([name, m]) => el("tr", {},
      el("td", {}, el("a", { href: `/8192/view?k=${encodeURIComponent(name)}`, textContent: name })),
      el("td", { className: "num", textContent: fmt(m.tokens) }),
      el("td", {}, el("a", { href: `/8192/${m.paid_by}/`, textContent: m.paid_by })),
      el("td", { className: "num", textContent: m.from ? `${fmt(m.cost)} (change to ${m.from})` : fmt(m.cost) }))))));
} else {
  kitList.append(el("p", { className: "part-note", textContent: "Empty. The first edition that builds something reusable starts it." }));
}
