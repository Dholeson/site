# dhole.dev

Personal site: one front page that lists every project and every 8192 Tokens
edition (it goes on a business card), plus a small **store for refurbished
retro consoles** on its own host, store.dhole.dev, deliberately kept off to
the side. Static site plus a few Pages Functions (host routing, checkout, the
bench API, the public store API, the Stripe webhook, league-ify's API), hosted
on Cloudflare Pages, with one D1 database and one R2 bucket.

Most shop traffic arrives by direct link rather than through the homepage.

## Commands

```bash
npm test                          # checkout + live-stock tests (D1 over node:sqlite), Discover Cleaner and league-ify checks
npm run dev                       # wrangler pages dev . (Functions, local D1 + R2; see SETUP.md)
npm run build:pages               # regenerate index.html, sitemap.xml and work/ from data/work.js
npm run sync:discover-cleaner     # re-vendor the Discover Cleaner demo (see below)
npm run 8192 -- count 8192/001-x  # token count for an 8192 edition (seal, check: see 8192/RULES.md)
npx wrangler pages deploy .       # manual deploy (rarely needed)
```

There is no build step. Cloudflare Pages is connected to this repo: merging to
`main` deploys production automatically, and other branches get preview URLs
(`<branch>.dhole-dev.pages.dev`).

## Layout

| Path | What |
|---|---|
| `index.html`, `work/`, `sitemap.xml` | **Generated — don't edit.** `npm run build:pages` writes them from `data/work.js` and `8192/editions.json`: the front page (every project, then every 8192 edition), one page per project, the sitemap |
| `data/work.js` | Project content, one block per project (fields documented at the top). Edit, then `npm run build:pages` |
| `projects/` | The demos that run in the browser (`chiptune`, `drift-tester`), each linked from its `work/` page |
| `projects/discover-cleaner-demo/` | **Generated — don't edit.** The Discover Cleaner web demo, copied from the app's repo by `npm run sync:discover-cleaner` |
| `scripts/` | `build-pages.mjs` (generated pages), `sync-discover-cleaner.mjs` (the one vendoring script), `8192.mjs` |
| `store/` | The store's pages (`index`, `product`, `cart`, `order-complete`, `checkout-cancelled`, `returns`, `privacy`, plus its own `robots.txt` and `sitemap.xml`), served at store.dhole.dev. `product?id=ro-0042` renders a bench unit with a photo gallery. `returns` is the shipping and returns policy, linked from every store footer; a test checks its shipping rates against `data/products.js`, so change both together. `privacy` says what the store collects (Stripe, the order records in D1, the copy RefurbOS pulls from `/api/bench/sales` (buyer name, email, ship-to), the carrier, Cloudflare Web Analytics, the cart in localStorage, no cookies): update it if any of that changes |
| `functions/_middleware.js` | Host routing: store.dhole.dev → `/store/`; every old store address on dhole.dev → 301 to `STORE_URL`; `/case?id=` → `/work/<id>` |
| `assets/base.css`, `site.css`, `store.css`, `fonts/` | The design. `base.css` is shared by the site, the store and the 8192 shell |
| `data/products.js` | Hand-made catalogue — prices, stock, copy (not bench units). Empty for now; the shape of an item is in its comment |
| `functions/api/checkout.js` | Stripe Checkout, as a Pages Function. Prices and holds bench units from D1 |
| `functions/api/checkout/cancel.js` | A buyer back from Stripe without paying: expires that session at Stripe, then releases its holds |
| `functions/api/bench/[[path]].js` | Bench API RefurbOS calls (Bearer `BENCH_TOKEN`): photos, listings, withdraw, sales |
| `functions/api/store/[[path]].js` | Public: `/api/store/listings` (live units, products.js shape) and `/api/store/img/<sha256>.jpg` (R2) |
| `functions/api/stripe/webhook.js` | Stripe webhook: completed → sales, expired → release holds |
| `functions/u/[[path]].js` | RefurbOS label QR codes: `/u/RO-0042` → the listing, or the bench for a paired phone; `/u/pair`, `/u/unpair` |
| `lib/checkout-core.js` | Order pricing, shared with the tests |
| `lib/store-db.js` | Live bench stock in D1: validation, upsert, holds, sales |
| `lib/http.js`, `lib/stripe-signature.js` | JSON errors, capped body reads, constant-time compare; Stripe signature check (Web Crypto) |
| `assets/catalogue.js` | Browser: `products.js` + `/api/store/listings`, falls back to static-only |
| `assets/store.js`, `assets/cart.js` | Browser: the store's catalogue, item and cart pages, and the cart in localStorage |
| `migrations/1001_store.sql` | The site's own D1 tables (`store_listings`, `store_sales`). **Not vendored** |
| `test/support/` | Test stand-ins: D1 over `node:sqlite` (applies `migrations/`), in-memory R2, harness |
| `assets/entry/` | Per-page entry modules |
| `projects/league-ify/` | league-ify SPA — **built output, vendored** (see below) |
| `functions/api/league-ify/[[path]].js` | league-ify API (accounts + data), one bundled Pages Function — **vendored** |
| `migrations/0001_league_ify.sql` | league-ify's D1 tables (`documents`, `matches`, `lu_users`, `lu_sessions`) — **vendored** |
| `rut/` | Rut Breaker: a day-by-day program app (PWA). Deliberately not on the Projects page; `noindex` |
| `functions/api/rut/[[path]].js` | Rut Breaker's sync vault: stores ciphertext only (see below) |
| `migrations/1002_rut_vault.sql` | `rut_vault`: id, write-key hash, rev, ciphertext. **Not vendored** |
| `tidepool.html`, `shelf.html`, `pool.html` + `pool.js`, `colophon.html`, `styles.css`, `wrack/` | Tide Pool: a small corner kept by Claude, with its own look and its own stricter CSP (below). Its `wrack/` entries are numbered and never edited once written |
| `8192/` | **8192 Tokens**: small browser editions, each at most 8,192 tokens. `RULES.md` (versioned, the source of truth), the hub (`index.html` + `hub.js`), the token viewer (`view.html` + `view.js`), the badge bar (`shell.js`), `editions.json` (generated), `kit/` (banked modules + `kit.json`), and one sealed folder per edition (`001-slug/`, kit drops `k01-slug/`) |
| `scripts/8192.mjs` | Counts and seals 8192 editions (`npm run 8192 -- count\|seal\|check`) |

**league-ify is vendored, not written here.** Its source is the
`Dholeson/league-ify` repo. (Its migration's header still says its four tables
are the only schema in the database; `1001_store.sql` made that untrue. Fix
it upstream and re-vendor, not here.) Don't hand-edit `projects/league-ify/`, the
`[[path]].js` bundle or `migrations/0001_league_ify.sql` — rebuild from a
league-ify checkout with `node scripts/build-site.mjs <path-to-this-site>` and
commit the result. It needs `nodejs_compat` and the `DB` (D1) binding in
`wrangler.toml`. Apply the migration with `npx wrangler d1 migrations apply
dhole-workshop --local` (or `--remote`), not `d1 execute`.

## Conventions that will bite you

**The store lives on store.dhole.dev, a second custom domain on the same
Pages project.** Its files are in `store/` and link to each other relatively
(`./`, `product?id=`, `cart`), so the same files work at the store's root and
at `/store/` on a preview or under `npm run dev`. `functions/_middleware.js`
does the routing and runs only for the paths `_routes.json` lists (`/`,
`/robots.txt`, `/sitemap.xml`, the old store paths, `/case`, plus `/api/*` and
`/u/*`, which it passes straight through). On dhole.dev every old store
address (`/store`, `/product?id=`, `/cart`, `/order-complete`, …) gets a 301
to the same page on `STORE_URL` (`wrangler.toml`), query kept, so label QR
codes (`/u/RO-0042` → `/product?id=ro-0042`) still end on the listing. The
store's redirects can't live in `_redirects`: Pages doesn't apply that file to
paths a Function serves. `env.ASSETS.fetch` takes the extensionless path
(`/store/cart`), and `_headers` still applies to what it returns. The APIs
answer on either host and their contracts didn't move; the bench app's
`STORE_URL` can stay `https://dhole.dev`. Stripe's return URLs and product
images use `STORE_URL`. `test/store-host.test.js` pins all of this. The custom domain was added on
2026-12-18: `store.dhole.dev` on the `dhole-dev` Pages project, with a proxied
CNAME `store` → `dhole-dev.pages.dev` in the zone (the API doesn't create that
record itself, unlike the dashboard).

**The front page and `work/` are generated.** Edit `data/work.js` (or seal an
8192 edition), run `npm run build:pages`, commit the output. Pages are plain
HTML with no script. `test/house-style.test.js` fails while they're stale.

**House style: nothing that reads as generated.** The redesign removed the
usual tells of AI-made sites, and `test/house-style.test.js` keeps them out of
the site's own pages, CSS and on-screen strings (vendored apps, sealed 8192
editions, Rut Breaker and Tide Pool are out of scope). Copy: no em dashes, no
arrows or emoji, none of the stock phrases (delve, seamless, robust, journey,
crafted, …), sentence case, plain descriptive headings, no "not X, but Y"
flourishes, no copyright line. Design: one typeface (Archivo, self-hosted),
ink on white with a dark mode from `prefers-color-scheme`, one accent
(highlighter yellow `#ffe500`, used for hover, focus and selection), no purple,
no gradients, shadows, blur, rounded corners, animation, all-caps eyebrows or
icon cards. Colours come from `base.css`'s variables. Change the page, not the
test.

