// GET /api/misses?date=YYYY-MM-DD
// The most common wrong guesses for each of a day's prompts, so correct answers missing
// from a list can be found and added. Only guesses typed at least twice are shown, and
// nothing about who typed them is stored.
const { dayIndex, isoDay, puzzleFor, send, rateLimited } = require("./_lib/game");
const stats = require("./_lib/stats");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 30)) return send(res, 429, { error: "slow down" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  const url = new URL(req.url, "http://x");
  const idx = dayIndex(url.searchParams.get("date"));
  if (idx === null) return send(res, 400, { error: "date" });
  const p = puzzleFor(idx);
  try {
    const misses = await stats.readMisses(isoDay(idx), p.length);
    send(res, 200, { date: isoDay(idx), prompts: p.map((x, i) => ({ q: x.q, misses: misses[i] })) }, "public, max-age=60, s-maxage=300");
  } catch (e) {
    send(res, 503, { error: "store" });
  }
};
