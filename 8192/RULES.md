# 8192 Tokens — rules

Rules version: 6

One small, interesting thing per edition, built for the browser, in at most
**8,192 tokens** of source. These rules are the source of truth for the series;
the hub links here and `scripts/8192.mjs` enforces what can be enforced.

**The rules are meant to change.** When an edition teaches us something (a loophole,
a rule that costs more than it's worth, a better way to count), amend this file:
bump the version, add a line to the changelog at the bottom saying what changed
and which edition prompted it. Every sealed edition records the rules version it
was built under (or last patched under) and is judged by that version forever.
A rule change never reopens or re-counts a shipped edition.

## The budget

- **The shipped files are what count**, not the tokens spent making them.
  Retries, planning and conversation are free.
- **Everything in the edition's folder counts**: HTML, JS, CSS, SVG, any text.
  Only text files are allowed; images, audio and fonts have to be made in code.
- **Counted with `o200k_base`** (the `gpt-tokenizer` package), the same way every
  time. Claude's own tokenizer can't be run offline; consistency matters more
  than which ruler.
- **8,192 is a ceiling, not a target.** A tight 3k edition is a flex.

## Data is free, code is paid

An edition may read same-origin data at runtime from `8192/data/<edition>/`:
JSON or plain text that the app *consumes*, like a journal's pages or a
game's mission list. Data sits outside every budget and may grow after
sealing, the way a journal app doesn't cost more per page. Anything that
*runs* is code and counts: the edition's own logic, and any server code,
which belongs in the kit like any other module. An edition must still work
when its data is missing or fails to load.

## Stubs: plan for the future

A sealed edition never changes, so if it should one day talk to something that
doesn't exist yet (a world leaderboard, shared rooms, a feed), build the
**stub** now: call a same-origin endpoint with a written contract and fall
back gracefully when it isn't there. The contract (URL, method, JSON shape)
goes in a comment in the edition and in its PR. When a later edition or kit
drop ships the server side honouring that contract, the older edition lights
up without being touched. The stub's client code counts like any code; what
the endpoint later returns is data.

## Sequels

An edition can be built again as a new edition: `037-spite` is #037, a
sequel of #001. The old one stays sealed and playable as it shipped; the hub
lists the sequel as "#037 + #001" and marks it as the newest version.

A sequel is counted in full, honestly, but its budget grows with its line:
**8,192 × the number of editions in the line**, itself included. #037 + #001
gets 16,384; a third iteration gets 24,576. Unused room carries forward by
construction: if #001 shipped at 6,600, #037 has 9,784 more than #001 used.
The badge shows the line and its total, e.g. "#037 + #001 · 14,210 / 16,384".
Reuse through the kit still works as usual.

## The shell (free)

The hub, the token viewer, the badge bar (`/8192/shell.js`) and their styles
sit outside the budget. The shell is navigation and framing only. Anything that
makes an edition look or behave like itself is the edition's own cost.

## The kit (reuse)

The kit is a free dev kit that grows out of the editions: `8192/kit/`.

- **Build the edition first, bank second.** Each edition has to be interesting
  on its own. When it produces something reusable, put that piece in the kit
  as `kit/<name>@<n>.js` instead of in the edition's folder.
- **Whoever banks it pays for it.** A new kit module counts against the
  edition that introduces it, in full. Nothing enters the kit outside an
  edition's budget.
- **Using it later is free.** An edition that imports a kit module someone
  else banked pays only for its own `import` line. The badge shows those
  tokens as *inherited*.
- **Tweaking is a new version, and you pay for the tweak.** `name@2` made
  from `name@1` costs only the tokens on lines `name@1` doesn't have.
- **Kit modules are standalone.** They don't know which editions use them,
  and they import only other kit modules, by relative path (`./name@n.js`),
  with no DOM at load time, so they run in Node as well as the browser.
  Editions import them as `/8192/kit/name@n.js`.

## Immutability

- **The newest edition has a grace period.** Until the next one ships, it can
  be patched in place and sealed again. The patched version is counted in
  full and has to fit the budget. It keeps its original date and records
  when it was patched, and saves made by the earlier version must still work.
  Browsers keep scripts for hours but not pages, so a patch that changes a
  script has to load it under a new address (`app.js?v=2`). Otherwise the new
  page runs the old script.
  Editions and kit drops each have their own newest one.
- **After that, a sealed edition never changes.** `tokens.json` records a
  SHA-256 per file and `npm test` fails if anything moves without a new seal.
  Found a bug? Ship it fixed in a later edition, or bank the fix as a new kit
  version.
- **A banked kit module never changes** either, because other editions run on
  it. The one exception is a module banked by the edition in its grace period,
  for as long as nothing else uses it.

`seal` enforces all of this: it refuses to seal an edition again once a newer
one is sealed, or if the patch changes a module something else runs on.

## Editions talking to each other

Editions share one origin, so they can see each other. An edition may
**read** another edition's localStorage save and data folder, and may
publish a contract for others to feed it through data (#002's
`buddy.json`), but it **never writes** another edition's save. A sealed
edition can be hooked up later by adding data next to it, never by
touching its files.

## Companions

One edition at a time may be the **companion**: the shell loads one of its
scripts on every 8192 page, once the visitor has started it. The shell's
part is a single guarded `import()`; everything the companion does is in
its own folder and counts against its own budget. On other editions' pages
it must stay out of the way: taps pass through it, it sits clear of the
badge bar, and it adds nothing to the page but its own shadow-rooted element. #002 Familiar is
the companion.

An edition with controls along the bottom may move the companion up with CSS
on its host element (the `body > div` without `data-8192-shell`), so it
doesn't stand on the buttons. Move it, don't hide it.

## Editions and kit drops

- **Editions** are `8192/001-slug/`, numbered, not dated. Numbers are the
  cadence; skipping a day breaks nothing.
- **Kit drops** are `8192/k01-slug/`: on slow days, a proof of concept for
  something useful later. Same budget, same rules, and it still has to be
  something you can open and poke at in a browser.

## Shipping one

1. One `index.html` per folder, with a `<title>` and a
   `<meta name="description">` (the hub reads both).
2. No inline `<script>`: the site's CSP blocks it. Load a `.js` file.
   Nothing off-site either: no CDNs, no fonts fetched.
3. Add `<script src="/8192/shell.js" defer></script>` for the badge bar
   (back to the hub, token count, "view the tokens"). It counts, like
   everything else in the folder; it's about 15 tokens.
4. `node scripts/8192.mjs count 8192/001-slug` while building.
5. `node scripts/8192.mjs seal 8192/001-slug` when done (and again after a
   patch in its grace period). Sealing writes the
   edition's `tokens.json`, banks any new kit modules into `kit/kit.json`
   and rebuilds `8192/editions.json`. It refuses anything over budget.
6. `npm test`, then commit.

## Changelog

- **v1** (2026-12-17): the original rules.
- **v2** (2026-12-18): kit modules import each other by relative path and
  touch no DOM at load, so they run in Node. #001 Spite tuned its bot by
  simulating thousands of games in Node against its own kit modules.
  Also: data is free, code is paid (`8192/data/`). #001 Spite's mission pool
  is data, so new missions can be added without resealing.
  Also: stubs (contracts for servers that don't exist yet; #001's world
  board) and sequels (a new edition rebuilds an old one, both stay playable;
  a line's budget is 8,192 per edition in it, so unused room carries forward).
- **v3** (2026-12-20): editions may read each other's saves and data, never
  write them; companions (the shell loads one edition's script on every
  page, paid for by that edition). #002 Familiar reads Spite's save through
  `001-spite/buddy.json` and follows you around the site.
- **v4** (2026-12-24): an edition may move the companion clear of its own
  bottom controls. On a phone, #002 Familiar follows your thumb, so in #003
  Sand it stood on whichever button you were reaching for.
- **v5** (2026-12-25): a grace period. The newest edition can be patched and
  sealed again until the next one ships. #004 Freecell was merged a few
  minutes before its player thought of one more thing it should do.
- **v6** (2026-12-26): a patched script gets a new `?v=`. #004 Freecell's
  third patch removed a button that the previous script, still in browsers'
  caches, went looking for, and the board came up empty.
