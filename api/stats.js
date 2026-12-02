// GET /api/stats?date=YYYY-MM-DD
// How many readers finished that day, how deep they went, and which answers they gave.
const { dayIndex, isoDay, puzzleFor, send, rateLimited } = require("./_lib/game");
const stats = require("./_lib/stats");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  const url = new URL(req.url, "http://x");
  const idx = dayIndex(url.searchParams.get("date"));
  if (idx === null) return send(res, 400, { error: "date" });
  try {
    send(res, 200, await stats.read(isoDay(idx), puzzleFor(idx).length), "public, max-age=15, s-maxage=30");
  } catch (e) {
    send(res, 503, { error: "store" });
  }
};
