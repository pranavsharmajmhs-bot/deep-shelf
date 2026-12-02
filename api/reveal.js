// GET /api/reveal?date=YYYY-MM-DD&i=0, or ?id=<unlimited prompt id>
// After a prompt ends, shows a few of the rarest and most common answers.
const { dayIndex, puzzleFor, promptById, send, rateLimited } = require("./_lib/game");

module.exports = (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req)) return send(res, 429, { error: "slow down" });
  const url = new URL(req.url, "http://x");
  let p;
  if (url.searchParams.has("id")) {
    p = promptById(url.searchParams.get("id"));
    if (!p) return send(res, 400, { error: "prompt" });
  } else {
    const idx = dayIndex(url.searchParams.get("date"));
    if (idx === null) return send(res, 400, { error: "date" });
    const day = puzzleFor(idx), i = Number(url.searchParams.get("i"));
    if (!Number.isInteger(i) || i < 0 || i >= day.length) return send(res, 400, { error: "prompt" });
    p = day[i];
  }
  const by = (t) => p.a.filter((e) => e[0] === t).map((e) => e[1]);
  send(res, 200, {
    deep: by(4).concat(by(3)).slice(0, 6),
    common: by(0).concat(by(1)).slice(0, 4),
    total: p.a.length,
  }, "public, max-age=60, s-maxage=600");
};
