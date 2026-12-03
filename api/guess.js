// POST /api/guess  {date, i, guess}
// Checks one answer on the server, so the answer lists never reach the browser.
const { dayIndex, isoDay, puzzleFor, match, whyNot, norm, send, readJson, rateLimited, cleanGuess } = require("./_lib/game");
const stats = require("./_lib/stats");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: "body" }); }
  const idx = dayIndex(body && body.date);
  if (idx === null) return send(res, 400, { error: "date" });
  const p = puzzleFor(idx);
  const i = body.i;
  if (!Number.isInteger(i) || i < 0 || i >= p.length) return send(res, 400, { error: "prompt" });
  const guess = cleanGuess(body.guess);
  if (guess === null) return send(res, 400, { error: "guess" });

  const r = match(p[i], guess);
  if (r === -2) return send(res, 200, { result: "ambiguous" });
  if (r < 0) {
    // a known near-miss gets its reason; anything else is saved for the daily answer review
    const why = whyNot(p[i], guess);
    if (why) return send(res, 200, { result: "miss", why });
    await noteMiss(isoDay(idx), i, guess);
    return send(res, 200, { result: "miss" });
  }
  const [tier, answer] = p[i].a[r];
  send(res, 200, { result: "hit", tier, answer });
};

// Remember a wrong guess for the missed-answers list. It never slows a reply by more than
// a moment, and a store problem never turns a miss into an error.
async function noteMiss(date, i, guess) {
  if (!stats.enabled()) return;
  const text = norm(guess);
  if (text.length < 2 || text.length > 40 || !/[a-z]/.test(text)) return;
  await Promise.race([stats.recordMiss(date, i, text).catch(() => {}), new Promise((r) => setTimeout(r, 700))]);
}
