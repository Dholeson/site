// 8192 Tokens badge bar, for edition pages: back to the hub, the token count,
// and a link to read the tokens. Part of the shell, outside every budget; it
// lives in a shadow root so it can't touch, or be touched by, the edition.

const id = (location.pathname.match(/\/8192\/((?:\d{3}|k\d{2})-[a-z0-9-]+)/) || [])[1];
if (id) {
  const host = document.createElement("div");
  host.setAttribute("data-8192-shell", "");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host { all: initial; }
    nav { position: fixed; left: 8px; bottom: 8px; z-index: 2147483647;
      display: flex; align-items: center; gap: 10px; padding: 5px 9px;
      font: 12px/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      color: #141414; background: #fff; border: 1px solid #141414; }
    nav.min { opacity: .3; } nav.min:hover { opacity: 1; }
    a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
    a:hover, button:hover { background: #ffe500; }
    b { font-weight: 700; }
    button { all: unset; cursor: pointer; padding: 0 3px; }
  </style><nav><a href="/8192/">8192 Tokens</a><span id="n"></span><span id="c">unsealed</span>
    <a id="v" href="/8192/view?e=${id}">read the tokens</a><button id="m" title="Fade this bar" aria-label="Fade this bar">-</button></nav>`;
  const nav = root.querySelector("nav");
  root.getElementById("n").textContent = id.startsWith("k") ? `drop ${id.slice(1, 3)}` : `#${id.slice(0, 3)}`;
  root.getElementById("m").onclick = () => nav.classList.toggle("min");
  const mount = () => document.body.append(host);
  document.body ? mount() : addEventListener("DOMContentLoaded", mount);
  fetch(`/8192/${id}/tokens.json`, { cache: "no-cache" })
    .then(r => r.ok ? r.json() : null)
    .then(t => {
      const c = root.getElementById("c");
      if (!t) { root.getElementById("v").remove(); return; }
      c.textContent = "";
      const b = document.createElement("b");
      b.textContent = t.own.toLocaleString("en-US");
      c.append(b, ` / ${t.budget.toLocaleString("en-US")}` + (t.inherited ? ` +${t.inherited.toLocaleString("en-US")}` : ""));
    })
    .catch(() => {});
}

// The familiar (edition 002) follows you around once it has hatched. Its code
// is its own and counts against that edition (RULES v3, "Companions").
try {
  if (JSON.parse(localStorage.familiar || "{}").seed && !location.pathname.includes("/002-familiar")) import("/8192/002-familiar/follow.js").catch(() => {});
} catch {}
