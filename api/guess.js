// POST /api/guess  {date, i, guess} for the daily puzzle, or {id, guess} in unlimited mode
// Checks one answer on the server, so the answer lists never reach the browser.
const { dayIndex, puzzleFor, promptById, match, send, readJson, rateLimited, cleanGuess } = require("./_lib/game");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: "body" }); }
  if (!body || typeof body !== "object") return send(res, 400, { error: "body" });
  let p;
  if (body.id !== undefined) {
    p = promptById(body.id);
    if (!p) return send(res, 400, { error: "prompt" });
  } else {
    const idx = dayIndex(body.date);
    if (idx === null) return send(res, 400, { error: "date" });
    const day = puzzleFor(idx), i = body.i;
    if (!Number.isInteger(i) || i < 0 || i >= day.length) return send(res, 400, { error: "prompt" });
    p = day[i];
  }
  const guess = cleanGuess(body.guess);
  if (guess === null) return send(res, 400, { error: "guess" });

  const r = match(p, guess);
  if (r === -2) return send(res, 200, { result: "ambiguous" });
  if (r < 0) return send(res, 200, { result: "miss" });
  const [tier, answer] = p.a[r];
  send(res, 200, { result: "hit", tier, answer });
};
