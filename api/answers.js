// GET /api/answers?date=YYYY-MM-DD
// Every answer on each of the day's shelves, rarest first, for the results page.
// Only the display name, tier and where it comes from go out, never the other accepted spellings.
const { dayIndex, puzzleFor, send, rateLimited } = require("./_lib/game");

const { unpack } = require("./_lib/unlimited");

module.exports = (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  const url = new URL(req.url, "http://x");
  const idx = dayIndex(url.searchParams.get("date"));
  const token = req.headers?.["x-round"];
  const round = token ? unpack(token) : null;
  if (token && !round) return send(res, 403, { error: "round" });
  if (idx === null) return send(res, 400, { error: "date" });
  const prompts = (round || puzzleFor(idx)).map((p) =>
    p.a.map((e) => (p.from && p.from[e[1]] ? [e[0], e[1], p.from[e[1]]] : [e[0], e[1]]))
      .sort((x, y) => y[0] - x[0] || x[1].localeCompare(y[1])));
  send(res, 200, { prompts }, round ? "no-store" : "public, max-age=300, s-maxage=3600");
};
