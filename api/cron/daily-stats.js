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
// GET /api/cron/daily-stats?run=rundown  with the Bearer secret: emails the morning rundown
//   (see _lib/rundown.js), at most once per day. Without the secret, ?rundown=preview returns
//   the same email (subject, text, html, health) without sending it, so it can be checked.
const crypto = require("crypto");
const { send, rateLimited } = require("../_lib/game");
const stats = require("../_lib/stats");
const report = require("../_lib/report");
const rundown = require("../_lib/rundown");
const instagram = require("../_lib/instagram");
const crosspost = require("../_lib/crosspost");
const { DAYS } = require("../_lib/game");

// Builds today's rundown email from the saved snapshots plus a health check of every automation.
async function buildRundown(now = new Date()) {
  const rep = await report.report(30, now, false);
  let igStatus = null;
  try { igStatus = await instagram.status(now); } catch (e) { /* reported by the health check */ }
  let xpStatus = null;
  try { xpStatus = await crosspost.status(now); } catch (e) { /* reported by the health check */ }
  const health = await rundown.checkHealth({ now, igStatus, xpStatus, puzzlesLast: DAYS[DAYS.length - 1].date, queueLast: igStatus && igStatus.lastQueued });
  const mail = rundown.compose({ ...rep, days: rep.days.slice(0, 8) }, health);
  return { ...mail, health, csvText: rundown.csv(rep.days) };
}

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
    if (q.get("rundown") === "preview") {
      try {
        const m = await buildRundown();
        return send(res, 200, { subject: m.subject, text: m.text, html: m.html, health: m.health, csvRows: m.csvText.trim().split("\n").length - 1 }, "no-store");
      } catch (e) {
        return send(res, 503, { error: String(e.message || "failed").slice(0, 200) });
      }
    }
    const n = Number(q.get("days")) || 7;
    try {
      return send(res, 200, await report.report(Math.min(Math.max(1, Math.floor(n)), 60), new Date(), q.get("live") === "1"), "no-store");
    } catch (e) {
      return send(res, 503, { error: String(e.message || "failed").slice(0, 200) });
    }
  }
  if (q.get("run") === "rundown") {
    try {
      const yesterday = report.shift(report.utcToday(), -1);
      // the 11:10 snapshot normally exists by now; if it didn't run, take it now
      const [have] = await stats.run([["EXISTS", "snap:" + yesterday]]);
      if (!Number(have)) await report.snapshot(yesterday);
      const m = await buildRundown();
      // once per day, even if Vercel calls twice
      const [fresh] = await stats.run([["SET", "rundown:sent:" + m.date, "1", "NX", "EX", String(3 * 86400)]]);
      if (!fresh && q.get("force") !== "1") return send(res, 200, { skipped: "already sent for " + m.date });
      const out = await rundown.send(m);
      if (!out.sent) await stats.run([["DEL", "rundown:sent:" + m.date]]);
      console.log("rundown", m.date, JSON.stringify(out), JSON.stringify(m.health.problems));
      return send(res, out.sent ? 200 : 500, { date: m.date, ...out, health: m.health });
    } catch (e) {
      console.error("rundown failed", e.message);
      return send(res, 500, { error: String(e.message).slice(0, 200) });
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
