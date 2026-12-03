// GET /api/ig-status
// Which approved Instagram posts are waiting, went up, were missed or failed (this week and next).
// It shows only what the public account will show anyway, plus error text; never the token.
const { send, rateLimited } = require("./_lib/game");
const instagram = require("./_lib/instagram");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 30)) return send(res, 429, { error: "slow down" });
  try {
    send(res, 200, await instagram.status(), "no-store");
  } catch (e) {
    send(res, 503, { error: "store" });
  }
};
