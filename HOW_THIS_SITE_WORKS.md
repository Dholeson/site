This site is static files plus a few serverless functions, hosted on
Cloudflare Pages.

To update it:
- Edit the files
- `npx wrangler pages deploy .`

No local server. No Apache. No FileZilla.

## What's on it

**The front page** (`index.html`) lists every project and every 8192 Tokens
edition, and each project has its own page under `work/`. All of that is
generated from `data/work.js` (and `8192/editions.json`) by
`npm run build:pages`; edit the data, run that, commit the result. `npm test`
fails if the generated pages are out of date.

**Demos** (`projects/`) are the things that run right in the browser.

One project is different. The **Discover Cleaner** demo
(`projects/discover-cleaner-demo/`) is a whole app built in its own repo and
copied in, not written here. To update it, rebuild it in the app repo, then
run `npm run sync:discover-cleaner` and `npm test`. Never edit the copy by
hand: the next sync overwrites it. It is also one of the few paths with a
different security policy. `_headers` lets it load album covers from Spotify's
image server (`https://i.scdn.co`), and every other page keeps the strict
default.

**8192 Tokens** (`8192/`) is a series of small browser editions, each held to
8,192 tokens. `8192/RULES.md` is the source of truth.

**The store** (`store/`, served at store.dhole.dev) reads `data/products.js`
for hand-made items: change a price or a stock count there and deploy.
Refurbished units come from the bench app instead, which pushes each one (copy,
price, real photos) to the site's database and pulls the sales back. See
"Live bench stock" in `SETUP.md`. `functions/_middleware.js` serves the store
on its own host and sends every old store address on dhole.dev there.

**House style.** `test/house-style.test.js` keeps out the things that make a
site look generated: em dashes and stock phrases in the copy, emoji, purple,
gradients, shadows, rounded corners, motion, all-caps labels, the usual fonts.
If it fails, change the page, not the test.

## The non-static pieces

Taking card payments needs a server, so `functions/api/checkout.js` runs as a
Cloudflare Pages Function on the same domain. The live bench stock adds three
more (`functions/api/bench/`, `functions/api/store/`,
`functions/api/stripe/webhook.js`), backed by a D1 database and an R2 photo
bucket. They hold the secrets, and they are deployed by the same command as
everything else.

Prices live in `data/products.js` and are read by *both* the site and the
checkout function. The browser only ever sends an id and a quantity — never a
price — so nobody can talk the store into selling them a console for a dollar.

Full setup: `SETUP.md`.