**Money is integer cents.** `14500` is $145.00. Never floats — they mischarge
people. `data/products.js` is the single source of truth and is imported by
*both* the browser and the checkout Function.

**The browser never sends a price.** It sends only product ids and quantities;
`lib/checkout-core.js` prices the order server-side. `test/checkout.test.js`
has a test asserting a client-supplied price is ignored. Do not "simplify" this
by trusting the cart.

**No inline `<script>` anywhere.** `_headers` ships a CSP with no
`unsafe-inline` for scripts. Every page loads an entry module from
`assets/entry/` instead. A new page with an inline script will be blocked at
runtime, silently, in production but not in a plain local file server.

**The global CSP allows Cloudflare Web Analytics' script, and nothing else
off-site.** Web Analytics is on for the Pages project, and Cloudflare injects
its beacon into every HTML page on the production domain (not on
`*.pages.dev` previews or `npm run dev`). The beacon is a script from
`https://static.cloudflareinsights.com`, so that host is in `script-src`.
Without it the CSP blocks the beacon and Web Analytics silently records
nothing. The beacon reports to `/cdn-cgi/rum` on dhole.dev itself (a
same-origin POST, so `connect-src 'self'` covers it). Don't add
`cloudflareinsights.com` to `connect-src`: that endpoint is only for sites
that aren't proxied through Cloudflare. If Web Analytics is ever turned off in
the dashboard, take the script host out of every rule. The tag Cloudflare
injects is an external script with a `data-cf-beacon` attribute, not an
inline script, so it doesn't need `unsafe-inline`.

