// GET /api/stats?date=YYYY-MM-DD
// How many readers finished that day, how deep they went, and which answers they gave.
// POST /api/stats  {e: "visit"|"start"|"share"|"event", date, pid, ref?, src?, mobile?, app?, how?, name?}
// Counts page loads, visitors, game starts, share clicks and how they ended for the daily numbers (see
// _lib/analytics.js). Only counts are kept; nothing here changes the game. (One file for both,
// because the Hobby plan allows 12 functions per deployment.)
const { dayIndex, isoDay, puzzleFor, send, readJson, rateLimited } = require("./_lib/game");
const stats = require("./_lib/stats");
const analytics = require("./_lib/analytics");

module.exports = async (req, res) => {
  if (req.method === "POST") return track(req, res);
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

async function track(req, res) {
  if (rateLimited(req, 300)) return send(res, 429, { error: "slow down" });
  if (!stats.enabled()) return send(res, 200, { ok: false });
  let body;
  try { body = await readJson(req, 1024); } catch (e) { return send(res, 400, { error: "body" }); }
  const idx = dayIndex(body && body.date);
  if (idx === null) return send(res, 400, { error: "date" });
  const pid = body.pid;
  if (typeof pid !== "string" || !/^[a-z0-9]{12,40}$/.test(pid)) return send(res, 400, { error: "pid" });
  // Vercel's preview copies (the practice branch) never count toward real numbers
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return send(res, 200, { ok: true, practice: true });
  const date = isoDay(idx);
  try {
    if (body.e === "visit") return send(res, 200, { ok: true, ...(await analytics.visit(date, pid, body, req.headers["x-vercel-ip-country"])) });
    if (body.e === "start") { await analytics.start(date, pid); return send(res, 200, { ok: true }); }
    if (body.e === "share") { await analytics.share(date, body.how); return send(res, 200, { ok: true }); }
    if (body.e === "event") { await analytics.event(date, body.name, body.app); return send(res, 200, { ok: true }); }
    send(res, 400, { error: "event" });
  } catch (e) {
    send(res, 503, { error: "store" });
  }
}
