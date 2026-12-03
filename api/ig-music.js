// GET /api/ig-music?q=lofi
// Searches Instagram's music library for tracks that can be attached to the Deep Shelf Reels.
// The weekly post task uses it (through the Vercel connector) to pick a track for each reel,
// since the cloud workspace can't reach Instagram itself. Track names only; never the token.
const { send, rateLimited } = require("./_lib/game");
const instagram = require("./_lib/instagram");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 10)) return send(res, 429, { error: "slow down" });
  const url = new URL(req.url, "http://x");
  const q = String(url.searchParams.get("q") || "").trim();
  if (q.length > 40 || /[^\p{L}\p{N} '&-]/u.test(q)) return send(res, 400, { error: "q" });
  try {
    send(res, 200, { q, tracks: await instagram.searchMusic(q) }, "public, s-maxage=3600");
  } catch (e) {
    send(res, 503, { error: "instagram" });
  }
};