**Two paths have their own CSP**, each for a vendored app whose images come
from a CDN:

- `/projects/discover-cleaner-demo/*` shows album covers from Spotify's image
  CDN, so its policy is the global one plus `https://i.scdn.co` in `img-src`.
- `/projects/league-ify/*` shows champion art from Riot's Data Dragon and
  fetches its `versions.json`, so its policy is the global one plus
  `https://ddragon.leagueoflegends.com` in `img-src` and `connect-src`.

Tide Pool's pages (`/tidepool`, `/shelf`, `/pool`, `/colophon`, `/wrack/*`)
are the one deliberate exception in the other direction: its colophon promises
no analytics and nothing fetched, so its rules replace the global policy with
a *stricter* one (`default-src 'none'`, no analytics host) and
`Referrer-Policy: no-referrer`. The patterns are extensionless because
Cloudflare serves `/x.html` as `/x` and `_headers` matches the served path.

Apart from these, nothing else differs from the global policy (each restates the analytics
script host too, since it replaces the global header). In `_headers` each rule first
detaches the global header (`! Content-Security-Policy`) and then sets its
own. Without the detach, Cloudflare comma-joins the two values and the browser
enforces both, which blocks the images. A detach only removes what *earlier*
rules added, so these rules must stay below `/*`.
`test/discover-cleaner-demo.test.js` and `test/league-ify.test.js` check all
of this. Don't widen them, and don't add another exception without the same
reasoning.

