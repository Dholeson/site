// POST /api/checkout/cancel — the buyer backed out of Stripe's checkout page.
//
// Body: { "session": "cs_..." }, the id POST /api/checkout returned. The
// store page that the buyer comes back to (the cart, or checkout-cancelled)
// sends it.
//
// If that session is holding bench units, Stripe is asked to expire it
// first, so it can no longer be paid, and only then are the units put back on
// sale. A session that was paid meanwhile can't be expired: nothing is
// released, and the webhook records the sale. Stripe also sends
// checkout.session.expired for a session expired here, which releases the
// same holds again (nothing left to do by then).
//
//   200 { "released": n }   n units back on sale (0 if the session held none)
//   400 { "error": ... }    not a session id
//   405                     not a POST
//   409 { "error": ... }    the session was paid (or is still settling)
//   502 { "error": ... }    Stripe couldn't be reached or refused
//   503 { "error": ... }    Stripe or D1 isn't configured

import { json, methodNotAllowed, readBody, parseJson } from "../../../lib/http.js";
import { heldBySession, releaseHolds } from "../../../lib/store-db.js";

const SESSIONS = "https://api.stripe.com/v1/checkout/sessions";
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
const MAX_BODY_BYTES = 1024;


async function stripe(env, method, path) {
  const res = await fetch(`${SESSIONS}/${path}`, {
    method,
    headers: { "Authorization": `Bearer ${env.STRIPE_SECRET_KEY}` }
  });
  const body = await res.json().catch(() => null);
  return { ok: res.ok, body };
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return methodNotAllowed(["POST"]);
  if (!env.STRIPE_SECRET_KEY) return json({ error: "Checkout is not configured." }, 503);
  if (!env.DB) return json({ error: "Live stock can't be checked right now." }, 503);

  const read = await readBody(request, MAX_BODY_BYTES);
  const parsed = read.bytes ? parseJson(read.bytes) : null;
  const session = parsed && parsed.session;
  if (typeof session !== "string" || !SESSION_ID.test(session)) {
    return json({ error: "Invalid request." }, 400);
  }

  // Only sessions holding a unit here are worth a call to Stripe.
  if (await heldBySession(env.DB, session) === 0) return json({ released: 0 }, 200);

  let state;
  try {
    const expired = await stripe(env, "POST", `${encodeURIComponent(session)}/expire`);
    if (expired.ok && expired.body && expired.body.status === "expired") {
      state = expired.body;
    } else {
      // Already expired, or already paid: ask which.
      const current = await stripe(env, "GET", encodeURIComponent(session));
      if (!current.ok || !current.body) {
        console.error("Stripe error on cancel:", JSON.stringify(expired.body), JSON.stringify(current.body));
        return json({ error: "Payment provider refused the request." }, 502);
      }
      state = current.body;
    }
  } catch (err) {
    console.error("Cancel failed:", err && err.message);
    return json({ error: "Could not reach the payment provider." }, 502);
  }

  if (state.status !== "expired") {
    return json({ error: "That checkout was completed, so its order stands." }, 409);
  }
  const hold = state.metadata && typeof state.metadata.bench_hold === "string" ? state.metadata.bench_hold : null;
  const released = await releaseHolds(env.DB, [session, hold]);
  return json({ released }, 200);
}
