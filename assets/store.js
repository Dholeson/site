// Storefront rendering: catalogue grid, product detail, and cart.
//
// The catalogue is data/products.js plus the bench's live units
// (assets/catalogue.js). Bench copy comes from the bench app rather than this
// repo, so every value goes through esc() before it reaches innerHTML.

import { formatMoney, CONDITION_LABELS } from "../data/products.js";
import { CHECKOUT_ENDPOINT, SUPPORT_EMAIL, TAX_AT_CHECKOUT } from "./store-config.js";
import {
  getCart, addToCart, setQty, removeFromCart, priceCart, inCart, setPendingCheckout, cancelPendingCheckout
} from "./cart.js";
import { allProducts, findAny, isBenchId, loadBench, reloadBench } from "./catalogue.js";
import { esc } from "./esc.js";

// Relative, so the same pages work at store.dhole.dev/ and at /store/ on a
// preview (functions/_middleware.js).
const productHref = id => `product?id=${encodeURIComponent(id)}`;

function stockClass(p) {
  if (p.stock < 1) return "out";
  if (p.source === "bench") return "in";
  if (p.stock <= 3) return "low";
  return "in";
}

function stockLabel(p) {
  if (p.stock < 1) return "Sold out";
  if (p.source === "bench") return "One of one";
  if (p.stock <= 3) return `Only ${p.stock} left`;
  return "In stock";
}

function meta(p) {
  return `<p class="meta">${esc(p.platform)}, ${esc((CONDITION_LABELS[p.condition] || p.condition).toLowerCase())}</p>`;
}

function addedLabel(res, bench) {
  if (!res.clamped) return "Added";
  return bench ? "Already in your cart" : `Only ${res.stock} available`;
}

// ---------- catalogue ----------

export function renderStore() {
  const grid = document.getElementById("product-grid");
  const countEl = document.getElementById("result-count");
  const platformSel = document.getElementById("filter-platform");
  const categorySel = document.getElementById("filter-category");
  const sortSel = document.getElementById("filter-sort");
  const searchInput = document.getElementById("filter-search");
  const notice = document.getElementById("store-notice");
  const filters = searchInput.closest("form");
  // Live units are fetched after the page loads; until they answer, an empty
  // catalogue means "not here yet", not "nothing for sale".
  let bench = "loading";

  // A handful of items doesn't need filtering.
  const FILTER_FROM = 8;

  // Built from the catalogue, so adding a product on a new platform does not
  // also mean remembering to edit a dropdown. Rebuilt once the live units
  // arrive, keeping whatever the visitor picked.
  function fillPlatforms() {
    const picked = platformSel.value;
    const platforms = [...new Set(allProducts().map(p => p.platform))].sort();
    platformSel.innerHTML = `<option value="all">All platforms</option>` +
      platforms.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
    platformSel.value = platforms.includes(picked) ? picked : "all";
  }

  function apply() {
    const q = searchInput.value.trim().toLowerCase();
    let list = allProducts().filter(p =>
      (platformSel.value === "all" || p.platform === platformSel.value) &&
      (categorySel.value === "all" || p.category === categorySel.value) &&
      (!q || `${p.name} ${p.platform} ${p.blurb}`.toLowerCase().includes(q))
    );

    if (sortSel.value === "price-asc")  list = [...list].sort((a, b) => a.priceCents - b.priceCents);
    if (sortSel.value === "price-desc") list = [...list].sort((a, b) => b.priceCents - a.priceCents);
    if (sortSel.value === "name")       list = [...list].sort((a, b) => a.name.localeCompare(b.name));

    countEl.textContent = `${list.length} item${list.length === 1 ? "" : "s"}`;
    filters.hidden = allProducts().length < FILTER_FROM;

    if (!list.length) {
      const why = allProducts().length ? "Nothing matches that."
        : bench === "loading" ? "Loading what's for sale…"
        : bench === "failed" ? "The listings didn't load. Refresh to try again."
        : "Nothing is for sale right now. New units go up as they come off the bench.";
      grid.innerHTML = `<li class="empty">${why}</li>`;
      return;
    }

    grid.innerHTML = list.map(p => `
      <li class="good">
        <a class="good-img" href="${productHref(p.id)}" tabindex="-1" aria-hidden="true">
          <img src="${esc(p.image)}" alt="" loading="lazy" width="400" height="300" />
        </a>
        <h2><a href="${productHref(p.id)}">${esc(p.name)}</a></h2>
        ${meta(p)}
        <p class="price num">${formatMoney(p.priceCents)}</p>
        <p class="status ${stockClass(p)}">${esc(stockLabel(p))}</p>
        <button class="button small" data-add="${esc(p.id)}" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Sold out" : "Add to cart"}</button>
      </li>`).join("");
  }

  grid.addEventListener("click", e => {
    const btn = e.target.closest("[data-add]");
    if (!btn) return;
    const id = btn.dataset.add;
    const res = addToCart(id, 1);
    if (res.ok) {
      btn.textContent = addedLabel(res, isBenchId(id));
      setTimeout(() => { btn.textContent = "Add to cart"; }, 1200);
    }
  });

  [platformSel, categorySel, sortSel].forEach(el => el.addEventListener("change", apply));
  searchInput.addEventListener("input", apply);
  fillPlatforms();
  apply();

  // Hand-made items (if any) show at once; the live units join them when
  // they arrive.
  loadBench().then(state => {
    bench = state;
    if (state === "ok") fillPlatforms();
    else if (notice && allProducts().length) {
      notice.innerHTML = `<p class="notice info">Some refurbished units couldn't be loaded just now. Refresh to try again.</p>`;
    }
    apply();
  });
}

