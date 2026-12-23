// GET /api/cron/ig-publish, called by Vercel Cron (see "crons" in vercel.json), production only.
// Posts whatever approved Instagram posts are due, and hands the same Reels to TikTok and YouTube
// (_lib/crosspost.js) at the same time; neither can hold up or fail the other. Vercel sends CRON_SECRET as a Bearer token;
// anything else gets 401, so nobody else can trigger a run.
const crypto = require("crypto");
const { send } = require("../_lib/game");
const instagram = require("../_lib/instagram");
const comments = require("../_lib/ig-comments");
const crosspost = require("../_lib/crosspost");

function authorized(req) {
  const secret = process.env.CRON_SECRET || "";
  const got = String(req.headers.authorization || "");
  const want = "Bearer " + secret;
  return secret.length >= 16 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (!authorized(req)) return send(res, 401, { error: "unauthorized" });
  const others = crosspost.run().catch((e) => ({ ok: false, problems: [String(e.message).slice(0, 200)] }));
  try {
    const report = await instagram.run();
    report.popularNoted = await instagram.notePopular(); // what's trending right now, for the weekly task
    // a few queued replies to comments on our own posts (see _lib/ig-comments.js)
    try { report.replies = await comments.replyRun(); } catch (e) { report.replies = { error: String(e.message).slice(0, 200) }; }
    report.crosspost = await others;
    console.log("ig-publish", JSON.stringify(report));
    send(res, 200, report);
  } catch (e) {
    console.error("ig-publish failed", e.message, "crosspost", JSON.stringify(await others));
    send(res, 500, { error: String(e.message).slice(0, 200) });
  }
};
