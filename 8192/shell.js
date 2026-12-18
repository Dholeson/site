// 8192 Tokens badge bar, for edition pages: back to the hub, the token count,
// and a link to view the tokens. Part of the shell, outside every budget; it
// lives in a shadow root so it can't touch, or be touched by, the edition.

const id = (location.pathname.match(/\/8192\/((?:\d{3}|k\d{2})-[a-z0-9-]+)/) || [])[1];
if (id) {
  const host = document.createElement("div");
  host.setAttribute("data-8192-shell", "");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host { all: initial; }
    nav { position: fixed; left: 10px; bottom: 10px; z-index: 2147483647;
      display: flex; align-items: center; gap: 10px; padding: 6px 12px;
      font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: #98a1b3; background: rgba(11, 13, 18, .86); border: 1px solid #2a3040;
      border-radius: 999px; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      transition: opacity .2s; }
    nav.min { opacity: .35; } nav.min:hover { opacity: 1; }
    a { color: #a78bfa; text-decoration: none; } a:hover { color: #e6e9ef; }
    b { color: #e6e9ef; font-weight: 600; }
    button { all: unset; cursor: pointer; color: #6b7488; padding: 0 2px; }
    button:hover { color: #e6e9ef; }
  </style><nav><a href="/8192/">8192</a><span id="n"></span><span id="c">unsealed</span>
    <a id="v" href="/8192/view?e=${id}">tokens</a><button id="m" title="fade">–</button></nav>`;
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
