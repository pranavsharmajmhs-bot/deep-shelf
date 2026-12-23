// GET /api/ig-status
// Which approved Instagram posts are waiting, went up, were missed or failed (this week and next).
// `crosspost` says the same for the TikTok and YouTube copies.
// ?comments=1 lists the last week's comments instead. It shows only what the public account will show anyway, plus error text; never the token.
const { send, rateLimited } = require("./_lib/game");
const instagram = require("./_lib/instagram");
const comments = require("./_lib/ig-comments");
const crosspost = require("./_lib/crosspost");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 30)) return send(res, 429, { error: "slow down" });
  try {
    // ?comments=1: every comment on the last week of posts, with our replies (public on Instagram anyway)
    if (new URL(req.url, "http://x").searchParams.get("comments") === "1") return send(res, 200, await comments.recent(), "no-store");
    send(res, 200, { ...(await instagram.status()), crosspost: await crosspost.status() }, "no-store");
  } catch (e) {
    send(res, 503, { error: "store" });
  }
};
