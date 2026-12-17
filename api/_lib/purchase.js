const { readJson, send, rateLimited } = require("./game");
const { draw, unpack } = require("./unlimited");

module.exports = async (req, res) => {
  const { STRIPE_SECRET_KEY, STRIPE_PAYMENT_LINK_ID, STRIPE_PAYMENT_URL, ROUND_SECRET } = process.env;
  const ready = STRIPE_SECRET_KEY && STRIPE_PAYMENT_LINK_ID && ROUND_SECRET?.length >= 32 &&
    /^https:\/\/buy\.stripe\.com\/[\w]+$/.test(STRIPE_PAYMENT_URL);
  if (req.method === "GET") return send(res, 200, { checkout: ready ? STRIPE_PAYMENT_URL : null });
  if (req.method !== "POST") return send(res, 405, {});
  if (!ready) return send(res, 503, {});
  if (rateLimited(req)) return send(res, 429, {});
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, {}); }
  const code = body?.code;
  if (typeof code !== "string" || !/^cs_(test|live)_[a-zA-Z0-9]{15,200}$/.test(code)) return send(res, 400, {});
  try {
    const response = await fetch("https://api.stripe.com/v1/checkout/sessions/" + code +
      "?expand[]=payment_intent.latest_charge", {
      headers: { Authorization: "Bearer " + STRIPE_SECRET_KEY },
      signal: AbortSignal.timeout(3800)
    });
    if (!response.ok) return send(res, response.status === 404 ? 403 : 503, {});
    const session = await response.json();
    const charge = session.payment_intent?.latest_charge;
    const tax = session.total_details?.amount_tax ?? 0;
    if (session.payment_link !== STRIPE_PAYMENT_LINK_ID || session.mode !== "payment" ||
        session.status !== "complete" || session.payment_status !== "paid" ||
        session.currency !== "usd" || session.amount_subtotal !== 500 ||
        !Number.isSafeInteger(tax) || tax < 0 || session.amount_total !== 500 + tax ||
        !charge?.paid || charge.amount_refunded !== 0 || charge.disputed) return send(res, 403, {});
    const token = draw();
    const prompts = unpack(token).map(({ q, rule, src }) => ({ q, rule, src }));
    return send(res, 200, { token, prompts });
  } catch { return send(res, 503, {}); }
};
