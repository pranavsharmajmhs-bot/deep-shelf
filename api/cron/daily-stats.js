// GET /api/cron/daily-stats, called by Vercel Cron every morning (see "crons" in vercel.json).
// Saves yesterday's numbers (site + social media) as a snapshot, so history builds up even for
// the numbers Instagram only gives as running totals. ?date=YYYY-MM-DD redoes one day.
const crypto = require("crypto");
const { send } = require("../_lib/game");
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
  if (!authorized(req)) return send(res, 401, { error: "unauthorized" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  const q = new URL(req.url, "http://x").searchParams.get("date");
  const date = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : report.shift(report.utcToday(), -1);
  try {
    const snap = await report.snapshot(date);
    console.log("daily-stats", date, JSON.stringify(snap).slice(0, 2000));
    send(res, 200, snap);
  } catch (e) {
    console.error("daily-stats failed", e.message);
    send(res, 500, { error: String(e.message).slice(0, 200) });
  }
};
