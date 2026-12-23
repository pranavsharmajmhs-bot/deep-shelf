// GET /api/today?date=YYYY-MM-DD
// Returns the prompts for that day, never the answers. `next` names one author, book world or myth
// on the following day's shelf (never the prompt itself), for the results page to look forward to.
const { dayIndex, puzzleFor, send } = require("./_lib/game");

const BROAD = /^(any )?books?\b|^famous/i; // "Books and comics" gives nobody a reason to come back
const teaser = (prompts) => (prompts.map((x) => x.src).find((s) => s && !BROAD.test(s) && s.length <= 40) || undefined);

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
    next: teaser(puzzleFor(idx + 1)),
    prompts: p.map((x) => (x.rule ? { q: x.q, src: x.src, rule: x.rule } : { q: x.q, src: x.src })),
  }, "public, max-age=60, s-maxage=600");
};
