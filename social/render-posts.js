// Renders Instagram posts and captions for Deep Shelf.
//
//   node social/render-posts.js <out-dir> starter [--queue]            profile picture + the 3-post intro grid (pictures)
//   node social/render-posts.js <out-dir> week YYYY-MM-DD [--queue]     7 days of Reels starting that date
//
// Each day gets three Reels: one teasing one of that day's prompts (morning) and two revealing
// yesterday's answers (noon and evening), in formats that rotate (see FORMATS). Sundays also get a
// "From the stacks" passage (midday). Reels are 1080 x 1920 HD MP4s with our own sound effects;
// each also gets its own track from Instagram's music library (social/music.json), never one
// another Reel has used, which Instagram adds when the Reel is posted. Videos, covers and a
// captions.md for reviewing go to <out-dir>, outside the repo.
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
// Which of a day's five prompts its morning Reel teases (and the next evening's Reel answers).
// It used to rotate through the five slots. Over the first 58 Reels the prompt mattered as much as the
// format: every "a book with X in its title" Reel got 530+ views (median 1,304), while "a book by
// <author>" had a median of 154 and one book's cast 203, because anyone can play the first kind and only
// a reader of that book can play the others. So every other day teases the title prompt, and the days
// between draw from the rest, leaning toward the prompts most people can answer.
const TOPIC_WEIGHT = { title: 3, myth: 1.5, open: 1.5, cast: 1, author: 0 };
function topicOf(q) {
  const s = String(q).toLowerCase();
  if (/\bin its title\b/.test(s)) return "title";
  if (/\b(myth|gods?|goddess|titan|folklore|legends?|muses|olympian|arabian nights|ramayana|shahnameh|round table)\b/.test(s)) return "myth";
  if (/^name an? (book|novel|story|play|mystery|poem)\b.*\bby\b/.test(s)) return "author";
  if (/^name (a|an|the|someone|one)\b.*\b(character (in|from)|character$|member of|cat$)/.test(s)) return "cast";
  return "open";
}
const NEW_TEASER_FROM = "2026-12-24"; // days before this were teased by the old rotation, and their reveals must match
const teaserCache = new Map();
function slotFor(iso) {
  if (iso < NEW_TEASER_FROM) return (numberOf(iso) * 2) % 5;
  if (teaserCache.has(iso)) return teaserCache.get(iso);
  const day = BY_DATE.get(iso);
  if (!day) return (numberOf(iso) * 2) % 5;
  const usable = day.prompts.map((p, i) => ({ i, topic: topicOf(p.q), p })).filter((x) => [0, 1, 2, 3, 4].every((t) => x.p.a.some((e) => e[0] === t)));
  const title = usable.find((x) => x.topic === "title"), rest = usable.filter((x) => x.topic !== "title");
  let pick = title;
  if (!title || (numberOf(iso) % 2 === 1 && rest.length)) {
    let r = rnd(iso, 7, "teaser") * rest.reduce((a, x) => a + TOPIC_WEIGHT[x.topic], 0);
    pick = rest.find((x) => (r -= TOPIC_WEIGHT[x.topic]) <= 0) || rest[rest.length - 1];
  }
  const slot = pick ? pick.i : (numberOf(iso) * 2) % 5;
  teaserCache.set(iso, slot);
  return slot;
}
const tidy = (s) => s.replace(/--/g, "—").replace(/\.\.\.\.?/g, "…").replace(/_([^_]+)_/g, "$1");
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
// Every Reel gets its own track, never one another Reel has had (Pranav, Dec 5: "dont reuse
// audios between reels. make them catchy"), and only trending ones (Pranav, Dec 7: "make sure to
// only use tranding audios"): tracks tagged "trending" come from Instagram's popular list. A post
// keeps the trending track it already has when it is re-rendered; otherwise it takes an unused
// trending track, trying the format's moods first. Only when every trending track is taken does it
// fall back to the rest of the pool, and the weekly task swaps those for new hits before they post
// (see "Music" in social/README.md). `taken` holds the tracks given out in this run; `release` the
// posts being re-rendered, whose tracks are free again. --queue records the choices in music.json.
function trackFor(id, moods, iso, n, taken, release = new Set()) {
  const used = MUSIC.used || {}, deny = MUSIC.deny || {};
  const mine = Object.keys(used).find((tid) => used[tid] === id);
  const had = mine && MUSIC.tracks.find((t) => t.id === mine);
  const hot = (t) => t.moods.includes("trending");
  if (had && hot(had) && !taken.has(had.id)) { taken.add(had.id); return had; }
  const free = (t) => (!used[t.id] || release.has(used[t.id]) || used[t.id] === id) && !taken.has(t.id) && !deny[t.id];
  // calm tracks (tagged "chill") are for the Sunday passage: a format that doesn't ask for them
  // only gets one when nothing else is free at all
  const calm = (t) => t.moods.includes("chill") && !moods.includes("chill");
  for (const [pi, pool] of [MUSIC.tracks.filter(hot), MUSIC.tracks].entries()) {
    for (const m of [...moods, null]) {
      const list = pool.filter((t) => free(t) && (m === null || t.moods.includes(m)) && !(calm(t) && !(pi === 1 && m === null)));
      if (!list.length) continue;
      const t = list[Math.floor(rnd(iso, n, id + (m || "")) * list.length)];
      taken.add(t.id);
      return t;
    }
  }
  throw new Error("every track in social/music.json has been used: add more (GET /api/ig-music, see its _about)");
}
const trackInfo = (t) => (t ? { id: t.id, title: t.title, artist: t.artist } : null);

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
// the settings skit.html can play in, for each slot (see sceneFor in main)
const SKIT_SCENES = { today: ["court", "library", "diner", "lab", "kitchen", "class", "bedroom"], reveal: ["bridge", "vip", "gameshow", "dinner", "class", "bedroom", "lockers", "office"] };
const PAGES = { loot: "loot.html", tierlist: "tierlist.html", bold: "bold.html", boss: "boss.html", rarer: "rarer.html", chat: "chat.html", skit: "skit.html", appraisal: "appraisal.html",
  build: "build.html", planets: "planets.html", platform: "platform.html", huss: "huss.html", town: "town.html", speedrun: "speedrun.html", shift: "shift.html", texts: "texts.html", npc: "npc.html", drivethru: "drivethru.html" };
