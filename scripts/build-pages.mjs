// Writes the homepage, one page per project (work/<id>.html) and sitemap.xml
// from data/work.js and 8192/editions.json.
//
//   npm run build:pages          write them
//   npm run build:pages -- check exit 1 if any is out of date
//
// The pages are plain HTML with no script, so they work without JavaScript
// and every project has its own title and link preview.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://dhole.dev";

export const esc = s => String(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Body text: escaped, with [label](url) turned into a link.
export function text(s) {
  let out = "", last = 0;
  for (const m of String(s).matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    out += esc(s.slice(last, m.index)) + `<a href="${esc(m[2])}">${esc(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(String(s).slice(last));
}

const fmt = n => n.toLocaleString("en-US");

function head({ title, description, path, ogImage = "/assets/brand/og.png" }) {
  const url = ORIGIN + path;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/assets/brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/base.css">
<link rel="stylesheet" href="/assets/site.css">
<meta property="og:type" content="website">
<meta property="og:site_name" content="dhole.dev">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(ORIGIN + ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
</head>`;
}

export function footer(profile) {
  const links = [
    `<a href="/">dhole.dev</a>`,
    `<a href="/8192/">8192 Tokens</a>`,
    `<a href="https://store.dhole.dev">Store</a>`,
    profile.github && `<a href="${esc(profile.github)}">GitHub</a>`
  ].filter(Boolean);
  return `<footer class="endline">${links.join("\n")}</footer>`;
}

function contact(profile) {
  const links = [
    profile.email && [`mailto:${profile.email}`, profile.email],
    profile.linkedin && [profile.linkedin, "LinkedIn"],
    profile.github && [profile.github, "GitHub"],
    profile.resume && [profile.resume, "Résumé"]
  ].filter(Boolean);
  return links.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("\n");
}

function seeCell(w) {
  if (w.see) return `<a href="${esc(w.see.href)}">${esc(w.see.label)}</a>`;
  return `<span class="quiet">${esc(w.access || "")}</span>`;
}

export function renderHome({ profile, work, editions }) {
  const heading = profile.name || profile.domain;
  const rows = work.map(w => `<li class="row">
<a class="row-title" href="/work/${esc(w.id)}">${esc(w.title)}</a>
<p class="row-line">${esc(w.line)}</p>
<p class="row-see">${seeCell(w)}</p>
</li>`).join("\n");

  const eds = editions.filter(e => e.kind === "edition" || e.kind === "kit drop");
  const edRows = eds.map(e => `<li class="row">
<a class="row-title" href="/8192/${esc(e.id)}/">${esc(e.title || e.id)}</a>
<p class="row-line">${esc(e.blurb)}</p>
<p class="row-see num"><a href="/8192/view?e=${encodeURIComponent(e.id)}">${fmt(e.own)} tokens</a></p>
</li>`).join("\n");

  return `${head({
    title: heading,
    description: "Software I make in my spare time, from a dog show calendar to small browser games, with a page on how each one was built.",
    path: "/"
  })}
<body>
<div class="frame">
<header class="intro">
<h1>${esc(heading)}</h1>
<p class="lede">${text(profile.intro)}</p>
<p class="contact">${contact(profile)}</p>
</header>
<main>
<section class="index" id="projects" aria-labelledby="projects-h">
<h2 id="projects-h">Projects</h2>
<ul class="rows">
${rows}
</ul>
</section>
<section class="index" id="8192" aria-labelledby="t8192-h">
<h2 id="t8192-h">8192 Tokens</h2>
<p class="index-note">A series of small things for the browser, each one shipped in 8,192 tokens of code or fewer. Every edition shows its count and lets you read the tokens. <a href="/8192/">The series, its rules and its kit</a>.</p>
<ul class="rows">
${edRows || `<li class="row"><p class="row-line quiet">The first edition is on its way.</p></li>`}
</ul>
</section>
</main>
${footer(profile)}
</div>
</body>
</html>
`;
}

function facts(w) {
  const rows = [
    ["Role", w.role],
    ["For", w.users],
    ["Status", w.status],
    ["Type", `${w.kind}, ${w.year}`],
    ["Built with", (w.tags || []).join(", ")]
  ].filter(([, v]) => v);
  return `<dl class="facts">
${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("\n")}
</dl>`;
}

function section(heading, html) {
  return html ? `<section>
<h2>${esc(heading)}</h2>
${html}
</section>` : "";
}

const paras = list => list.map(p => `<p>${text(p)}</p>`).join("\n");

export function renderWork(w, { profile, work }) {
  const i = work.indexOf(w);
  const prev = work[(i - 1 + work.length) % work.length];
  const next = work[(i + 1) % work.length];
  const actions = [
    w.see && `<a class="button" href="${esc(w.see.href)}">${esc(w.see.label)}</a>`,
    ...(w.links || []).map(l => `<a href="${esc(l.href)}">${esc(l.label)}</a>`)
  ].filter(Boolean);

  const lead = w.image ? `<figure class="lead-shot">
<img src="${esc(w.image)}" width="${w.imageW}" height="${w.imageH}" alt="${esc(w.imageAlt || "")}">
</figure>` : "";

  const shots = w.shots && w.shots.length ? `<div class="shots">
${w.shots.map(s => `<figure>
<img src="${esc(s.src)}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}" loading="lazy">
<figcaption>${esc(s.caption)}</figcaption>
</figure>`).join("\n")}
</div>` : "";

  const decisions = w.decisions && w.decisions.length
    ? w.decisions.map(d => `<h3>${esc(d.title)}</h3>\n<p>${text(d.body)}</p>`).join("\n") : "";

  const extra = (w.sections || []).map(s =>
    section(s.heading, paras(s.body || []) + (s.code ? `\n<pre><code>${esc(s.code)}</code></pre>` : ""))).join("\n");

  return `${head({ title: `${w.title} / dhole.dev`, description: w.pitch, path: `/work/${w.id}` })}
<body>
<div class="frame">
<nav class="topline" aria-label="Site"><a class="home" href="/">dhole.dev</a><a href="/#projects">All projects</a></nav>
<main class="work">
<header class="work-head">
<h1>${esc(w.title)}</h1>
<p class="lede">${text(w.pitch)}</p>
${actions.length ? `<p class="actions">${actions.join("\n")}</p>` : ""}
</header>
${lead}
<div class="work-grid">
<aside>
${facts(w)}
</aside>
<div class="work-body">
${section("The problem", w.problem && `<p>${text(w.problem)}</p>`)}
${section("What I built", w.shipped && w.shipped.length && `<ul>\n${w.shipped.map(s => `<li>${text(s)}</li>`).join("\n")}\n</ul>`)}
${section("Decisions", decisions)}
${shots ? section("More screenshots", shots) : ""}
${extra}
${section("Where it stands", w.outcome && `<p>${text(w.outcome)}</p>`)}
${section("Next", w.next && `<p>${text(w.next)}</p>`)}
${w.note ? `<p class="note">${text(w.note)}</p>` : ""}
</div>
</div>
</main>
<nav class="pager" aria-label="More projects">
<a href="/work/${esc(prev.id)}"><span class="quiet">Previous</span> ${esc(prev.title)}</a>
<a href="/work/${esc(next.id)}"><span class="quiet">Next</span> ${esc(next.title)}</a>
</nav>
${footer(profile)}
</div>
</body>
</html>
`.replace(/\n{3,}/g, "\n\n");
}

export function renderSitemap({ work, editions }) {
  const paths = [
    "/",
    ...work.map(w => `/work/${w.id}`),
    "/projects/controller-tester",
    "/projects/chiptune",
    "/projects/discover-cleaner-demo/",
    "/8192/",
    ...editions.map(e => `/8192/${e.id}/`)
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(p => `  <url><loc>${esc(ORIGIN + p)}</loc></url>`).join("\n")}
</urlset>
`;
}

// Every generated file, as { path relative to the repo: contents }.
export async function build(root = ROOT) {
  const { profile, work } = await import(pathToFileURL(join(root, "data/work.js")).href);
  const editionsFile = join(root, "8192/editions.json");
  const editions = existsSync(editionsFile) ? JSON.parse(readFileSync(editionsFile, "utf8")) : [];
  const files = {
    "index.html": renderHome({ profile, work, editions }),
    "sitemap.xml": renderSitemap({ work, editions })
  };
  for (const w of work) files[`work/${w.id}.html`] = renderWork(w, { profile, work });
  return files;
}

// Generated files that are missing or differ, plus stale work pages.
export async function stale(root = ROOT) {
  const files = await build(root);
  const out = Object.entries(files)
    .filter(([p, body]) => !existsSync(join(root, p)) || readFileSync(join(root, p), "utf8") !== body)
    .map(([p]) => p);
  const dir = join(root, "work");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) if (!files[`work/${f}`]) out.push(`work/${f} (no longer in data/work.js)`);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "check") {
    const s = await stale();
    if (s.length) {
      console.error(`Out of date, run npm run build:pages:\n  ${s.join("\n  ")}`);
      process.exit(1);
    }
    console.log("Generated pages are current.");
  } else {
    const files = await build();
    mkdirSync(join(ROOT, "work"), { recursive: true });
    for (const f of readdirSync(join(ROOT, "work"))) {
      if (!files[`work/${f}`]) unlinkSync(join(ROOT, "work", f));
    }
    for (const [p, body] of Object.entries(files)) writeFileSync(join(ROOT, p), body);
    console.log(`Wrote ${Object.keys(files).length} files.`);
  }
}
