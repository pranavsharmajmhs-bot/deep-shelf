const test = require("node:test");
const assert = require("node:assert/strict");
const today = require("../api/today");
const { unpack } = require("../api/_lib/unlimited");
const { isoDay, utcDay } = require("../api/_lib/game");

test("Unlimited verifies the purchase and binds answers to a five-prompt round", async t => {
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 17));
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "fake", STRIPE_PAYMENT_LINK_ID: "plink_test",
    STRIPE_PAYMENT_URL: "https://buy.stripe.com/test_fake", ROUND_SECRET: "a".repeat(32)
  });
  const charge = { paid: true, amount_refunded: 0 };
  const session = { payment_link: "plink_test", mode: "payment", status: "complete",
    payment_status: "paid", currency: "usd", amount_subtotal: 500, amount_total: 500, payment_intent: { latest_charge: charge } };
  t.mock.method(global, "fetch", async () => Response.json(session));
  const req = { method: "POST", headers: {}, url: "/api/today?unlimited=1",
    body: { code: "cs_test_12345678901234567890" } };
  const res = { setHeader() {}, end(data) { this.data = JSON.parse(data); } };
  for (const change of [{ amount_total: 499 }, { amount_total: 530 }, { amount_subtotal: 499 }, { payment_link: "other" }, { payment_status: "unpaid" }]) {
    const original = { ...session };
    Object.assign(session, change);
    await today(req, res);
    assert.equal(res.statusCode, 403);
    Object.assign(session, original);
  }
  charge.amount_refunded = 500;
  await today(req, res);
  assert.equal(res.statusCode, 403);
  charge.amount_refunded = 0;
  await today(req, res);
  assert.equal(res.statusCode, 200);
  session.total_details = { amount_tax: 30 };
  session.amount_total = 530;
  await today(req, res);
  assert.equal(res.statusCode, 200);
  const { token, prompts } = res.data;
  assert.equal(new Set(prompts.map(p => p.q)).size, 5);
  assert.ok(prompts.every(p => !p.a));
  const round = unpack(token);
  assert.deepEqual(round.map(p => p.q), prompts.map(p => p.q));
  req.headers["x-round"] = token;
  req.body = { date: isoDay(utcDay()), i: 0, guess: round[0].a[0][1] };
  const guess = require("../api/guess");
  await guess(req, res);
  assert.equal(res.data.result, "hit");
  req.headers["x-round"] += "x";
  await guess(req, res);
  assert.equal(res.statusCode, 403);
});
