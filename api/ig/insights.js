// GET /api/ig/insights
// How each Instagram post that went up is doing (views, reach, likes, comments, shares, saves),
// with its video format, so the weekly task can give formats that do well more slots.
// These are the account's own numbers; nothing here is secret, and the token never appears.
const { send, rateLimited } = require("../_lib/game");
const instagram = require("../_lib/instagram");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 10)) return send(res, 429, { error: "slow down" });
  try {
    send(res, 200, await instagram.insights(), "no-store");
  } catch (e) {
    send(res, 503, { error: String(e.message || "failed").slice(0, 200) });
  }
};