// ---------- product detail ----------

function notFound(main, title, text) {
  main.innerHTML = `
    <div class="empty">
      <h1>${esc(title)}</h1>
      <p>${esc(text)}</p>
      <p><a class="button" href="./">Everything in the store</a></p>
    </div>`;
}

function gallery(p) {
  const images = p.images && p.images.length ? p.images : [p.image];
  const main = `<img class="photo" id="gallery-main" src="${esc(images[0])}"
    alt="${esc(p.name)}${images.length > 1 ? `, photo 1 of ${images.length}` : ""}" />`;
  if (images.length < 2) return `<div class="gallery">${main}</div>`;
  return `<div class="gallery">
    ${main}
    <div class="thumbs" role="group" aria-label="Photos">
      ${images.map((src, i) => `
        <button type="button" class="thumb" data-photo="${i}"
                aria-label="Show photo ${i + 1} of ${images.length}" aria-pressed="${i === 0}">
          <img src="${esc(src)}" alt="" loading="lazy" />
        </button>`).join("")}
    </div>
  </div>`;
}

function mountGallery(main, p) {
  const images = p.images || [];
  const hero = main.querySelector("#gallery-main");
  main.querySelectorAll("[data-photo]").forEach(btn => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.photo);
      if (!images[i]) return;
      hero.src = images[i];
      hero.alt = `${p.name}, photo ${i + 1} of ${images.length}`;
      main.querySelectorAll("[data-photo]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
    });
  });
}

