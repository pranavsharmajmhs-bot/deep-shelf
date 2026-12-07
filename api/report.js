// GET /api/report?days=7
// The daily numbers for the morning rundown: each of the last `days` days (site visitors,
// referrers, starts, guesses, finishes, shares; Instagram, TikTok and YouTube totals from the
// morning snapshot), today so far, and how many first-time visitors came back. Counts only:
// no player ids, addresses or guesses.
const { send, rateLimited } = require("./_lib/game");
const stats = require("./_lib/stats");
const report = require("./_lib/report");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 10)) return send(res, 429, { error: "slow down" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  const n = Number(new URL(req.url, "http://x").searchParams.get("days")) || 7;
  try {
    send(res, 200, await report.report(Math.min(Math.max(1, Math.floor(n)), 60)), "no-store");
  } catch (e) {
    send(res, 503, { error: String(e.message || "failed").slice(0, 200) });
  }
};
