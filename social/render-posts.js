// Renders Instagram posts and captions for Deep Shelf.
//
//   node social/render-posts.js <out-dir> starter [--queue]            profile picture + the 3-post intro grid (pictures)
//   node social/render-posts.js <out-dir> week YYYY-MM-DD [--queue]     7 days of Reels starting that date
//
// Each day gets two Reels: a play-along countdown for one of that day's prompts (morning) and
// the answers to yesterday's prompt, Paperback to First Edition (evening). Sundays also get a
// "From the stacks" passage (midday). Reels are 1080 x 1920 MP4s with our own sound effects;
// each gets a track from Instagram's music library (social/music.json), which Instagram adds
// when the Reel is posted. Videos, covers and a captions.md for reviewing go to <out-dir>,
// outside the repo.
//
// --queue also schedules the posts for auto-posting: it copies each video and cover to
// public/ig/ (Instagram fetches them from the live site) and adds the post to
// api/_lib/ig-queue.json. Whatever is in the queue on main gets posted by api/cron/ig-publish.js,
// so add posts on a branch, check them, and merge it (the weekly task does this on its own).
// Queue entries whose window ended more than 4 days ago are dropped, and media files nothing in the queue uses
// are deleted.
// Needs Playwright and ffmpeg.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");
const sfx = require("./sfx");

const ROOT = path.join(__dirname, "..");
const PUZZLES = JSON.parse(fs.readFileSync(path.join(ROOT, "api/_lib/puzzles.json"), "utf8"));
const BY_DATE = new Map(PUZZLES.map((d) => [d.date, d]));
const PASSAGES = (() => {
  const src = fs.readFileSync(path.join(ROOT, "public/passages.js"), "utf8");
  return JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1));
})();
const MUSIC = JSON.parse(fs.readFileSync(path.join(__dirname, "music.json"), "utf8"));
const START = Date.UTC(2026, 11, 1);
const DAY = 86400000;
const FPS = 30;
const SITE = "deepshelf.io";
const HANDLE = "@playdeepshelf";
// Instagram now shows at most 5 hashtags per post.
const TAGS = "#deepshelf #bookstagram #booklover #booktrivia #bookgame";

const numberOf = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - START) / DAY) + 1;
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const weekday = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
// The teaser rotates through the five slots so every kind of prompt gets a turn.
const slotFor = (iso) => (numberOf(iso) * 2) % 5;
const tidy = (s) => s.replace(/--/g, "—").replace(/\.\.\.\.?/g, "…").replace(/_([^_]+)_/g, "$1");
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const musicFor = (kind, iso) => { const list = MUSIC[kind] || []; return list.length ? list[numberOf(iso) % list.length] : null; };

function tiersOf(prompt, per = 3) {
  return [0, 1, 2, 3, 4].map((t) => {
    const names = prompt.a.filter((e) => e[0] === t).map((e) => e[1]);
    return names.length ? names.slice(0, per) : ["(nobody yet)"];
  });
}

let shots = 0;
// A still picture post (social/template.html).
async function shoot(page, data, file, type = "png") {
  const url = "file://" + path.join(__dirname, "template.html") + "?n=" + (++shots) + "#" + encodeURIComponent(JSON.stringify(data));
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  await page.waitForTimeout(150);
  const square = data.kind === "avatar";
  await page.screenshot({ path: file, type, ...(type === "jpeg" ? { quality: 90 } : {}), clip: { x: 0, y: 0, width: 1080, height: square ? 1080 : 1350 } });
}

// Which page draws each kind of Reel; everything else is social/reel.html.
const PAGES = { loot: "loot.html", tierlist: "tierlist.html", bold: "bold.html" };

