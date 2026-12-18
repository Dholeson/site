// 8192 Tokens hub: renders editions.json and kit/kit.json. Part of the shell.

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

function label(ed) {
  return ed.kind === "kit drop" ? `kit drop ${ed.id.slice(1, 3)}` : `#${ed.id.slice(0, 3)}`;
}

function meter(own, inherited, budget = BUDGET) {
  const pct = n => `${Math.min(100, (n / budget) * 100)}%`;
  return el("div", { className: "meter" },
    el("div", { className: "bar" },
      el("span", { className: "own", style: `width:${pct(own)}` }),
      inherited ? el("span", { className: "inh", style: `width:${pct(inherited)}`, title: "inherited from the kit" }) : null),
    el("b", { textContent: fmt(own) }), ` / ${fmt(budget)}`,
    inherited ? ` · +${fmt(inherited)} inherited` : "");
}

function card(ed) {
  const href = `/8192/${ed.id}/`;
  return el("article", { className: "card" },
    el("span", { className: `no${ed.kind === "kit drop" ? " drop" : ""}`, textContent: label(ed) }),
    el("h3", { textContent: ed.title || ed.id }),
    el("p", { textContent: ed.blurb }),
    meter(ed.own, ed.inherited, ed.budget),
    el("div", { className: "links" },
      el("a", { className: "open", href, textContent: "open →" }),
      el("a", { href: `/8192/view?e=${encodeURIComponent(ed.id)}`, textContent: "view the tokens" })));
}

const [editions, kit] = await Promise.all([get("/8192/editions.json"), get("/8192/kit/kit.json")]);
const eds = (editions || []).slice().reverse();
const mods = Object.entries(kit || {});

document.getElementById("f-editions").textContent = fmt(eds.filter(e => e.kind === "edition").length);
document.getElementById("f-tokens").textContent = fmt(eds.reduce((a, e) => a + e.own, 0));
document.getElementById("f-left").textContent = eds.length ? fmt(eds.reduce((a, e) => a + (e.budget - e.own), 0)) : "—";
document.getElementById("f-kit").textContent = fmt(mods.length);

const grid = document.getElementById("editions");
if (eds.length) grid.append(...eds.map(card));
else grid.replaceWith(el("div", { className: "empty" }, el("b", { textContent: "#001" }), "is being planned."));

const kitList = document.getElementById("kit-list");
if (mods.length) {
  kitList.append(el("table", { className: "kit" },
    el("thead", {}, el("tr", {}, ...["module", "tokens", "banked by", "cost"].map(h => el("th", { textContent: h })))),
    el("tbody", {}, ...mods.map(([name, m]) => el("tr", {},
      el("td", {}, el("a", { href: `/8192/view?k=${encodeURIComponent(name)}`, textContent: name })),
      el("td", { textContent: fmt(m.tokens) }),
      el("td", {}, el("a", { href: `/8192/${m.paid_by}/`, textContent: m.paid_by })),
      el("td", { textContent: m.from ? `${fmt(m.cost)} (tweak of ${m.from})` : fmt(m.cost) }))))));
} else {
  kitList.append(el("div", { className: "empty", textContent: "Empty. The first edition that builds something reusable starts it." }));
}
