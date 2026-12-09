// Lists the Reels still to cross-post to TikTok and YouTube Shorts, with the exact local time to
// schedule each one so it goes out when its Instagram post does (the times in api/_lib/ig-queue.json).
//   node scripts/crosspost-plan.js [days]            next N days of unposted Reels (default 3)
//   node scripts/crosspost-plan.js --done ID tiktok  record that ID is now on that platform
// State lives in social/crosspost-state.json so nothing is posted twice. Nothing here posts anything.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const QUEUE = path.join(ROOT, "api", "_lib", "ig-queue.json");
const STATE = path.join(ROOT, "social", "crosspost-state.json");
const SITE = "deepshelf.io";
const PLATFORMS = ["tiktok", "youtube"];
const TZ = "America/New_York";

function load(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return fallback; }
}

function entries() {
  const q = load(QUEUE, []);
  return Array.isArray(q) ? q : q.posts || q.queue || [];
}

// Instagram's "link in bio" means nothing on the other platforms, so point at the site instead.
function caption(c) {
  const text = String(c || "");
  // Captions that already name the site just lose the bio pointer; the rest swap it for the site.
  if (text.includes(SITE)) return text.replace(/\s*\(link in bio\)/gi, "");
  return text.replace(/\(link in bio\)/gi, "at " + SITE).replace(/link in bio/gi, "at " + SITE);
}

function youtube(c) {
  const text = caption(c);
  const line = text.split(/\n/)[0] || "";
  // Titles read best as the first sentence; fall back to the whole line.
  // Most captions carry the prompt ("name a ...") in one sentence; that makes the best title.
  const ask = line.match(/\bname [^.?!:]{10,}[.?!]?/i);
  const first = line.match(/^.{20,}?[.?!](?=\s|$)/);
  const pick = (ask && ask[0].length <= 90 && ask[0]) || (first && first[0].length <= 90 && first[0]) || line;
  const head = pick.replace(/\s*[\u{1F300}-\u{1FAFF}☀-➿]+\s*$/u, "").replace(/#\S+/g, "").trim();
  const title = head.length > 90 ? head.slice(0, 87).trimEnd() + "..." : head;
  // No hashtags in the title: typing one opens a suggestion menu that breaks the form.
  return { title: title.charAt(0).toUpperCase() + title.slice(1), description: text.replace(/\n+/g, " ") + " #shorts" };
}

function local(iso) {
  return new Date(iso).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function main(argv) {
  const state = load(STATE, { done: {} });
  if (argv[0] === "--done") {
    const [, id, platform] = argv;
    if (!entries().some((e) => e.id === id) || !PLATFORMS.includes(platform)) {
      console.error("usage: --done <queue id> <tiktok|youtube>");
      process.exit(1);
    }
    (state.done[id] = state.done[id] || {})[platform] = true;
    fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + "\n");
    console.log(`recorded ${id} on ${platform}`);
    return;
  }
  const days = Math.max(1, Number(argv[0]) || 3);
  const horizon = Date.now() + days * 864e5;
  let n = 0;
  for (const e of entries()) {
    if (Date.parse(e.at) < Date.now() || Date.parse(e.at) > horizon) continue;
    const todo = PLATFORMS.filter((p) => !(state.done[e.id] || {})[p]);
    if (!todo.length) continue;
    n++;
    console.log(`\n== ${e.id}  [${todo.join(", ")}]  schedule for ${local(e.at)} ${TZ} (${e.at})`);
    console.log(`file: ${path.join(ROOT, "public", e.video)}`);
    console.log(`tiktok description: ${caption(e.caption).replace(/\n+/g, " ")}`);
    const y = youtube(e.caption);
    console.log(`youtube title: ${y.title}\nyoutube description: ${y.description}`);
  }
  if (!n) console.log("nothing left to cross-post in that window");
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { caption, youtube };