// A Reel (social/reel.html, or one of the edit-style pages above): every frame
// screenshotted, the sound effects synthesized, then joined by ffmpeg into an MP4 that meets
// Instagram's Reels spec (H.264, AAC 48 kHz, moov first).
async function shootReel(page, data, mp4, coverJpg) {
  const url = "file://" + path.join(__dirname, PAGES[data.kind] || "reel.html") + "?n=" + (++shots) + "#" + encodeURIComponent(JSON.stringify(data));
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  const { duration, cues, coverAt, top } = await page.evaluate(() => ({ duration: REEL.duration, cues: REEL.sfx, coverAt: REEL.cover, top: REEL.peak }));
  if (data.silent) cues.length = 0; // a silent track, for a video that gets its sound added by hand in the app
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-"));
  const frames = Math.ceil(duration * FPS);
  for (let f = 0; f < frames; f++) {
    await page.evaluate((t) => REEL.seek(t), f / FPS);
    await page.screenshot({ path: path.join(tmp, String(f).padStart(4, "0") + ".png"), type: "png" }); // lossless frames encode about 30% smaller
  }
  // the cover (the grid shows its middle 3:4): the last frame, with everything on screen, unless the page names a better moment
  await page.evaluate((t) => REEL.seek(t), coverAt ?? duration - 0.02);
  await page.screenshot({ path: coverJpg, type: "jpeg", quality: 92 });
  sfx.writeWav(path.join(tmp, "sfx.wav"), cues, frames / FPS, top);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", path.join(tmp, "%04d.png"), "-i", path.join(tmp, "sfx.wav"),
    "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-tune", "animation", "-pix_fmt", "yuv420p", "-profile:v", "high",
    "-g", String(FPS * 2), "-bf", "2", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
    "-shortest", "-movflags", "+faststart", "-use_editlist", "0", mp4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return duration;
}

// When each kind of post goes out (UTC). The publish cron runs at 13, 17 and 22 UTC
// (8 AM, noon and 5 PM in New York) and posts whatever is due. A post that is still
// unposted at its "until" time is skipped, so a late prompt teaser never goes up a day late.
const at = (iso, hh) => iso + "T" + String(hh).padStart(2, "0") + ":00:00Z";
const SLOTS = {
  prompt: (iso) => ({ at: at(iso, 13), until: at(iso, 23) }),
  passage: (iso) => ({ at: at(iso, 17), until: at(addDays(iso, 1), 12) }),
  answers: (iso) => ({ at: at(iso, 22), until: at(addDays(iso, 1), 12) }),
  loot: (iso) => ({ at: at(iso, 17), until: at(iso, 23) }),
  noon: (iso) => ({ at: at(iso, 17), until: at(iso, 23) }),
};
const QUEUE = path.join(ROOT, "api/_lib/ig-queue.json");
const IG_DIR = path.join(ROOT, "public/ig");
const KEEP_DAYS = 4; // media stays on the site this long after its window ends, then the repo drops it