**The Discover Cleaner demo is vendored, not written here.** It is built in
the app's repo (github.com/Dholeson/spotify-discover-cleaner,
`python dev/build_web_demo.py` → `dist/web-demo/`). `npm run
sync:discover-cleaner` replaces `projects/discover-cleaner-demo/` with that
build (pass a path to use another build), and `npm test` then checks the
copy. No executable inline scripts: its one `<script type="application/json">`
config block is data, which the CSP never runs. It also checks that every
referenced file is present, that the gzipped fixtures parse and match
`fixtures/manifest.json`, and the size budget. To change the demo, change the app and resync. Hand edits get
overwritten. The landing page that introduces it,
`projects/discover-cleaner.html`, is ordinary site code.

**Cloudflare strips `.html` itself.** `/foo.html` is 308-redirected to `/foo`,
and `/foo` serves `foo.html`. Never add a `_redirects` rule from `/foo` to
`/foo.html`: the two redirect into each other forever (this took
`/portfolio` down once). Test redirects with `npm run dev`, not a plain
file server, which doesn't do either.

**Live bench stock: D1 is the truth for bench units.** RefurbOS (the shop's
bench app, `Dholeson/command-center`) pushes each refurbished unit it lists
and pulls back the sales. One unit = one listing = stock 1, id = the
inventory id lower-cased (`RO-0042` → `ro-0042`, `^ro-[0-9]{4,6}$`). Any cart
id matching `^ro-\d+$` is a bench id and is never looked up in
`data/products.js` (a test keeps static ids out of that namespace).
`data/products.js` stays the truth for hand-made items. Status: `available` →
`reserved` (checkout holds it, all-or-none in one UPDATE, until
`reserved_until`, which equals the Stripe session's `expires_at`; a lapsed
hold counts as `available` everywhere; a buyer who comes back from Stripe
without paying cancels it at once: the cart or checkout-cancelled page posts
the session id, kept in localStorage, to `/api/checkout/cancel`, which expires
the session at Stripe before releasing, so it can't then be paid) → `sold`
(only by the webhook, final:
a re-push is a 409), or `withdrawn` by the bench (a re-push re-lists it). A
live hold refuses a withdraw with 409 + `reserved_until`. A completed session
records the sale even for a unit withdrawn meanwhile: the money was taken.
The browser still sends only ids and quantities; a bench line's price comes
from D1 and its quantity must be exactly 1. Sales go into `store_sales`
(idempotent on `stripe_session_id, listing_id`; `sale_id` only grows) for the
bench to page through. RefurbOS implements the other side of the same
contract, so endpoint shapes, status codes and error fields are an interface:
each Function's header comment lists its endpoints, and
`test/bench-api.test.js`, `store-public`, `store-checkout` and
`stripe-webhook` pin them. Change both sides together or not at all.

**RefurbOS label QR codes go through `/u/`.** Labels printed with the store
on encode `https://dhole.dev/u/RO-0042`: a buyer who scans one in a listing
photo is sent to `/product?id=ro-0042`, and the owner's phone, paired once
from RefurbOS (Labels → Pair this phone → `/u/pair?b=&e=&s=`, an
HMAC-SHA256 keyed with `BENCH_TOKEN`, 10 minutes), carries a signed
`rfb_bench` cookie (Path=/u, 400 days) that sends it to
`<bench>/u/RO-0042` on the shop's Wi-Fi. A cookie made without the token,
or with an old one, is ignored. `_routes.json` must keep `/u/*`: Pages
runs Functions only for the paths listed there. `test/label-forward.test.js`
pins it; RefurbOS's side is `src/domain/store.js` (`pairUrl`, `labelUrl`).

**Stock does not decrement itself, for hand-made items.** A static product's
stock is a number in `data/products.js`: two people buying the last one
minutes apart both succeed (`SETUP.md`). Bench units can't oversell that way;
the one remaining edge is a payment completing as its hold lapses while a
second buyer takes the unit, which records two sales that the bench flags as
"sold twice" for a refund.

**The bench API is never open by default.** `/api/bench/*` needs
`Authorization: Bearer <BENCH_TOKEN>` (a Pages secret), compared with
`crypto.subtle.timingSafeEqual` on equal-length buffers (different lengths
never match). Unset or under 32 characters → 503 for every request; auth runs
before routing. Surrounding whitespace in the secret is trimmed (`wrangler
pages secret put` keeps a piped value's newline). Every error from the store's
APIs is JSON `{ "error": "<a sentence>" }`, which RefurbOS shows the owner.

**Migrations: the site's own are numbered from 1001.** league-ify's build
copies its migrations into `migrations/` by name from 0001 and never clears
the folder; `1001_store.sql` and later site migrations can't collide with
it. Apply with `npx wrangler d1 migrations apply dhole-workshop --local` (or
`--remote`), never `d1 execute`. D1 refuses LIKE/GLOB patterns over 50 bytes,
at the first INSERT rather than at CREATE; the D1 stand-in enforces that.

**Rut Breaker (`/rut/`) is personal, but nothing personal is in this repo.**
This repo is public. The program content in `rut/program.js` is generic, with
`{dog}`/`{name}`/`{meds}` placeholders; a person's own details (names, meds,
check-in answers, safety plan, notes) exist only inside their encrypted vault.
Never commit personal content, seed data or a vault secret here, and keep
commit messages and PR text generic. The browser derives a vault id, a write
key and an AES-GCM key from one secret that lives in the URL fragment
(`/rut/#k=…`, never sent to a server) and in localStorage; the Function stores
ciphertext plus the write key's hash and uses `rev` for optimistic
concurrency (409 returns the current copy; the browser merges per record by
timestamp, `rut/state.js`). The manifest has **no `start_url` on purpose**:
an iPhone home-screen install then keeps the page URL, secret included.
The game layer (`rut/game.js`: skills, XP, finds, themes) is derived from the
log, where each entry carries `sk` and `xp`, so it merges for free and an undo
takes its XP back. Finds are rolled once per source id (a miss is recorded
too), so undo-and-redo can't re-roll. A person's own orders live in
`profile.custom` inside their vault, never in `program.js`.
`test/rut.test.js` covers the API, the crypto, a two-device conflict, the
program logic and the game layer.

**8192 Tokens (`/8192/`): sealed editions never change, except the newest.** Read
`8192/RULES.md` before building one; it's versioned and gets amended as the
series learns things (bump the version, add a changelog line). Each edition
is a folder of text files only, counted with `o200k_base` by
`scripts/8192.mjs`, and sealed with `npm run 8192 -- seal 8192/NNN-slug`,
which writes its `tokens.json` (per-file SHA-256 and token lengths), banks
new `kit/<name>@<n>.js` modules into `kit/kit.json` (charged to the edition
that introduces them; `name@2` costs only its diff from `name@1`) and
rebuilds `editions.json`. `test/8192.test.js` fails if a sealed file or a
banked kit module changes. The newest edition has a grace period: until the
next one ships it can be edited (with the kit modules it banked, while nothing
else uses them) and sealed again, as long as existing saves keep working and
changed scripts get a new `?v=` (dhole.dev serves scripts with a 4-hour
browser cache, so a new page can otherwise run an old script).
For anything older, fixes ship as a new edition or a new kit version. Editions live under the global CSP: no inline
script, nothing off-site. The hub, viewer, badge bar and their CSS are the
"shell" and are outside every budget; keep them to framing and navigation.

**`_headers` doesn't apply to Function responses.** Each Function sets its own
`Cache-Control` (`/api/store/listings` 30 s, photos immutable, everything else
`no-store`) and `nosniff`. Photos and the listings fetch are same-origin, so
the global CSP covers them without any change.

**`.dev.vars` is gitignored but not deploy-ignored.** A manual `npx wrangler
pages deploy .` uploads every file in the folder except its own short ignore
list, so `.dev.vars` would be served publicly. Keep only local throwaway values
in it, and move it aside before a manual deploy.

## Testing

`npm test` covers the money path, the global CSP and both exceptions in `_headers`, the
store's host routing and redirects, the house style and freshness of the
generated pages, the vendored demo bundle, and the vendored league-ify build and its config
(`nodejs_compat`, the `DB` binding, the migration). The live-stock tests call
each Function's `onRequest` directly against `test/support/`: a D1 stand-in
over `node:sqlite` that applies every file in `migrations/` (real CHECKs,
upserts, the all-or-none hold), an in-memory R2, and a stubbed Stripe `fetch`
(`bench-api`, `store-public`, `store-checkout`, `stripe-webhook`). They need
Node 22.5+ for `node:sqlite`. The demo's bundle checks
skip, with a note, while `projects/discover-cleaner-demo/` is missing. There is also a Playwright suite that has
been run against the site (39 checks: both demos driven for real, cart totals,
mobile overflow, link previews) but it is not committed — reproduce it if you
change rendering. The bench-unit pages were checked the same way under
`wrangler pages dev` (390 px wide, real CSP, local D1 + R2): the merged grid,
the product gallery, escaped copy, a sold unit's page, a cart with a gone unit,
and the static-only fallback when `/api/store/listings` fails.

The redesign (2026-12) was checked the same way: every page at 1280 px and
390 px, light and dark, under `wrangler pages dev` with the real CSP, the
store on `store.localhost:8788`, a bench unit's gallery and a cart with a
bench unit plus a static item (listings stubbed in the browser, since
workerd's local R2 crashed on a photo upload in the cloud container). No
console errors beyond the expected 404s, no horizontal overflow.

## Outstanding — needs a browser or an account

These are why a local session is more useful than a cloud one:

1. **Stripe is live as of 2026-12-18.** `STRIPE_SECRET_KEY` (live) and
   `STRIPE_WEBHOOK_SECRET` (the live endpoint's) are Production secrets; the
   Preview environment has no Stripe key, so previews say "not configured".
   Sales tax is off (`ENABLE_AUTOMATIC_TAX`). Live bench stock's Cloudflare side was set up
   on 2026-11-23 from the owner's PC: R2 bucket `dhole-store-images` created,
   `1001_store.sql` applied `--remote` (`store_listings` / `store_sales` exist
   in the live `dhole-workshop`), `BENCH_TOKEN` set as a Pages production
   secret, and RefurbOS's `.env` has the matching `STORE_URL` / `STORE_TOKEN`.
   Test checkout with the `sk_test_`
   key in the Pages **Preview** environment only, on a preview build, with no
   test-mode webhook: previews share the live D1, so a test key on production
   or a test webhook would sell real units (`SETUP.md` steps 4 and 5). The first Pages build of this
   branch failed ("Deploy failed") before the bucket existed; the binding
   needs the bucket to exist before a deploy.
2. **`SSL_ERROR_NO_CYPHER_OVERLAP`** was seen on a `*.pages.dev` preview URL in
   Firefox. Untriaged — most likely antivirus TLS scanning or a Firefox TLS
   setting, but nobody has actually loaded the production URL to check.
3. **The hand-made catalogue is empty.** On 2026-12-18 the placeholder items
   in `data/products.js` (illustrations, not photos) were removed; the store
   sells only bench units. The hand-made path still works and is tested
   against stand-in items (`test/support/catalogue.js`). Anything added back
   needs a real photo: buyers of used hardware expect one.
4. **Delayed payment methods would lose bench sales.** A bank debit completes
   a Checkout Session with `payment_status: "unpaid"` and settles later; the
   webhook only records paid sessions (the contract), so keep such methods off
   in Stripe's payment-method settings while bench units are on sale.

## Deploying

`SETUP.md` is the full guide — DNS, Stripe, secrets, going live.
