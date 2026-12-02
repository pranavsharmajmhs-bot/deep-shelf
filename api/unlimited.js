// GET /api/unlimited
// The prompts for unlimited mode (questions only, never answers). Guesses go to
// /api/guess with {id, guess} and reveals to /api/reveal?id=.
const { unlimitedPool, send } = require("./_lib/game");

module.exports = (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  send(res, 200, { prompts: unlimitedPool().map(({ id, p }) => ({ id, q: p.q, src: p.src })) }, "public, max-age=300, s-maxage=600");
};
