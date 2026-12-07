// The daily numbers (see _lib/report.js). One file for two jobs, because the Hobby plan allows
// 12 functions per deployment:
//
// GET /api/cron/daily-stats?days=7  (public) returns the last `days` days (site visitors,
//   referrers, starts, guesses, finishes, shares; Instagram, TikTok and YouTube totals from the
//   morning snapshot), today so far, and how many first-time visitors came back. Counts only:
//   no player ids, addresses or guesses. The morning rundown task reads this. &live=1 adds the
//   social media totals as they are right now (socialNow).
// GET /api/cron/daily-stats  with Vercel Cron's Bearer CRON_SECRET (see "crons" in vercel.json)
//   saves yesterday's numbers (site + social media) as a snapshot, so history builds up even for
//   numbers Instagram only gives as running totals. Adding &date=YYYY-MM-DD redoes one day.
const crypto = require("crypto");
const { send, rateLimited } = require("../_lib/game");
const stats = require("../_lib/stats");
const report = require("../_lib/report");

function authorized(req) {
  const secret = process.env.CRON_SECRET || "";
  const got = String(req.headers.authorization || "");
  const want = "Bearer " + secret;
  return secret.length >= 16 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  const q = new URL(req.url, "http://x").searchParams;
  if (!authorized(req)) {
    if (rateLimited(req, 10)) return send(res, 429, { error: "slow down" });
    const n = Number(q.get("days")) || 7;
    try {
      return send(res, 200, await report.report(Math.min(Math.max(1, Math.floor(n)), 60), new Date(), q.get("live") === "1"), "no-store");
    } catch (e) {
      return send(res, 503, { error: String(e.message || "failed").slice(0, 200) });
    }
  }
  const d = q.get("date");
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : report.shift(report.utcToday(), -1);
  try {
    const snap = await report.snapshot(date);
    console.log("daily-stats", date, JSON.stringify(snap).slice(0, 2000));
    send(res, 200, snap);
  } catch (e) {
    console.error("daily-stats failed", e.message);
    send(res, 500, { error: String(e.message).slice(0, 200) });
  }
};
