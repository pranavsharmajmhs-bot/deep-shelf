// GET /api/today?date=YYYY-MM-DD
// Returns the prompts for that day, never the answers.
const { dayIndex, puzzleFor, send } = require("./_lib/game");

module.exports = (req, res) => {
  if (new URL(req.url, "http://x").searchParams.has("unlimited")) return require("./_lib/purchase")(req, res);
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  const url = new URL(req.url, "http://x");
  const date = url.searchParams.get("date");
  const idx = dayIndex(date);
  if (idx === null) return send(res, 400, { error: "date" });
  const p = puzzleFor(idx);
  send(res, 200, {
    date,
    number: idx + 1,
    prompts: p.map((x) => (x.rule ? { q: x.q, src: x.src, rule: x.rule } : { q: x.q, src: x.src })),
  }, "public, max-age=60, s-maxage=600");
};