// ---------- the formats Reels rotate through ----------
// Pranav (Dec 3): every Reel should be a new idea, not the same thing over and over, but make
// more of a style when it does well. So each slot draws from a pool of formats: the morning slot
// teases today's prompt, the noon and evening slots reveal one of yesterday's. A format never
// follows itself, the least recently used one goes next, and social/formats.json weights the
// draw (the weekly task raises the weight of formats whose posts do well and lowers flops).
// To add a format: a page (see PAGES), an entry here, and a line in formats.json.
const NAMES = ["Paperback", "Library Copy", "Hardcover", "Signed Copy", "First Edition"];
const full = (p) => [0, 1, 2, 3, 4].every((t) => p.a.some((e) => e[0] === t));
const firstOf = (p, t) => (p.a.find((e) => e[0] === t) || [])[1];
const EDIT_TAGS = "#deepshelf #booktok #bookstagram #booktrivia";
const FORMATS = {
  // morning: today's prompt (only its Paperback answer is ever shown)
  countdown: { slot: "today", music: "prompt", ok: () => true, make: (p, iso) => ({
    title: "prompt countdown",
    data: { kind: "prompt", seed: numberOf(iso), number: numberOf(iso), slot: slotFor(iso) + 1, q: p.q, common: firstOf(p, 0) },
    caption: [`${p.q}. You've got 10 seconds. ⏱️`, ``,
      `Everyone says ${firstOf(p, 0)}. Can you find a First Edition? Drop your rarest answer in the comments, then play today's full shelf free (link in bio).`, ``, TAGS] }) },
  "bold-today": { slot: "today", ok: () => true, make: (p, iso) => ({
    title: "bold type: everyone says, go rarer",
    data: { kind: "bold", mode: "today", seed: numberOf(iso), q: p.q, common: firstOf(p, 0) },
    caption: [`${lowerFirst(p.q)}. everyone says ${firstOf(p, 0)}. go rarer 👇`, ``, `today's shelf is live at ${SITE} (link in bio)`, ``, EDIT_TAGS] }) },
  // noon and evening: one of yesterday's prompts, now that its day is over
  ladder: { slot: "reveal", music: "answers", ok: () => true, make: (p, iso) => {
    const tiers = tiersOf(p);
    return { title: "answers ladder",
      data: { kind: "reveal", seed: numberOf(iso) + 50, number: numberOf(iso) - 1, q: p.q, tiers, total: p.a.length },
      caption: [`Yesterday's shelf: ${lowerFirst(p.q)}. Here's how rare it got.`, ``,
        ...tiers.map((names, t) => `${NAMES[t]}: ${names.join(", ")}`), ``,
        `${p.a.length} right answers in all. Which one did you get? A new shelf every day, link in bio.`, ``, TAGS] };
  } },
  loot: { slot: "reveal", ok: full, make: (p, iso) => ({
    title: "loot drop (First Edition hidden)",
    data: { kind: "loot", seed: numberOf(iso), q: p.q, picks: [0, 1, 2, 3].map((t) => firstOf(p, t)) },
    caption: [`${lowerFirst(p.q)}. the last one's a first edition. name one 👇`, ``, `a new shelf every day at ${SITE}`, ``, EDIT_TAGS] }) },
  tierlist: { slot: "reveal", ok: full, make: (p, iso) => ({
    title: "rarity tier list (S tier hidden)",
    data: { kind: "tierlist", seed: numberOf(iso) + 20, q: p.q, tiers: tiersOf(p, 2).slice(0, 4) },
    caption: [`rarity tier list: ${lowerFirst(p.q)}. who's S tier? 👇`, ``, `rank your own answers every day at ${SITE}`, ``, "#deepshelf #booktok #bookstagram #tierlist"] }) },
  bold: { slot: "reveal", ok: full, make: (p, iso) => {
    const picks = [0, 1, 2, 3, 4].map((t) => firstOf(p, t));
    return { title: "bold type: everyone said, almost nobody said",
      data: { kind: "bold", mode: "reveal", seed: numberOf(iso) + 30, q: p.q, picks },
      caption: [`${lowerFirst(p.q)}. everyone said ${picks[0]}. almost nobody said ${picks[4]}. would you have? 👇`, ``, `a new shelf every day at ${SITE}`, ``, EDIT_TAGS] };
  } },
};
const WEIGHTS = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "formats.json"), "utf8")).weights || {}; } catch (e) { return {}; } })();
// Picks the format for one slot. `history` is every format used so far, oldest first.
function pickFormat(slot, history, ok, avoid = []) {
  const pool = Object.keys(FORMATS).filter((f) => FORMATS[f].slot === slot && (WEIGHTS[f] ?? 1) > 0 && ok(f) && !avoid.includes(f));
  if (!pool.length) return null;
  const gap = (f) => { const i = history.lastIndexOf(f); return i < 0 ? history.length + 3 : history.length - i; };
  const last = history[history.length - 1];
  const choices = pool.length > 1 ? pool.filter((f) => f !== last) : pool;
  return choices.map((f) => [f, (WEIGHTS[f] ?? 1) * gap(f)]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

async function main() {
  const args = process.argv.slice(2);
  const queue = args.includes("--queue");
  const beat = args.includes("--beat"), dry = args.includes("--dry");
  const pos = args.filter((a) => !["--queue", "--beat", "--dry"].includes(a));
  const [out, mode] = pos, sampleOf = mode === "sample" ? pos[2] : null, from = mode === "sample" ? pos[3] : pos[2];
  if (!out || !["starter", "week", "loot", "sample"].includes(mode) || (mode !== "starter" && !/^\d{4}-\d{2}-\d{2}$/.test(from || ""))
      || (mode === "sample" && (!FORMATS[sampleOf] || queue))) {
    console.error("usage: node social/render-posts.js <out-dir> starter | week YYYY-MM-DD [--queue | --dry] | loot YYYY-MM-DD [--beat | --queue]\n" +
      "       node social/render-posts.js <out-dir> sample <format> YYYY-MM-DD    (one Reel of a format, for checking; formats: " + Object.keys(FORMATS).join(", ") + ")");
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  const reelPage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const posts = []; // {id, title, data, caption, reel?, music?, at?, until?}
  const md = [];

  if (mode === "starter") {
    const ex = BY_DATE.get("2026-12-03").prompts[3]; // "Name a monster from Greek myth", a day that is already over
    await shoot(page, { kind: "avatar", seed: 3 }, path.join(out, "profile-picture.png"));
    md.push(`# Deep Shelf: starter posts`, ``, `profile-picture.png is the profile picture. The posts go up in the order 3, 2, 1, so the intro ends up first on the grid.`, ``);
    // Posted in this order, one after another in the next publish run. (They first went up on Dec 3, 2026
    // as starter-*, then were reposted as welcome-* to show deepshelf.io; Instagram can't edit a posted picture.)
    posts.push({ id: "welcome-3-play", title: "3-play (goes up first)", data: { kind: "cta", seed: 13 }, caption: [
      `A new shelf of prompts every day. Play in your browser: ${SITE}`, ``, `Share your result and tag ${HANDLE}.`, ``, TAGS] });
    posts.push({ id: "welcome-2-how-it-works", title: "2-how-it-works", data: { kind: "how", seed: 12, q: ex.q, tiers: tiersOf(ex, 2) }, caption: [
      `Everyone says Medusa. Who says Empusa?`, ``,
      `Every correct answer counts in Deep Shelf, but common answers get you a Paperback and the deep cuts get you a First Edition. Your score is how many shelves deep you sink.`, ``,
      `What is the rarest Greek monster you can name? Comments are open.`, ``, TAGS] });
    posts.push({ id: "welcome-1-intro", title: "1-intro (goes up last)", data: { kind: "intro", seed: 11 }, caption: [
      `Meet Deep Shelf: a daily game for people who read.`, ``,
      `Every day there are 5 prompts, like "Name a monster from Greek myth." You get 20 seconds each. Any right answer counts, but the rarer it is, the better the copy you earn, from Paperback all the way to First Edition.`, ``,
      `Free, no app, no sign-up. Link in bio.`, ``, TAGS] });
  } else if (mode === "sample") {
    // one Reel of one format for that day, as the week would make it, without queueing it
    const today = FORMATS[sampleOf].slot === "today", d = BY_DATE.get(today ? from : addDays(from, -1));
    if (!d) throw new Error("no puzzle written for that day");
    const p = today ? d.prompts[slotFor(from)] : d.prompts.filter((p) => FORMATS[sampleOf].ok(p)).sort((a, b) => b.a.length - a.a.length)[0];
    const made = FORMATS[sampleOf].make(p, from);
    md.push(`# Sample ${sampleOf}: ${weekday(from)}`, ``);
    posts.push({ id: `${from}-sample-${sampleOf}`, title: made.title, reel: true, music: FORMATS[sampleOf].music ? musicFor(FORMATS[sampleOf].music, from) : null, data: made.data, caption: made.caption });
  } else if (mode === "loot") {
    // The edit-style "loot drop" (social/loot.html) for one day. The copies Pranav posts by hand
    // (adding a trending sound in each app) are silent; --beat puts our own hardstyle beat in the
    // file, and --queue (which implies --beat) also queues it for Instagram at noon New York time. The prompt is yesterday's (so nothing spoils a live
    // shelf): the most-answered one that isn't in today's answers Reel, with all five tiers filled.
    const y = addDays(from, -1), d = BY_DATE.get(y);
    if (!d) throw new Error("no puzzle written for " + y);
    const skip = slotFor(y), full = (p) => [0, 1, 2, 3, 4].every((t) => p.a.some((e) => e[0] === t));
    const p = d.prompts.filter((p, i) => i !== skip && full(p)).sort((a, b) => b.a.length - a.a.length)[0];
    if (!p) throw new Error("no prompt with all five tiers on " + y);
    const picks = [0, 1, 2, 3].map((t) => p.a.find((e) => e[0] === t)[1]);
    const withBeat = beat || queue;
    md.push(`# Deep Shelf loot drop: ${weekday(from)}`, ``, withBeat ? `Our own hardstyle beat is in the file.`
      : `Silent, so you can add a trending sound in the app. The cuts are on a 150 BPM grid (hardstyle's tempo): start the sound so its drop hits at 0:04, when the first book bursts out.`, ``,
      `The hidden First Edition answers (for replying to comments): ${p.a.filter((e) => e[0] === 4).slice(0, 6).map((e) => e[1]).join(", ")}.`, ``);
    posts.push({ id: `${from}-loot`, format: "loot", title: `${weekday(from)}: loot drop`, reel: true, ...SLOTS.loot(from),
      data: { kind: "loot", seed: numberOf(from), q: p.q, picks, silent: !withBeat }, caption: [
      `${lowerFirst(p.q)}. the last one's a first edition. name one 👇`, ``,
      `a new shelf every day at ${SITE}`, ``, `#deepshelf #booktok #bookstagram #booktrivia`] });
  } else {
    md.push(`# Deep Shelf reels: week of ${weekday(from)}`, ``,
      `Each day: a Reel teasing today's prompt in the morning (about 8 AM New York time), then two revealing yesterday's answers, around noon and in the evening (about 5 PM). Sundays add a **passage** around noon. The formats rotate (see FORMATS in render-posts.js), so no Reel repeats the one before it.`, ``,
      `Countdown, ladder and passage Reels have our own sound effects plus a track from Instagram's library, added when the Reel posts (so it isn't in the file). The edit-style ones carry our own hardstyle beat in the file.`, ``);
    // what already ran or is queued before this week, so the rotation carries on from it
    const before = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
    const { formatOf } = require("../api/_lib/instagram");
    const history = before.filter((e) => e.at < at(from, 0) && e.video).sort((a, b) => a.at.localeCompare(b.at)).map(formatOf);
    const add = (iso, n, f, p, when) => {
      const made = FORMATS[f].make(p, iso);
      history.push(f);
      posts.push({ id: `${iso}-${n}-${f}`, format: f, title: `${weekday(iso)}, ${["", "morning", "noon", "evening"][n]}: ${made.title}`, reel: true,
        music: FORMATS[f].music ? musicFor(FORMATS[f].music, iso) : null, ...when, data: made.data, caption: made.caption });
    };
    for (let i = 0; i < 7; i++) {
      const iso = addDays(from, i), d = BY_DATE.get(iso), yIso = addDays(iso, -1), y = BY_DATE.get(yIso);
      if (!d) { md.push(`## ${weekday(iso)}`, ``, `No puzzle written for this day yet, so no posts.`, ``); continue; }
      // morning: today's teaser prompt
      const tp = d.prompts[slotFor(iso)];
      const fm = pickFormat("today", history, (f) => FORMATS[f].ok(tp));
      if (fm) add(iso, 1, fm, tp, SLOTS.prompt(iso));
      if (new Date(iso + "T00:00:00Z").getUTCDay() === 0) {
        const ps = PASSAGES[(numberOf(iso) - 1) % PASSAGES.length];
        posts.push({ id: `${iso}-2-passage`, format: "passage", title: `${weekday(iso)}, noon: passage`, reel: true, music: musicFor("passage", iso), ...SLOTS.passage(iso),
          data: { kind: "passage", seed: numberOf(iso) + 90, text: tidy(ps.text), author: ps.author, book: ps.book, year: ps.year }, caption: [
          `From the stacks: ${ps.author}, ${ps.book} (${ps.year}).`, ``, ps.note, ``,
          `Finish each day's shelf to unlock a passage like this. Link in bio.`, ``, TAGS] });
      }
      if (!y) continue;
      // evening: yesterday's teaser, answered; noon: yesterday's most-answered other prompt
      const ep = y.prompts[slotFor(yIso)];
      const np = y.prompts.filter((p, k) => k !== slotFor(yIso) && full(p)).sort((a, b) => b.a.length - a.a.length)[0];
      const fn = np ? pickFormat("reveal", history, (f) => FORMATS[f].ok(np)) : null;
      if (fn) add(iso, 2, fn, np, SLOTS.noon(iso));
      const fe = ep ? pickFormat("reveal", history, (f) => FORMATS[f].ok(ep), fn ? [fn] : []) : null;
      if (fe) add(iso, 3, fe, ep, SLOTS.answers(iso));
    }
  }

  if (dry) { // just the plan: which format and prompt each slot gets
    for (const p of posts) console.log(p.at || "", p.id.padEnd(28), (p.data.q || p.data.book || "").slice(0, 50));
    await browser.close();
    return;
  }
  for (const p of posts) {
    p.caption = p.caption.join("\n");
    if (p.reel) {
      const mp4 = path.join(out, p.id + ".mp4"), cover = path.join(out, p.id + "-cover.jpg");
      const secs = await shootReel(reelPage, p.data, mp4, cover);
      md.push(`## ${p.id}.mp4`, `${p.title} · ${secs.toFixed(1)} s · music: ${p.music ? `${p.music.title} by ${p.music.artist} ([listen](https://www.instagram.com/reels/audio/${p.music.id}/))` : "none"}`, "```", p.caption, "```", ``);
      if (queue) {
        fs.mkdirSync(IG_DIR, { recursive: true });
        fs.copyFileSync(mp4, path.join(IG_DIR, p.id + ".mp4"));
        fs.copyFileSync(cover, path.join(IG_DIR, p.id + "-cover.jpg"));
      }
      console.log("rendered", p.id, secs.toFixed(1) + "s", Math.round(fs.statSync(mp4).size / 1024) + " KB");
    } else {
      await shoot(page, p.data, path.join(out, p.id + ".png"));
      md.push(`## ${p.id}.png`, p.title, "```", p.caption, "```", ``);
      if (queue) {
        fs.mkdirSync(IG_DIR, { recursive: true });
        await shoot(page, p.data, path.join(IG_DIR, p.id + ".jpg"), "jpeg");
      }
    }
  }
  fs.writeFileSync(path.join(out, "captions.md"), md.join("\n"));
  await browser.close();

  if (queue) {
    let q = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
    const now = new Date().toISOString();
    // a re-rendered week replaces whatever was queued for its days (their formats may have changed)
    if (mode === "week") { const days = new Set(posts.map((p) => p.id.slice(0, 10))); q = q.filter((e) => !days.has(e.id.slice(0, 10))); }
    for (const p of posts) {
      const item = p.reel
        ? { id: p.id, ...(p.format ? { format: p.format } : {}), video: `ig/${p.id}.mp4`, cover: `ig/${p.id}-cover.jpg`, music: p.music || null, caption: p.caption, at: p.at || now, until: p.until || null }
        : { id: p.id, image: `ig/${p.id}.jpg`, caption: p.caption, at: p.at || now, until: p.until || null };
      const i = q.findIndex((e) => e.id === p.id);
      if (i >= 0) q[i] = item; else q.push(item);
    }
    // drop old entries and any media file nothing in the queue still uses
    const cutoff = Date.now() - KEEP_DAYS * DAY;
    q = q.filter((e) => Date.parse(e.until || e.at) > cutoff);
    q.sort((a, b) => a.at.localeCompare(b.at));
    fs.writeFileSync(QUEUE, JSON.stringify(q, null, 1) + "\n");
    const used = new Set(q.flatMap((e) => [e.image, e.video, e.cover].filter(Boolean).map((f) => path.basename(f))));
    for (const f of fs.readdirSync(IG_DIR)) if (!used.has(f)) fs.rmSync(path.join(IG_DIR, f));
    console.log("queued", posts.length, "posts; the queue now holds", q.length);
  }
  console.log("wrote", fs.readdirSync(out).length, "files to", out);
}
main().catch((e) => { console.error(e); process.exit(1); });