function paintProduct(main, p) {
  document.title = `${p.name} / dhole.dev store`;
  const bench = p.source === "bench";
  const soldOut = p.stock < 1;
  const already = bench && inCart(p.id);

  main.innerHTML = `
    <div class="item">
      ${bench ? gallery(p) : `<div class="gallery"><img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}" /></div>`}
      <div class="item-info">
        <h1>${esc(p.name)}</h1>
        ${meta(p)}
        <p class="price big num">${formatMoney(p.priceCents)}</p>
        <p class="status ${stockClass(p)}">${esc(stockLabel(p))}</p>
        <p class="blurb">${esc(p.blurb)}</p>
        <ul class="specs">${p.details.map(d => `<li>${esc(d)}</li>`).join("")}</ul>
        <div class="buy">
          ${bench ? "" : `<label class="qty">Qty
            <input type="number" id="qty" value="1" min="1" max="${p.stock}" ${soldOut ? "disabled" : ""} />
          </label>`}
          <button class="button" id="add-btn" ${soldOut || already ? "disabled" : ""}>${soldOut ? "Sold out" : already ? "In your cart" : "Add to cart"}</button>
        </div>
        <p class="quiet">Ships within two business days, tracked. <a href="returns">14-day returns and a 90-day warranty</a>.</p>
      </div>
    </div>`;

  if (bench) mountGallery(main, p);

  const addBtn = document.getElementById("add-btn");
  if (addBtn) {
    addBtn.addEventListener("click", () => {
      const qtyInput = document.getElementById("qty");
      const qty = qtyInput ? Math.max(1, parseInt(qtyInput.value, 10) || 1) : 1;
      const res = addToCart(p.id, qty);
      if (!res.ok) return;
      if (bench) {
        addBtn.textContent = "In your cart";
        addBtn.disabled = true;
        return;
      }
      addBtn.textContent = addedLabel(res, false);
      setTimeout(() => { addBtn.textContent = "Add to cart"; }, 1400);
    });
  }
}

export function renderProduct() {
  const main = document.getElementById("product-main");
  const id = new URLSearchParams(location.search).get("id");

  if (id && isBenchId(id)) {
    main.innerHTML = `<p class="quiet">Loading this unit…</p>`;
    loadBench().then(state => {
      const p = findAny(id);
      if (p) return paintProduct(main, p);
      if (state === "failed") {
        return notFound(main, "Couldn't load this unit", "The store's live stock didn't answer. Refresh to try again.");
      }
      notFound(main, "This unit is no longer available",
        "It has sold, or it's on hold while someone checks out. Holds last about half an hour.");
    });
    return;
  }

  const p = id ? findAny(id) : null;
  if (!p) return notFound(main, "Product not found", "That listing may have sold and been removed.");
  paintProduct(main, p);
}

// ---------- cart ----------

const UNAVAILABLE_TEXT = {
  checking: "Checking this unit…",
  unreachable: "Couldn't check this unit just now. Refresh to try again.",
  gone: "No longer available: it has sold, or it's on hold in someone else's checkout."
};

export function renderCart() {
  const main = document.getElementById("cart-main");
  // A message to show after the next repaint (a checkout refused because a
  // unit was just taken repaints the cart first).
  let carry = "";

  function paint() {
    const { items, unavailable, subtotalCents, shippingCents, totalCents } = priceCart();

    if (!items.length && !unavailable.length) {
      main.innerHTML = `
        <div class="empty">
          <p>Your cart is empty.</p>
          <p><a class="button" href="./">See what's in the store</a></p>
        </div>`;
      return;
    }

    const blocked = unavailable.length > 0 || !items.length;
    const blockedText = unavailable.some(u => u.unavailable === "checking")
      ? "Checking live stock…"
      : "Remove the unavailable item to check out.";

    main.innerHTML = `
      <div id="checkout-notice">${carry}</div>
      <ul class="lines">
      ${items.map(i => `
        <li class="line">
          <img src="${esc(i.image)}" alt="" width="400" height="300" />
          <div>
            <p class="line-name"><a href="${productHref(i.id)}">${esc(i.name)}</a></p>
            ${meta(i)}
            ${i.source === "bench"
              ? `<p class="quiet">One of one, so the quantity is 1.</p>`
              : `<label class="qty">Qty
                  <input type="number" data-qty="${esc(i.id)}" value="${i.qty}" min="1" max="${i.stock}" />
                </label>`}
          </div>
          <div class="line-right">
            <p class="num">${formatMoney(i.lineTotalCents)}</p>
            <button class="text-button" data-remove="${esc(i.id)}">Remove</button>
          </div>
        </li>`).join("")}
      ${unavailable.map(u => `
        <li class="line gone">
          <div class="line-ph" aria-hidden="true"></div>
          <div>
            <p class="line-name"><a href="${productHref(u.id)}">Refurbished unit ${esc(u.id)}</a></p>
            <p class="status ${u.unavailable === "checking" ? "low" : "out"}">${esc(UNAVAILABLE_TEXT[u.unavailable])}</p>
          </div>
          <div class="line-right">
            <button class="text-button" data-remove="${esc(u.id)}">Remove</button>
          </div>
        </li>`).join("")}
      </ul>

      <div class="totals">
        <dl>
          <div><dt>Subtotal</dt><dd class="num">${formatMoney(subtotalCents)}</dd></div>
          <div><dt>Shipping</dt><dd class="num">${formatMoney(shippingCents)}</dd></div>
          <div class="grand"><dt>${TAX_AT_CHECKOUT ? "Total before tax" : "Total"}</dt><dd class="num">${formatMoney(totalCents)}</dd></div>
        </dl>
        ${TAX_AT_CHECKOUT ? `<p class="quiet">Sales tax, where it applies, is added at checkout.</p>` : ""}
        ${unavailable.length ? `<p class="quiet">${esc(blockedText)}</p>` : ""}
        <button class="button wide" id="checkout-btn" ${blocked ? "disabled" : ""}>Check out</button>
        <p class="quiet"><a href="returns">Shipping and returns</a></p>
      </div>`;
    carry = "";

    main.querySelectorAll("[data-qty]").forEach(input => {
      input.addEventListener("change", () => {
        setQty(input.dataset.qty, parseInt(input.value, 10) || 1);
        paint();
      });
    });
    main.querySelectorAll("[data-remove]").forEach(btn => {
      btn.addEventListener("click", () => { removeFromCart(btn.dataset.remove); paint(); });
    });
    document.getElementById("checkout-btn").addEventListener("click", checkout);
  }

  async function checkout() {
    const btn = document.getElementById("checkout-btn");
    const notice = document.getElementById("checkout-notice");

    // Be honest rather than throwing a network error at the customer.
    if (!CHECKOUT_ENDPOINT) {
      notice.innerHTML = `<p class="notice warn"><strong>Checkout is switched off for now.</strong>
        Nothing in the store can be bought online at the moment.</p>`;
      notice.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }

    btn.disabled = true;
    btn.textContent = "Opening Stripe checkout…";
    notice.innerHTML = "";

    const failure = message => `<p class="notice error">
        <strong>Checkout didn't start.</strong> ${esc(message)}
        ${SUPPORT_EMAIL ? ` If this keeps happening, email <a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>.` : ""}
      </p>`;

    try {
      // Only ids and quantities cross the wire. The Worker prices the order.
      const res = await fetch(CHECKOUT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: getCart().map(l => ({ id: l.id, qty: l.qty })) })
      });

      const data = await res.json().catch(() => ({}));

      // A static host with no Pages Function answers a POST to this path with
      // 404 (no such file) or 405 (files do not accept POST). Either way the
      // cause is the same, so say so instead of showing a bare status code.
      if (res.status === 404 || res.status === 405) {
        throw new Error("The checkout function is not deployed on this host.");
      }

      // A bench unit was taken (sold, or held by another checkout) since this
      // page loaded: refresh the live stock so the cart shows which one.
      if (res.status === 409) {
        carry = failure(data.error || "An item in your cart was just taken.");
        await reloadBench();
        paint();
        return;
      }

      if (!res.ok || !data.url) throw new Error(data.error || `Checkout failed (${res.status})`);

      setPendingCheckout(data.session);
      location.href = data.url;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "Check out";
      notice.innerHTML = failure(err.message);
    }
  }

  // Coming back from Stripe without paying: cancel that checkout first, so
  // the buyer's own units are back on sale before the live stock is read.
  const hasBench = () => getCart().some(l => isBenchId(l.id));
  const settle = () => cancelPendingCheckout()
    .then(sent => hasBench() ? (sent ? reloadBench({ fresh: true }) : loadBench()) : null)
    .then(paint);

  paint();
  // Bench lines show as "checking" until the live listings arrive.
  settle();
  // The browser's Back button from Stripe can restore this page as it was
  // left, with the button still saying "Opening Stripe checkout".
  window.addEventListener("pageshow", e => { if (e.persisted) settle(); });
}
