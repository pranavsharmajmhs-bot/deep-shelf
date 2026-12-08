// POST /api/finish  {date, pid, answers: ["Display name" or null, ...]}
// Counts one finished game toward the day's numbers and returns them. Every answer is
// checked again here, so the score comes from our answer lists, not from the browser.
// pid is a random id the browser keeps, so a reload doesn't count twice.
const { dayIndex, isoDay, puzzleFor, match, TIERS, send, readJson, rateLimited, cleanGuess } = require("./_lib/game");
const stats = require("./_lib/stats");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (rateLimited(req, 20)) return send(res, 429, { error: "slow down" });
  if (!stats.enabled()) return send(res, 503, { error: "stats off" });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: "body" }); }
  const idx = dayIndex(body && body.date);
  if (idx === null) return send(res, 400, { error: "date" });
  if (typeof body.pid !== "string" || !/^[a-z0-9]{12,40}$/.test(body.pid)) return send(res, 400, { error: "pid" });
  const p = puzzleFor(idx);
  if (!Array.isArray(body.answers) || body.answers.length !== p.length) return send(res, 400, { error: "answers" });
  const picks = [];
  let pts = 0;
  for (let i = 0; i < p.length; i++) {
    const a = body.answers[i];
    if (a === null) { picks.push(null); continue; }
    const g = cleanGuess(a);
    if (g === null) return send(res, 400, { error: "answers" });
    const m = match(p[i], g);
    if (m < 0) { picks.push(null); continue; }
    picks.push(p[i].a[m][1]);
    pts += TIERS[p[i].a[m][0]].pts;
  }
  try {
    // Vercel's preview copies (the practice branch) never count toward real numbers
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return send(res, 200, await stats.read(isoDay(idx), p.length));
    send(res, 200, await stats.record(isoDay(idx), body.pid, Math.round(pts / 10), picks));
  } catch (e) {
    send(res, 503, { error: "store" });
  }
};
