// GET /api/reveal?date=YYYY-MM-DD&i=0
// After a prompt ends, shows a few of the rarest and most common answers.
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
  const p = (round || puzzleFor(idx));
  const i = Number(url.searchParams.get("i"));
  if (!Number.isInteger(i) || i < 0 || i >= p.length) return send(res, 400, { error: "prompt" });
  const by = (t) => p[i].a.filter((e) => e[0] === t).map((e) => e[1]);
  send(res, 200, {
    deep: by(4).concat(by(3)).slice(0, 6),
    common: by(0).concat(by(1)).slice(0, 4),
    total: p[i].a.length,
  }, round ? "no-store" : "public, max-age=60, s-maxage=600");
};
