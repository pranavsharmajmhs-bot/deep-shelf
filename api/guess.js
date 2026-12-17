// POST /api/guess  {date, i, guess}
// Checks one answer on the server, so the answer lists never reach the browser.
// Replies {result: "hit", tier, answer} for a right answer, {result: "suggest", answer} when
// the guess looks like a misspelling of one (the player confirms by sending that name back),
// {result: "choose", answers} when it fits a few, or {result: "miss", why?}. A suggestion
// carries no tier, so it scores nothing until the player sends the name itself.
const { dayIndex, isoDay, puzzleFor, judge, whyNot, norm, send, readJson, rateLimited, cleanGuess } = require("./_lib/game");
const stats = require("./_lib/stats");
const analytics = require("./_lib/analytics");

const { unpack } = require("./_lib/unlimited");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: "body" }); }
  const idx = dayIndex(body && body.date);
  const token = req.headers?.["x-round"];
  const round = token ? unpack(token) : null;
  if (token && !round) return send(res, 403, { error: "round" });
  if (idx === null) return send(res, 400, { error: "date" });
  const p = (round || puzzleFor(idx));
  const i = body.i;
  if (!Number.isInteger(i) || i < 0 || i >= p.length) return send(res, 400, { error: "prompt" });
  const guess = cleanGuess(body.guess);
  if (guess === null) return send(res, 400, { error: "guess" });

  const r = judge(p[i], guess);
  const date = round ? null : isoDay(idx);
  if (r.kind === "hit") { const [tier, answer] = p[i].a[r.i]; await noteGuess(date, "hit"); return send(res, 200, { result: "hit", tier, answer }); }
  if (r.kind === "suggest") { await noteGuess(date, "suggest"); return send(res, 200, { result: "suggest", answer: p[i].a[r.i][1] }); }
  if (r.kind === "choose") {
    await noteGuess(date, r.list.length ? "choose" : "ambiguous");
    if (!r.list.length) return send(res, 200, { result: "ambiguous" });
    return send(res, 200, { result: "choose", answers: r.list.map((n) => p[i].a[n][1]) });
  }
  // a known near-miss gets its reason; anything else is saved for the daily answer review
  const why = whyNot(p[i], guess);
  if (why) { await noteGuess(date, "why"); return send(res, 200, { result: "miss", why }); }
  await Promise.all([noteMiss(date, i, guess), noteGuess(date, "miss")]);
  send(res, 200, { result: "miss" });
};

// Remember a wrong guess for the missed-answers list. It never slows a reply by more than
// a moment, and a store problem never turns a miss into an error.
async function noteMiss(date, i, guess) {
  if (!date || !stats.enabled()) return;
  const text = norm(guess);
  if (text.length < 2 || text.length > 40 || !/[a-z]/.test(text)) return;
  await Promise.race([stats.recordMiss(date, i, text).catch(() => {}), new Promise((r) => setTimeout(r, 700))]);
}

// Counts the guess toward the day's numbers (hits, misses, ...) for the morning rundown.
// Like noteMiss, it never holds a reply up for long and never turns into an error.
async function noteGuess(date, result) {
  if (!date || !stats.enabled() || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")) return;
  await Promise.race([analytics.guess(date, result).catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
}
