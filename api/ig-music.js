// GET /api/ig-music?q=lofi   (no q: Instagram's popular list; ?seen=1: what the publish runs have seen on it)
// Searches Instagram's music library for tracks that can be attached to the Deep Shelf Reels.
// The weekly post task uses it (through the Vercel connector) to pick a track for each reel,
// since the cloud workspace can't reach Instagram itself. Track names only; never the token.
const { send, rateLimited } = require("./_lib/game");
const instagram = require("./_lib/instagram");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (rateLimited(req, 10)) return send(res, 429, { error: "slow down" });
  const url = new URL(req.url, "http://x");
  // ?seen=1: every track the publish runs have seen on Instagram's popular list (see notePopular)
  if (url.searchParams.get("seen")) {
    try { return send(res, 200, { seen: await instagram.seenPopular() }, "public, s-maxage=600"); }
    catch (e) { return send(res, 503, { error: "store" }); }
  }
  const q = String(url.searchParams.get("q") || "").trim();
  if (q.length > 40 || /[^\p{L}\p{N} '&-]/u.test(q)) return send(res, 400, { error: "q" });
  try {
    send(res, 200, { q, tracks: await instagram.searchMusic(q, q ? 1 : 3) }, "public, s-maxage=3600");
  } catch (e) {
    send(res, 503, { error: "instagram" });
  }
};