// Seconds of build-up cut from the front. These pages put their first answer on screen at 6 s, but the
// average viewer had left by 5 to 8 s; the skits, which start on people talking, hold for 11. So the video
// starts this far into the page, with the prompt already up and the first answer about 3 s away.
const LEAD = { loot: 3, tierlist: 3.8, boss: 3, chat: 2.4, speedrun: 4.3, appraisal: 3, build: 3, shift: 4.2 };
const GL_PAGES = new Set(["build", "platform", "huss", "town"]); // three.js pages (see glBrowser in main)

// A Reel (social/reel.html, or one of the edit-style pages above): every frame
// screenshotted, the sound effects synthesized, then joined by ffmpeg into an MP4 that meets
// Instagram's Reels spec (H.264, AAC 48 kHz, moov first).
// Voiced skits (huss.html) say their lines with Kokoro TTS (social/tts.py). Each line is pitched and
// sped up a touch (like the sped-up narrator edits of the "in this town" trend) and the page gets
// the lengths back as data.vo, so it can time its shots and captions to the voice.
const VOICE_RATE = 1.1;
function makeVoice(data, tmp) {
  const raw = JSON.parse(execFileSync("python3", [path.join(__dirname, "tts.py"), tmp, JSON.stringify(data.voice)], { encoding: "utf8", maxBuffer: 1 << 24 }).trim().split("\n").pop());
  return raw.map(([file, secs], i) => {
    const out = path.join(tmp, `v${i}.wav`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-af", `asetrate=24000*${VOICE_RATE},aresample=48000,highpass=f=90,acompressor=threshold=-18dB:ratio=3:makeup=4`, "-ac", "2", out]);
    return { file: out, text: data.voice[i][2], dur: +(secs / VOICE_RATE).toFixed(3) };
  });
}

async function shootReel(page, data, mp4, coverJpg) {
  let lines = null, vtmp = null;
  if (data.voice) {
    vtmp = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
    lines = makeVoice(data, vtmp);
    data = { ...data, voice: undefined, vo: lines.map(({ text, dur }) => ({ text, dur })) };
  }
  const url = "file://" + path.join(__dirname, PAGES[data.kind] || "reel.html") + "?n=" + (++shots) + "#" + encodeURIComponent(JSON.stringify(data));
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  const lead = LEAD[data.kind] || 0;
  let { duration, cues, coverAt, top, crf, voice } = await page.evaluate(() => ({ duration: REEL.duration, cues: REEL.sfx, coverAt: REEL.cover, top: REEL.peak, crf: REEL.crf, voice: REEL.voice }));
  coverAt = coverAt ?? duration - 0.02;
  duration -= lead;
  if (lead) cues = [{ t: 0, kind: "impact", n: 0 }, ...cues.filter((c) => c.t > lead).map((c) => ({ ...c, t: +(c.t - lead).toFixed(3) }))];
  if (data.silent) cues.length = 0; // a silent track, for a video that gets its sound added by hand in the app
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-"));
  const frames = Math.ceil(duration * FPS);
  for (let f = 0; f < frames; f++) {
    await page.evaluate((t) => REEL.seek(t), lead + f / FPS);
    await page.screenshot({ path: path.join(tmp, String(f).padStart(4, "0") + ".png"), type: "png" }); // lossless frames encode about 30% smaller
  }
  // the cover (the grid shows its middle 3:4): the last frame, with everything on screen, unless the page names a better moment
  await page.evaluate((t) => REEL.seek(t), coverAt);
  await page.screenshot({ path: coverJpg, type: "jpeg", quality: 92 });
  sfx.writeWav(path.join(tmp, "sfx.wav"), cues, frames / FPS, top);
  if (lines && voice && voice.length) {
    // the voice over the sound effects: each line delayed to its start, all mixed, voice on top
    const ins = [], parts = [];
    voice.forEach((v, i) => { ins.push("-i", lines[v.line].file); const ms = Math.round(v.t * 1000); parts.push(`[${i + 1}:a]adelay=${ms}|${ms}[d${i}]`); });
    const mix = `${parts.join(";")};${voice.map((_, i) => `[d${i}]`).join("")}amix=inputs=${voice.length}:normalize=0[vo];[0:a]volume=0.55[fx];[fx][vo]amix=inputs=2:normalize=0,alimiter=limit=0.95,apad[a]`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(tmp, "sfx.wav"), ...ins, "-filter_complex", mix, "-map", "[a]", "-t", String(frames / FPS), "-ar", "48000", "-ac", "2", path.join(tmp, "mix.wav")]);
    fs.renameSync(path.join(tmp, "mix.wav"), path.join(tmp, "sfx.wav"));
  }
  if (vtmp) fs.rmSync(vtmp, { recursive: true, force: true });
  // HD (Pranav, Dec 5: "make every single one hd"): full 1080 x 1920 at a high quality setting.
  // Instagram re-encodes every upload, so a rich source survives that far better; at the old
  // setting (CRF 23) the flatter Reels came out near 1.4 Mbps and looked soft once posted.
  // A 3D page whose whole picture moves every frame (build.html) asks for a slightly higher CRF
  // through REEL.crf, which keeps it sharp but stops the file running past Instagram-friendly sizes.
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", path.join(tmp, "%04d.png"), "-i", path.join(tmp, "sfx.wav"),
    "-c:v", "libx264", "-preset", "slow", "-crf", process.env.X264_CRF || String(crf || 15), "-tune", "animation", "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.2",
    "-maxrate", "20M", "-bufsize", "40M", "-g", String(FPS * 2), "-bf", "2", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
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
// more of a style when it does well; and no two Reels should look the same or feel copy-pasted,
// with more of them entertainment rather than ads. So each slot draws from a pool of formats:
// the morning slot teases today's prompt, the noon and evening slots reveal one of yesterday's.
// A format never follows itself or repeats within a day, the least recently used one tends to go
// next (with a little day-by-day shuffle so the week has no fixed pattern), and
// social/formats.json weights the draw (the weekly task raises formats that do well and lowers
// flops). On top of that every Reel gets a look number, one more than the last Reel of its
// format, which its page and caption use to pick colours, backdrop, wording and ending (see
// Kit.pick in kit.js), so two Reels of one format never match.
// To add a format: a page (see PAGES), an entry here, and a line in formats.json.
const NAMES = ["Paperback", "Library Copy", "Hardcover", "Signed Copy", "First Edition"];
const full = (p) => [0, 1, 2, 3, 4].every((t) => p.a.some((e) => e[0] === t));
const firstOf = (p, t) => (p.a.find((e) => e[0] === t) || [])[1];
const allOf = (p, t) => p.a.filter((e) => e[0] === t).map((e) => e[1]);
// one answer per tier; the look decides which one, so the same prompt never gives the same five
const picksOf = (p, look) => [0, 1, 2, 3, 4].map((t) => { const l = allOf(p, t); return l[(look + t) % Math.min(3, l.length)]; });
const pickL = (list, look, salt = 0) => list[(((look + salt) % list.length) + list.length) % list.length];
const EDIT_TAGS = "#deepshelf #booktok #bookstagram #booktrivia";
// the last line of an edit-style caption. It used to be empty two times in five; but only about 1 viewer in
// 150 ever reached the site, and nothing in a clip says it comes from a game, so now it always says so.
const soft = (look) => ["", pickL([`it's a free daily game, link in bio`, `new shelf daily, link in bio`, `there's a new one every day, link in bio`, `play it free at ${SITE}`, `the game's in bio, it's free`], look)];
// "the The Big Bad Wolf train" reads wrong: drop a leading "The" inside a sentence
const bare = (s) => String(s).replace(/^the /i, "");
const FORMATS = {
  // morning: today's prompt (only its Paperback answers are ever shown)
  countdown: { slot: "today", moods: ["game", "hype", "pop"], ok: () => true, make: (p, iso, look) => ({
    title: "prompt countdown",
    data: { kind: "prompt", seed: numberOf(iso), look, number: numberOf(iso), slot: slotFor(iso) + 1, q: p.q, common: firstOf(p, 0) },
    caption: pickL([
      [`${p.q}. You've got 10 seconds. ⏱️`, ``, `Everyone says ${firstOf(p, 0)}. Can you find a First Edition? Drop your rarest answer in the comments, then play today's full shelf free (link in bio).`],
      [`10 seconds: ${lowerFirst(p.q)}. ⏱️`, ``, `${firstOf(p, 0)} is the one everybody gets. Rarest answer in the comments gets bragging rights. Today's full shelf is free, link in bio.`],
      [`${p.q}. Clock's running. ⏱️`, ``, `Skip ${firstOf(p, 0)}, everyone says that one. What's the rarest one you can think of? Play the whole shelf free, link in bio.`],
    ], look).concat([``, TAGS]) }) },
  "bold-today": { slot: "today", moods: ["hype", "pop", "trending"], ok: () => true, make: (p, iso, look) => ({
    title: "bold type: everyone says, go rarer",
    data: { kind: "bold", mode: "today", seed: numberOf(iso), look, q: p.q, common: firstOf(p, 0) },
    caption: [pickL([
      `${lowerFirst(p.q)}. everyone says ${firstOf(p, 0)}. go rarer 👇`,
      `today's prompt: ${lowerFirst(p.q)}. ${firstOf(p, 0)} is the easy one. find a rarer one 👇`,
      `${lowerFirst(p.q)}. if you said ${firstOf(p, 0)}, so did everyone 👇`,
    ], look), ``, `today's shelf is live at ${SITE} (link in bio)`, ``, EDIT_TAGS] }) },
  chat: { slot: "today", moods: ["trending", "funny"], ok: () => true, make: (p, iso, look) => {
    const common = allOf(p, 0).slice(0, 3), c = common[0];
    return { title: "live chat spams the obvious answer",
      data: { kind: "chat", seed: numberOf(iso) + 40, look, q: p.q, common },
      caption: [pickL([
        `asked chat to ${lowerFirst(p.q)}. chat said ${c}. chat said ${c} again 💀\n\nchat needs help. rarest one you can name? 👇`,
        `${lowerFirst(p.q)}. chat, we know about ${c}. say something else 👇`,
        `${lowerFirst(p.q)}. everyone types ${c}. be the one who doesn't 👇`,
      ], look), ...soft(look), ``, EDIT_TAGS] };
  } },
  // Pranav (Dec 5): "try posting skits and see what happens". Pixel characters act out a bit
  // around the prompt (social/skit.html); the look picks the sketch, the cast and the wording.
  "skit-today": { slot: "today", moods: ["funny", "trending"], ok: () => true, make: (p, iso, look) => {
    const common = allOf(p, 0).slice(0, 3), c = common[0];
    return { title: "skit (today's prompt, only the obvious answer)",
      data: { kind: "skit", mode: "today", seed: numberOf(iso) + 80, look, q: p.q, common },
      caption: [pickL([
        `${lowerFirst(p.q)}. if you said ${c}, so did everyone. what's yours? 👇`,
        `everyone's first answer is ${c}. ${lowerFirst(p.q)} 👇`,
        `${lowerFirst(p.q)}. not ${c}. go 👇`,
      ], look), ...soft(look + 5), ``, "#deepshelf #booktok #bookstagram #skit"] };
  } },
  // A low-poly dog waits on a platform named after today's most obvious answer, for someone to say anything else.
  platform: { slot: "today", moods: ["trending", "funny"], ok: () => true, make: (p, iso, look) => {
    const common = allOf(p, 0).slice(0, 3), c = common[0];
    return { title: "low-poly platform (still waiting for anything but the obvious answer)",
      data: { kind: "platform", seed: numberOf(iso) + 130, look, q: p.q, common },
      caption: [pickL([
        `him waiting for one person to not say ${c} 🐕\n\nbe that person 👇`,
        `${lowerFirst(p.q)}. every train is the ${bare(c)} train. be a different train 👇`,
        `${lowerFirst(p.q)}. he's been waiting all day for an answer that isn't ${c} 👇`,
      ], look), ...soft(look + 10), ``, "#deepshelf #booktok #bookstagram #lowpoly"] };
  } },
  // Dec 19: a character bit (social/shift.html). POV: you're today's most obvious answer and the
  // prompt just dropped. A tired pixel book clocks in behind a counter, everyone says him, a "said
  // today" counter runs into the thousands, the mugs pile up, "please." Only the obvious answer shows.
  shift: { slot: "today", moods: ["funny", "trending"], ok: () => true, make: (p, iso, look) => {
    const common = allOf(p, 0).slice(0, 3), c = common[0];
    return { title: "pov: you're the obvious answer (character bit)",
      data: { kind: "shift", seed: numberOf(iso) + 150, look, q: p.q, common },
      caption: [pickL([
        `pov: you're ${c} and the prompt just dropped 😮‍💨\n\n${lowerFirst(p.q)}. give him a day off 👇`,
        `${c} clocking in for another shift. ${lowerFirst(p.q)} 👇 say anything else`,
        `${lowerFirst(p.q)}. ${c} has been said 9,000 times today and it's not even noon 👇`,
      ], look), ...soft(look + 11), ``, "#deepshelf #booktok #bookstagram #pov"] };
  } },
  // noon and evening: one of yesterday's prompts, now that its day is over
  // Pranav (Dec 8): "use trending audios and script for the skits", starting with the "in this town,
  // everybody goes out partying except me... huss huss huss" trend. A PS1 low-poly night street
  // (social/huss.html): the party next door, the kid on his porch "playing Deep Shelf", each huss a
  // rarer answer to yesterday's prompt, then "while you were out partying." Voiced with Kokoro TTS.
  huss: { slot: "reveal", moods: ["trending", "funny", "hype"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look).slice(2), first = picks[2];
    const N = "am_michael", G = pickL(["am_puck", "am_eric", "am_liam"], look);
    const ask = pickL([`Bro. How did you get a First Edition?`, `Yo. How do you even know ${first}?`, `Wait. Who says ${first}?`, `Bro. How are you this good?`], look);
    return { title: "huss: in this town everybody goes out partying (TTS skit)",
      data: { kind: "huss", seed: numberOf(iso) + 150, look, q: p.q, picks,
        voice: [[N, 0.92, "In this town, everybody goes out partying."], [N, 0.9, "Except me."], [N, 0.92, "I'm playing Deep Shelf."], [N, 1.0, "Huss!"], [G, 1.0, ask], [N, 0.9, "While you were out partying."]] },
      caption: [pickL([
        `in this town everybody goes out partying. except me. i'm playing deep shelf. huss huss huss 🏀📚`,
        `while you were out partying i was naming ${first}. huss huss huss`,
        `${lowerFirst(p.q)}. everybody else went to the party. huss huss huss 👇`,
      ], look), ``, `rarest answer you've got? 👇`, ...soft(look + 3), ``, "#deepshelf #booktok #husshusshuss #inthistown #lowpoly"] };
  } },
  // "In This Town..." (Vhoo Roblox 3D Video skill, Archetype A: a rule, a rule-of-three escalation, a twist on the
  // narrator; the Huss clip is a separate series and is not used). Pranav (Dec 9, 2026) asked for Reels made with
  // it. The rule: every rare answer launches your house into the sky. Jake's Hardcover answer lifts his house
  // one floor, Mia's Signed Copy three, the mayor's First Edition out through the clouds, and the narrator,
  // who said the obvious Paperback answer, stays on the ground. Voiced with Kokoro TTS (social/town.html).
  town: { slot: "reveal", moods: ["trending", "funny", "hype"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look).slice(2), c = allOf(p, 0)[0], N = "am_michael";
    const jake = pickL(["Jake", "Leo", "Sam", "Noah"], look), mia = pickL(["Mia", "Zoe", "Ava", "Ivy"], look, 1);
    const close = pickL(["Cheap rent, though.", "At least I never need a ladder.", "My landlord is thrilled."], look, 2);
    return { title: "in this town: every rare answer launches your house (TTS story)",
      data: { kind: "town", seed: numberOf(iso) + 160, look, q: p.q, picks, common: c, names: [jake, mia],
        voice: [[N, 0.92, "In this town, every rare answer launches your house into the sky."], [N, 0.95, `${jake} said ${picks[0]}.`], [N, 0.95, `${mia} said ${picks[1]}.`],
          [N, 0.95, `The mayor said ${picks[2]}.`], [N, 0.9, `I said ${c}.`], [N, 0.85, "Nothing happened."], [N, 0.9, close]] },
      caption: [pickL([
        `in this town, every rare answer launches your house into the sky. i said ${c}. 🏠☁️`,
        `${lowerFirst(p.q)}. in this town the rarer you go, the higher your house goes. mine didn't move`,
        `in this town you say ${picks[2]} and your house leaves the planet. i said ${c}`,
      ], look), ``, `rarest answer you've got? 👇`, ...soft(look + 3), ``, "#deepshelf #booktok #inthistown #roblox #storytime"] };
  } },
  ladder: { slot: "reveal", moods: ["pop", "groove"], ok: () => true, make: (p, iso, look) => {
    const tiers = tiersOf(p);
    return { title: "answers ladder",
      data: { kind: "reveal", seed: numberOf(iso) + 50, look, number: numberOf(iso) - 1, q: p.q, tiers, total: p.a.length },
      caption: [pickL([`Yesterday's shelf: ${lowerFirst(p.q)}. Here's how rare it got. What did you say? 👇`, `The answers are in: ${lowerFirst(p.q)}. Where did yours land? 👇`, `${p.q}: from what everyone said to what almost nobody did. Which tier are you? 👇`], look), ``,
        ...tiers.map((names, t) => `${NAMES[t]}: ${names.join(", ")}`), ``,
        `${p.a.length} right answers in all. Which one did you get? A new shelf every day, link in bio.`, ``, TAGS] };
  } },
  loot: { slot: "reveal", moods: ["hype", "trending"], ok: full, make: (p, iso, look) => ({
    title: "loot drop (First Edition hidden)",
    data: { kind: "loot", seed: numberOf(iso), look, q: p.q, picks: picksOf(p, look).slice(0, 4) },
    caption: [pickL([
      `${lowerFirst(p.q)}. the last one's a first edition. name one 👇`,
      `opened five books. ${lowerFirst(p.q)}. the gold one's yours to name 👇`,
      `${lowerFirst(p.q)}. four drops in, one left. what's in it? 👇`,
    ], look), ...soft(look), ``, EDIT_TAGS] }) },
  tierlist: { slot: "reveal", moods: ["groove", "pop"], ok: full, make: (p, iso, look) => {
    const tiers = [0, 1, 2, 3].map((t) => { const l = allOf(p, t); const o = look % Math.max(1, l.length - 1); return l.slice(o, o + 2).concat(l).slice(0, 2); });
    return { title: "rarity tier list (S tier hidden)",
      data: { kind: "tierlist", seed: numberOf(iso) + 20, look, q: p.q, tiers },
      caption: [pickL([
        `rarity tier list: ${lowerFirst(p.q)}. who's S tier? 👇`,
        `${lowerFirst(p.q)}, ranked by how few people said it. fill the S tier 👇`,
        `tier list but it's rarity. ${lowerFirst(p.q)}. S tier is empty for a reason 👇`,
      ], look), ...soft(look + 1), ``, "#deepshelf #booktok #bookstagram #tierlist"] };
  } },
  bold: { slot: "reveal", moods: ["trending", "hype"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look);
    return { title: "bold type: everyone said, almost nobody said",
      data: { kind: "bold", mode: "reveal", seed: numberOf(iso) + 30, look, q: p.q, picks },
      caption: [pickL([
        `${lowerFirst(p.q)}. everyone said ${picks[0]}. almost nobody said ${picks[4]}. would you have? 👇`,
        `${picks[0]} is the default. ${picks[4]} is the plot twist. ${lowerFirst(p.q)} 👇`,
        `${lowerFirst(p.q)}: ${picks[0]} or ${picks[4]}? which one's you 👇`,
      ], look), ...soft(look + 2), ``, EDIT_TAGS] };
  } },
  boss: { slot: "reveal", moods: ["epic", "hype"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look), finish = look % 2 === 1;
    return { title: finish ? "boss fight (First Edition finishes it)" : "boss fight (left on 1 HP)",
      data: { kind: "boss", seed: numberOf(iso) + 60, look, q: p.q, picks },
      caption: [finish ? pickL([
        `boss fight: ${lowerFirst(p.q)}. ${picks[0]} did 1 damage. ${picks[4]} did the rest 💥\n\nwhat's your finisher? 👇`,
        `${lowerFirst(p.q)}. it took a first edition to finish it. what would your finisher be? 👇`,
      ], look >> 1) : pickL([
        `boss fight: ${lowerFirst(p.q)}. it's on 1 hp and only a first edition finishes it 👇`,
        `${lowerFirst(p.q)}. ${picks[0]} did 1 damage, which is about right. finish it in the comments 👇`,
      ], look >> 1), ...soft(look + 3), ``, "#deepshelf #booktok #bookstagram #gaming #booktrivia"] };
  } },
  skit: { slot: "reveal", moods: ["funny", "trending"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 2);
    return { title: "skit (the rarest answer is the punchline)",
      data: { kind: "skit", mode: "reveal", seed: numberOf(iso) + 85, look, q: p.q, picks },
      caption: [pickL([
        `${lowerFirst(p.q)}. everyone says ${picks[0]}. somebody always says ${picks[4]} 💀\n\nwhich one are you? 👇`,
        `pov: you know ${picks[4]} exists. ${lowerFirst(p.q)} 👇`,
        `${lowerFirst(p.q)}: ${picks[0]} or ${picks[4]}? be honest 👇`,
      ], look), ...soft(look + 6), ``, "#deepshelf #booktok #bookstagram #skit"] };
  } },
  // Dec 6: a shopkeeper with a jeweller's loupe prices yesterday's answers (social/appraisal.html);
  // the Paperback gets store credit, and either the First Edition lands ("priceless.") or it
  // stays under a cloth for the comments.
  appraisal: { slot: "reveal", moods: ["funny", "groove"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 3);
    return { title: look % 2 === 1 ? "appraisal (the First Edition is priceless)" : "appraisal (First Edition under a cloth)",
      data: { kind: "appraisal", seed: numberOf(iso) + 95, look, q: p.q, picks },
      caption: [pickL([
        `took yesterday's answers to the appraiser. ${lowerFirst(p.q)}. ${picks[0]} got a dead stare 💀\n\nwhat would you bring in? 👇`,
        `${lowerFirst(p.q)}. ${picks[0]} is worth basically nothing. ${picks[3]}? different story 👇`,
        `appraisal day: ${lowerFirst(p.q)}. what's your rarest one worth? 👇`,
      ], look), ...soft(look + 7), ``, "#deepshelf #booktok #bookstagram #booktrivia"] };
  } },
  // Dec 23: a group chat on a phone (social/texts.html). Everybody texts the obvious answer, then the
  // one who never texts (grandma, the kid from the group project, apartment 4b) drops the rare one.
  texts: { slot: "reveal", moods: ["funny", "trending"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 2), c = picks[0], who = pickL(["grandma", "tyler", "4b", "sam"], look); // same order as CHATS in texts.html
    return { title: `group chat (${who} finally texts)`,
      data: { kind: "texts", seed: numberOf(iso) + 170, look, q: p.q, picks },
      caption: [pickL([
        `${who} has never texted in this chat before. ${lowerFirst(p.q)} 👇`,
        `everyone said ${c}. then ${who} started typing`,
        `${lowerFirst(p.q)}. your group chat is saying ${c}. ${who} isn't 👇`,
      ], look), ...soft(look + 12), ``, "#deepshelf #booktok #groupchat #texts #booktrivia"] };
  } },
  // Dec 26: an old RPG's dialogue menu (social/npc.html). The player tells the villager everybody
  // skips the obvious answer ("he will remember that."), then finds the First Edition behind "???".
  npc: { slot: "reveal", moods: ["game", "funny", "trending"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 3), who = pickL(["old man", "gate guard", "cat", "swamp witch"], look); // same order as NPCS in npc.html
    return { title: `npc (${who})`,
      data: { kind: "npc", seed: numberOf(iso) + 190, look, q: p.q, picks },
      caption: [pickL([
        `the ${who} heard ${picks[0]} again. ${lowerFirst(p.q)} 👇`,
        `${lowerFirst(p.q)}. what are you telling the ${who}? 👇`,
        `secret dialogue unlocked: ${picks[4]}. ${lowerFirst(p.q)}, what's your pick? 👇`,
      ], look), ...soft(look + 13), ``, "#deepshelf #booktok #rpg #npc #booktrivia"] };
  } },
  // Dec 30: a drive-thru that takes answers (social/drivethru.html). The first car orders
  // the obvious one (sold out), then something that isn't a car orders the First Edition.
  drivethru: { slot: "reveal", moods: ["funny", "trending"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 4), who = pickL(["a horse", "a shopping cart", "a ufo", "a toy car"], look); // same order as RIDE in drivethru.html
    return { title: `drive-thru (${who} orders the First Edition)`,
      data: { kind: "drivethru", seed: numberOf(iso) + 210, look, q: p.q, picks },
      caption: [pickL([
        `the drive-thru is out of ${picks[0]}. ${lowerFirst(p.q)}, what are you ordering? 👇`,
        `someone came through on ${who} and ordered ${picks[4]}. ${lowerFirst(p.q)} 👇`,
        `${lowerFirst(p.q)}. you're at the speaker. there's a line behind you. go 👇`,
      ], look), ...soft(look + 14), ``, "#deepshelf #booktok #drivethru #nightshift #booktrivia"] };
  } },
  // Dec 14: a speedrunner's split timer (social/speedrun.html). Each of yesterday's answers is a
  // split, the Paperback way behind pace ("everyone's route"); odd looks end on a gold First
  // Edition split and a world record, even looks die on a "???" split and ask for the skip.
  speedrun: { slot: "reveal", moods: ["trending", "hype", "game"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 1), wr = look % 2 === 1;
    return { title: wr ? "speedrun (First Edition split, world record)" : "speedrun (run dies on the last split)",
      data: { kind: "speedrun", seed: numberOf(iso) + 105, look, q: p.q, picks },
      caption: [wr ? pickL([
        `speedrunning ${lowerFirst(p.q)}. ${picks[0]} cost 41 seconds. ${picks[4]} was the skip 🏆`,
        `${lowerFirst(p.q)}, any%. ${picks[4]} is the route nobody knows about. what's your split? 👇`,
        `wr run: ${lowerFirst(p.q)}. everyone takes the ${picks[0]} route. don't 👇`,
      ], look >> 1) : pickL([
        `speedrunning ${lowerFirst(p.q)}. died on the last split. name the skip 👇`,
        `${lowerFirst(p.q)}. ${picks[0]} is everyone's route and it's +0:41. what's the skip? 👇`,
        `run's dead on the last split: ${lowerFirst(p.q)}. one rare answer saves it 👇`,
      ], look >> 1), ...soft(look + 8), ``, "#deepshelf #booktok #speedrun #gaming #booktrivia"] };
  } },
  // Dec 7, Pranav: "make some reels using [claude-animation-skills] and see if they do better, and
  // if they do keep going". These formats are drawn in that repo's styles (MIT): build is its
  // blocky 3D build (three.js), planets its flat space explainer, platform its PS1 low-poly shorts.
  // Each house part is one of yesterday's answers; the gold block on the chimney is the First Edition.
  build: { slot: "reveal", moods: ["trending", "pop"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 5);
    return { title: "blocky 3D build (gold block = First Edition)",
      data: { kind: "build", seed: numberOf(iso) + 110, look, q: p.q, picks },
      caption: [pickL([
        `built a house out of yesterday's answers. ${lowerFirst(p.q)}. ${picks[0]} is the floor, ${picks[4]} turned the lights on 🏠\n\nwhat's your gold block? 👇`,
        `every answer is a block. ${lowerFirst(p.q)}. what's your gold block? 👇`,
        `${lowerFirst(p.q)}: ${picks[0]} holds the house up. ${picks[4]} goes on top 👇`,
      ], look), ...soft(look + 8), ``, "#deepshelf #booktok #bookstagram #satisfying #booktrivia"] };
  } },
  // Yesterday's answers as flat planets sized by how many said them; the First Edition is the tiny gold one.
  planets: { slot: "reveal", moods: ["trending", "epic"], ok: full, make: (p, iso, look) => {
    const picks = picksOf(p, look + 6);
    return { title: look % 3 === 0 ? "answers as planets (card)" : "answers as planets (zoom on the gold one)",
      data: { kind: "planets", seed: numberOf(iso) + 120, look, q: p.q, picks },
      caption: [pickL([
        `if yesterday's answers were planets. ${lowerFirst(p.q)}. ${picks[0]} is the gas giant, ${picks[4]} is the tiny gold one 🪐\n\nname a tinier one 👇`,
        `${lowerFirst(p.q)}, sized by how many people said it. the smallest one wins 👇`,
        `the answer solar system: ${lowerFirst(p.q)}. what's your tiny planet? 👇`,
      ], look), ...soft(look + 9), ``, "#deepshelf #booktok #bookstagram #space #booktrivia"] };
  } },
  rarer: { slot: "reveal", moods: ["game", "groove"], ok: full, make: (p, iso, look) => ({
    title: "which is rarer? (3 rounds)",
    data: { kind: "rarer", seed: numberOf(iso) + 70, look, q: p.q, picks: picksOf(p, look + 1) },
    caption: [pickL([
      `which is rarer? ${lowerFirst(p.q)}. three rounds, keep score 👇`,
      `${lowerFirst(p.q)}: which one did fewer people say? how many did you get? 👇`,
      `play along: ${lowerFirst(p.q)}, rarer or not. 3/3 or nah? 👇`,
    ], look), ...soft(look + 4), ``, EDIT_TAGS] }) },
};
const PLAN = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "formats.json"), "utf8")); } catch (e) { return {}; } })();
const WEIGHTS = PLAN.weights || {};
const PER_DAY = PLAN.perDay || 3; // 2 = morning teaser + evening reveal; 3 adds a noon reveal
// a repeatable random number for a day, slot and format (the same week always renders the same)
const rnd = (iso, n, f = "") => { let x = (numberOf(iso) * 2654435761 + n * 40503) >>> 0; for (const ch of f) x = (Math.imul(x ^ ch.charCodeAt(0), 2246822519) + 3266489917) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822507) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
// Picks the format for one slot. `history` is every format used so far, oldest first. The formats
// used in the last few picks sit out (half the pool, so a format comes back only after the others
// have had a go), then a weighted draw picks among the rest, leaning toward the ones unused longest.
// The draw is what keeps the week from settling into a fixed pattern.
function pickFormat(slot, history, ok, avoid = [], iso = "", n = 0) {
  const pool = Object.keys(FORMATS).filter((f) => FORMATS[f].slot === slot && (WEIGHTS[f] ?? 1) > 0 && ok(f) && !avoid.includes(f));
  if (!pool.length) return null;
  const mine = history.filter((f) => FORMATS[f] && FORMATS[f].slot === slot);
  const gap = (f) => { const i = mine.lastIndexOf(f); return i < 0 ? mine.length + 3 : mine.length - i; };
  const live = Object.keys(FORMATS).filter((f) => FORMATS[f].slot === slot && (WEIGHTS[f] ?? 1) > 0).length;
  const cool = Math.max(1, Math.floor(live / 2));
  // a skit changes its room, cast and script every time, so it only has to skip one pick
  const fresh = pool.filter((f) => gap(f) > (f.startsWith("skit") ? 1 : cool));
  const choices = (fresh.length ? fresh : pool).sort();
  const score = choices.map((f) => (WEIGHTS[f] ?? 1) * (1 + 0.3 * (f.startsWith("skit") ? 8 : Math.min(gap(f), 8)))); // every skit is a new scene, so it always counts as rested
  let r = rnd(iso, n) * score.reduce((a, b) => a + b, 0);
  for (let i = 0; i < choices.length; i++) { r -= score[i]; if (r <= 0) return choices[i]; }
  return choices[choices.length - 1];
}

async function main() {
  const args = process.argv.slice(2);
  const queue = args.includes("--queue");
  const beat = args.includes("--beat"), dry = args.includes("--dry");
  const pos = args.filter((a) => !["--queue", "--beat", "--dry"].includes(a) && !/^--(look|prompt|only|days|reuse)=/.test(a));
  const daysArg = args.find((a) => a.startsWith("--days=")), DAYS = daysArg ? Math.max(1, Math.min(21, +daysArg.slice(7) || 7)) : 7; // week mode: how many days from the start date
  const [out, mode] = pos, sampleOf = mode === "sample" ? pos[2] : null, from = mode === "sample" ? pos[3] : pos[2];
  if (!out || !["starter", "week", "loot", "sample"].includes(mode) || (mode !== "starter" && !/^\d{4}-\d{2}-\d{2}$/.test(from || ""))
      || (mode === "sample" && (!FORMATS[sampleOf] || queue))) {
    console.error("usage: node social/render-posts.js <out-dir> starter | week YYYY-MM-DD [--days=N] [--queue | --dry] | loot YYYY-MM-DD [--beat | --queue]\n" +
      "       node social/render-posts.js <out-dir> sample <format> YYYY-MM-DD [--look=N] [--prompt=0-4]   (one Reel of a format, for checking; formats: " + Object.keys(FORMATS).join(", ") + ")");
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require("playwright"); // loaded here so the tests can read this file without it
  const browser = await chromium.launch();
  // The 3D pages draw with WebGL, which headless Chromium runs on SwiftShader, and load three.js as a
  // module from social/vendor, which a file:// page may only do with file access. They get a browser
  // of their own, so every other page keeps rendering exactly as before.
  const glBrowser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--allow-file-access-from-files"] });
  const reelPage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const glPage = await glBrowser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const posts = []; // {id, title, data, caption, reel?, music?, at?, until?}
  const taken = new Set(); // tracks given out in this run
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
    const promptArg = args.find((a) => a.startsWith("--prompt=")); // which of the day's five prompts (0-4), instead of the usual one
    const p = promptArg ? d.prompts[+promptArg.slice(9)] : today ? d.prompts[slotFor(from)] : d.prompts.filter((p) => FORMATS[sampleOf].ok(p)).sort((a, b) => b.a.length - a.a.length)[0];
    const lookArg = args.find((a) => a.startsWith("--look="));
    const made = FORMATS[sampleOf].make(p, from, lookArg ? +lookArg.slice(7) : numberOf(from));
    md.push(`# Sample ${sampleOf}: ${weekday(from)}`, ``);
    const id = `${from}-sample-${sampleOf}`, track = trackFor(id, FORMATS[sampleOf].moods, from, 9, taken);
    posts.push({ id, title: made.title, reel: true, music: trackInfo(track), data: { ...made.data, beat: false }, caption: made.caption });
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
      : `Silent, so you can add a trending sound in the app. The cuts are on a 100 BPM grid: start the sound so its drop hits at 0:06, when the first book bursts out.`, ``,
      `The hidden First Edition answers (for replying to comments): ${p.a.filter((e) => e[0] === 4).slice(0, 6).map((e) => e[1]).join(", ")}.`, ``);
    posts.push({ id: `${from}-loot`, format: "loot", title: `${weekday(from)}: loot drop`, reel: true, ...SLOTS.loot(from),
      data: { kind: "loot", seed: numberOf(from), q: p.q, picks, silent: !withBeat }, caption: [
      `${lowerFirst(p.q)}. the last one's a first edition. name one 👇`, ``,
      `a new shelf every day at ${SITE}`, ``, `#deepshelf #booktok #bookstagram #booktrivia`] });
  } else {
    md.push(`# Deep Shelf reels: week of ${weekday(from)}`, ``,
      `Each day: a Reel teasing today's prompt in the morning (about 8 AM New York time), then two revealing yesterday's answers, around noon and in the evening (about 5 PM). Sundays add a **passage** around noon. The formats rotate (see FORMATS in render-posts.js), so no Reel repeats the one before it.`, ``,
      `Every Reel has our own sound effects in the file plus its own track from Instagram's library, never used by another Reel, which Instagram adds when it posts (so the track isn't in the file).`, ``);
    // what already ran or is queued before this week, so the rotation carries on from it
    const before = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
    const { formatOf } = require("../api/_lib/instagram");
    const earlier = before.filter((e) => e.at < at(from, 0) && e.video).sort((a, b) => a.at.localeCompare(b.at));
    // the posts already queued for these days get replaced, so their tracks are free to hand out again
    const release = new Set(before.filter((e) => e.at >= at(from, 0) && e.at < at(addDays(from, DAYS), 0)).map((e) => e.id));
    const history = earlier.map(formatOf);
    // each format's next look is one more than its last; a format with nothing in the queue starts from the day number
    const looks = {};
    for (const e of earlier) if (Number.isInteger(e.look)) looks[formatOf(e)] = e.look;
    // skits of both kinds share their settings (a classroom, a bedroom at 3 AM...), so each skit takes the
    // setting that has gone longest without one, and two skits close together never play in the same room
    const scenes = earlier.filter((e) => e.scene).map((e) => e.scene);
    const sceneFor = (f, look) => {
      const opts = SKIT_SCENES[FORMATS[f].slot];
      if (!opts) return null;
      const age = (sc) => { const i = scenes.lastIndexOf(sc); return i < 0 ? Infinity : scenes.length - i; };
      const order = opts.map((_, k) => opts[(k + look) % opts.length]);
      const sc = order.reduce((best, x) => (age(x) > age(best) ? x : best), order[0]);
      scenes.push(sc);
      return sc;
    };
    const add = (iso, n, f, p, when) => {
      const look = f in looks ? looks[f] + 1 : numberOf(iso) * 3 + n;
      looks[f] = look;
      const made = FORMATS[f].make(p, iso, look);
      const scene = made.data.kind === "skit" ? sceneFor(f, look) : null;
      history.push(f);
      const id = `${iso}-${n}-${f}`;
      posts.push({ id, format: f, look, topic: topicOf(p.q), ...(scene ? { scene } : {}), title: `${weekday(iso)}, ${["", "morning", "noon", "evening"][n]}: ${made.title} (look ${look}${scene ? ", " + scene : ""})`, reel: true,
        music: trackInfo(trackFor(id, FORMATS[f].moods, iso, n, taken, release)), ...when, data: { ...made.data, beat: false, ...(scene ? { scene } : {}) }, caption: made.caption });
    };
    for (let i = 0; i < DAYS; i++) {
      const iso = addDays(from, i), d = BY_DATE.get(iso), yIso = addDays(iso, -1), y = BY_DATE.get(yIso);
      if (!d) { md.push(`## ${weekday(iso)}`, ``, `No puzzle written for this day yet, so no posts.`, ``); continue; }
      // morning: today's teaser prompt
      const tp = d.prompts[slotFor(iso)];
      const fm = pickFormat("today", history, (f) => FORMATS[f].ok(tp), [], iso, 1);
      if (fm) add(iso, 1, fm, tp, SLOTS.prompt(iso));
      if (new Date(iso + "T00:00:00Z").getUTCDay() === 0 && (WEIGHTS.passage ?? 1) > 0) {
        const ps = PASSAGES[(numberOf(iso) - 1) % PASSAGES.length];
        posts.push({ id: `${iso}-2-passage`, format: "passage", title: `${weekday(iso)}, noon: passage`, reel: true, music: trackInfo(trackFor(`${iso}-2-passage`, ["chill"], iso, 4, taken, release)), ...SLOTS.passage(iso),
          data: { kind: "passage", seed: numberOf(iso) + 90, text: tidy(ps.text), author: ps.author, book: ps.book, year: ps.year }, caption: [
          `From the stacks: ${ps.author}, ${ps.book} (${ps.year}).`, ``, ps.note, ``,
          `Have you read it? 👇`, ``, `Finish each day's shelf to unlock a passage like this. Link in bio.`, ``, TAGS] });
      }
      if (!y) continue;
      // evening: yesterday's teaser, answered; noon: yesterday's most-answered other prompt
      const ep = y.prompts[slotFor(yIso)];
      const np = y.prompts.filter((p, k) => k !== slotFor(yIso) && full(p)).sort((a, b) => b.a.length - a.a.length)[0];
      const fn = np && PER_DAY > 2 ? pickFormat("reveal", history, (f) => FORMATS[f].ok(np), [], iso, 2) : null;
      if (fn) add(iso, 2, fn, np, SLOTS.noon(iso));
      const fe = ep ? pickFormat("reveal", history, (f) => FORMATS[f].ok(ep), fn ? [fn] : [], iso, 3) : null;
      if (fe) add(iso, 3, fe, ep, SLOTS.answers(iso));
    }
  }

  // --only=id,id re-renders just those posts of the week (after a fix), leaving the rest of the queue as it is
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const only = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;
  if (only) posts.splice(0, posts.length, ...posts.filter((p) => only.has(p.id)));
  // --reuse=<dir>: videos already rendered there (by --only runs side by side, say) are taken as they are
  const reuseArg = args.find((a) => a.startsWith("--reuse=")), reuse = reuseArg ? reuseArg.slice(8) : null;
  if (dry) { // just the plan: which format and prompt each slot gets
    for (const p of posts) console.log(p.at || "", p.id.padEnd(28), String(p.look ?? "").padStart(4), (p.data.q || p.data.book || "").slice(0, 40).padEnd(40), p.music ? p.music.title + (MUSIC.tracks.find((t) => t.id === p.music.id).moods.includes("trending") ? "" : "  (not trending yet)") : "");
    await browser.close();
    await glBrowser.close();
    return;
  }
  for (const p of posts) {
    p.caption = p.caption.join("\n");
    if (p.reel) {
      const mp4 = path.join(out, p.id + ".mp4"), cover = path.join(out, p.id + "-cover.jpg");
      const ready = reuse && [".mp4", "-cover.jpg"].every((x) => fs.existsSync(path.join(reuse, p.id + x)));
      if (ready) { fs.copyFileSync(path.join(reuse, p.id + ".mp4"), mp4); fs.copyFileSync(path.join(reuse, p.id + "-cover.jpg"), cover); }
      const secs = ready ? +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4], { encoding: "utf8" }) : await shootReel(GL_PAGES.has(p.data.kind) ? glPage : reelPage, p.data, mp4, cover);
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
  await glBrowser.close();

  if (queue) {
    let q = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
    const now = new Date().toISOString();
    // a re-rendered week replaces whatever was queued for its days (their formats may have changed),
    // and the tracks those replaced posts held go back in the pool
    if (mode === "week" && !only) {
      const days = new Set(posts.map((p) => p.id.slice(0, 10))), ids = new Set(posts.map((p) => p.id));
      const gone = new Set(q.filter((e) => days.has(e.id.slice(0, 10)) && !ids.has(e.id)).map((e) => e.id));
      q = q.filter((e) => !days.has(e.id.slice(0, 10)));
      for (const [tid, pid] of Object.entries(MUSIC.used)) if (gone.has(pid)) delete MUSIC.used[tid];
    }
    // every track handed out is now taken for good
    for (const p of posts) if (p.reel && p.music) {
      for (const [tid, pid] of Object.entries(MUSIC.used)) if (pid === p.id && tid !== p.music.id) delete MUSIC.used[tid];
      MUSIC.used[p.music.id] = p.id;
    }
    fs.writeFileSync(path.join(__dirname, "music.json"), JSON.stringify(MUSIC, null, 1) + "\n");
    for (const p of posts) {
      const item = p.reel
        ? { id: p.id, ...(p.format ? { format: p.format } : {}), ...(Number.isInteger(p.look) ? { look: p.look } : {}), ...(p.topic ? { topic: p.topic } : {}), ...(p.scene ? { scene: p.scene } : {}), video: `ig/${p.id}.mp4`, cover: `ig/${p.id}-cover.jpg`, music: p.music || null, ...(p.data.voice ? { mix: { music: 30, video: 100 } } : {}), caption: p.caption, at: p.at || now, until: p.until || null }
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
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { topicOf, slotFor, pickFormat, FORMATS, WEIGHTS };
