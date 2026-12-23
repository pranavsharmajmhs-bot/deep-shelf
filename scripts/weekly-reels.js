// The weekly Instagram Reels job, as a plain script (no AI). Pranav (Dec 17, 2026) asked for every
// recurring job to run as a script that uses no Claude usage; this replaces the "Deep Shelf weekly
// Instagram Reels" scheduled task and runs from .github/workflows/weekly-reels.yml.
//
//   node scripts/weekly-reels.js plan                 prints START=YYYY-MM-DD, or SKIP=reason (8+ days queued)
//   node scripts/weekly-reels.js prepare              reweights formats from the numbers, adds trending tracks
//   node scripts/weekly-reels.js finish <out-dir>     swaps non-trending tracks, checks every new video
//
// What it keeps from the old task: formats that do well come back more often (social/formats.json),
// every Reel gets its own never-reused track (render-posts.js), trending tracks first, HD renders and
// the looks system (render-posts.js). What it can't do without judgment: invent a new format each
// week, listen to a song before using it, or look at the frames. It makes up for the last two with
// rules: only songs that stayed on Instagram's popular list for days, a word blocklist, artists
// already denied for explicit lyrics, and automatic file checks (size, resolution, length).
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SITE = process.env.SITE_URL || "https://deepshelf.io";
const QUEUE = path.join(ROOT, "api/_lib/ig-queue.json");
const MUSIC_FILE = path.join(ROOT, "social/music.json");
const FORMATS_FILE = path.join(ROOT, "social/formats.json");
const LOG_FILE = path.join(ROOT, "social/insights-log.json");
const DAY = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const shift = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const round = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "deep-shelf-weekly-reels" }, signal: AbortSignal.timeout(60000) });
      if (res.ok) return await res.json();
      if (res.status < 500 && res.status !== 429) throw new Error(`${url}: ${res.status}`);
    } catch (e) { if (i === 2) throw e; }
    await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
  }
  throw new Error(`${url}: no answer`);
}

// ---------- plan ----------
function plan(queue = readJson(QUEUE, []), now = today()) {
  const dates = queue.map((e) => String(e.id).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const last = dates[dates.length - 1];
  if (last && Date.parse(last) - Date.parse(now) >= 8 * DAY) return { skip: `Reels already queued through ${last}` };
  const start = last && last >= now ? shift(last, 1) : shift(now, 1);
  return { start };
}

// ---------- weights ----------
// Keeps each post's latest numbers, since the queue (and so /api/ig/insights) forgets posts a few
// days after they go up.
function mergeLog(log, rows) {
  const by = new Map((log.posts || []).map((p) => [p.id, p]));
  for (const r of rows) {
    if (r.error || !r.format || r.type === "image") continue;
    by.set(r.id, { id: r.id, format: r.format, posted: r.posted, views: r.views ?? null, likes: r.likes ?? 0, comments: r.comments ?? 0, shares: r.shares ?? 0, saved: r.saved ?? 0, watch: r.ig_reels_avg_watch_time ?? null, skip: r.reels_skip_rate ?? null, topic: r.topic ?? null, scene: r.scene ?? null });
  }
  const cutoff = Date.now() - 90 * DAY;
  return { _about: "Each Reel's latest numbers, kept by scripts/weekly-reels.js (the queue forgets posts a few days after they go up). Used to reweight formats.", posts: [...by.values()].filter((p) => Date.parse(p.posted) > cutoff).sort((a, b) => a.posted.localeCompare(b.posted)) };
}

// The old task's rule, made exact: posts 2+ days old from the last 28 days; per format with 2+
// posts, typical views (the geometric mean, since one lucky Reel with 5,000 views would otherwise carry
// its format for a month); a format at 1.6x the overall figure or better goes up 0.5 (max 6), one at half
// or worse over 3+ posts goes down 0.3 (min 0.3); a format at a fifth or worse over 6+ posts is retired
// (0). A retired format stays retired. Everything else stays. Returns the changes and a history line.
const typical = (list) => Math.exp(list.reduce((s, p) => s + Math.log(Math.max(1, p.views)), 0) / Math.max(1, list.length));
function reweight(weights, posts, now = Date.now()) {
  const ripe = posts.filter((p) => p.views != null && Date.parse(p.posted) < now - 2 * DAY && Date.parse(p.posted) > now - 28 * DAY);
  if (ripe.length < 6) return { weights, changes: [], line: null };
  const by = {};
  for (const p of ripe) (by[p.format] = by[p.format] || []).push(p);
  const overall = typical(ripe);
  const out = { ...weights }, changes = [], stats = [];
  for (const [f, list] of Object.entries(by)) {
    if (!out[f] || list.length < 2) continue; // unknown, or retired
    const avg = typical(list);
    const eng = list.reduce((s, p) => s + (p.shares || 0) + (p.saved || 0) + (p.comments || 0), 0) / Math.max(1, list.reduce((s, p) => s + p.views, 0)) * 100;
    const r = avg / overall, was = out[f];
    stats.push(`${f} ${Math.round(avg)} typical views over ${list.length} (${round(eng, 2)} per 100)`);
    if (r >= 1.6) out[f] = Math.min(6, round(was + 0.5));
    else if (r <= 0.2 && list.length >= 6) out[f] = 0;
    else if (r <= 0.5 && list.length >= 3) out[f] = Math.max(0.3, round(was - 0.3));
    if (out[f] !== was) changes.push(`${f} ${was} -> ${out[f]}`);
  }
  // The kind of prompt matters as much as the format (see topicOf in render-posts.js); logged so the
  // manager can see whether that holds, but not acted on here.
  const topics = {};
  for (const p of ripe) if (p.topic) (topics[p.topic] = topics[p.topic] || []).push(p);
  const byTopic = Object.entries(topics).map(([k, l]) => `${k} ${Math.round(typical(l))} (${l.length})`).join(", ");
  const line = `${today()} (weekly script): over ${ripe.length} Reels 2-28 days old, ${Math.round(overall)} typical views. ${stats.join("; ")}. ${changes.length ? "Changed: " + changes.join(", ") + "." : "No clear winners or flops, so no changes."}${byTopic ? ` Prompt kinds: ${byTopic}.` : ""}`;
  return { weights: out, changes, line };
}

// ---------- music ----------
const BLOCK = /\b(explicit|clean|christmas|xmas|santa|rudolph|jingle|sleigh|snowman|holiday|halloween|spooky|valentine|easter|lullaby|lullabies|sleep|sleepy|meditation|relax|relaxing|ambient|piano|calm|sad|cry|crying|tears|funeral|grief|alone|lonely|pray|prayer|worship|gospel|church|jesus|lord|drug|drugs|weed|drunk|sex|sexy|kill|killer|gun|guns|blood|hell|damn|shit|fuck|bitch|ass|thug|gang|gangsta|ho|hoe|hoes|savage|murder|dead|die|suicide)\b/i;
const HOLIDAY = /christmas|xmas|santa|rudolph|jingle|sleigh|snow ?man|holiday/i;

// Songs that stayed on Instagram's popular list for days are the trending ones. A script can't hear
// the lyrics, and a test on Dec 17 showed the popular list is full of explicit rap a blocklist can't
// catch, so it only adds a trending song when Instagram marks it not explicit, or when it is by an
// artist whose songs were already checked by hand and are in the pool. It also skips the blocklist
// words and artists denied for explicit lyrics, and allows Christmas songs only before Dec 20.
function pickTrending(seen, music, start, max = 25) {
  const vetted = new Set(music.tracks.flatMap((t) => String(t.artist).toLowerCase().split(/,|feat\.|&/).map((a) => a.trim()).filter(Boolean)));
  const known = new Set([...music.tracks.map((t) => t.id), ...Object.keys(music.deny || {})]);
  const deniedArtists = new Set();
  for (const [tid, why] of Object.entries(music.deny || {})) {
    const m = /\((.+?)\): explicit/i.exec(why);
    if (m) for (const a of m[1].split(/,|feat\.|&/)) if (a.trim()) deniedArtists.add(a.trim().toLowerCase());
  }
  const recent = shift(today(), -3);
  const xmasOk = /^\d{4}-12-(0\d|1\d)$/.test(start);
  return seen
    .filter((t) => !known.has(String(t.id)) && (t.runs || 0) >= 6 && String(t.last) >= recent && t.explicit !== true)
    .filter((t) => (t.seconds || 0) >= 30)
    .filter((t) => {
      const words = `${t.title} ${t.artist}`;
      if (HOLIDAY.test(words)) return xmasOk && !BLOCK.test(words.replace(HOLIDAY, ""));
      return !BLOCK.test(words);
    })
    .filter((t) => !String(t.artist).toLowerCase().split(/,|feat\.|&/).some((a) => deniedArtists.has(a.trim())))
    .filter((t) => t.explicit === false || String(t.artist).toLowerCase().split(/,|feat\.|&/).every((a) => !a.trim() || vetted.has(a.trim())))
    .sort((a, b) => (b.runs || 0) - (a.runs || 0))
    .slice(0, max)
    .map((t) => ({ id: String(t.id), title: t.title, artist: t.artist, moods: ["trending", "pop"], from: "popular", added: today() + " by the weekly script" }));
}

// Instagram's Sound Collection (what a search returns) is royalty-free library music, mostly
// instrumental, so it is safe to add without listening. Tops the pool up so at least `want` tracks
// stay unused. These aren't "trending", so they only go to a Reel when no trending track is free.
const SEARCHES = [["phonk", "hype"], ["funk", "groove"], ["8-bit", "game"], ["game show", "game"], ["comedy", "funny"], ["epic", "epic"], ["drift", "hype"], ["pop", "pop"], ["house", "groove"], ["quirky", "funny"], ["trap beat", "hype"], ["disco", "groove"]];
async function topUp(music, want = 60, get = getJson, pause = 7000) {
  const known = new Set([...music.tracks.map((t) => t.id), ...Object.keys(music.deny || {})]);
  const freeCount = () => music.tracks.filter((t) => !music.used[t.id] && !(music.deny || {})[t.id]).length;
  const added = [];
  const order = SEARCHES.map((x, i) => SEARCHES[(i + Number(today().slice(8, 10))) % SEARCHES.length]);
  for (const [q, mood] of order) {
    if (freeCount() >= want) break;
    let tracks = [];
    try { ({ tracks = [] } = await get(`${SITE}/api/ig-music?q=${encodeURIComponent(q)}`)); } catch (e) { continue; }
    for (const t of tracks) {
      if (known.has(String(t.id)) || (t.seconds || 0) < 30 || t.explicit === true || BLOCK.test(`${t.title} ${t.artist}`) || HOLIDAY.test(`${t.title} ${t.artist}`)) continue;
      known.add(String(t.id));
      const track = { id: String(t.id), title: t.title, artist: t.artist, moods: [mood], from: "library", added: today() + " by the weekly script" };
      music.tracks.push(track); added.push(track);
      if (added.length % 4 === 0 && freeCount() >= want) break;
    }
    if (pause) await new Promise((r) => setTimeout(r, pause));
  }
  return added;
}

// Gives queued Reels that haven't posted yet a trending track in place of a non-trending one.
function swapTracks(queue, music, now = Date.now()) {
  const hot = new Set(music.tracks.filter((t) => t.moods.includes("trending")).map((t) => t.id));
  const free = music.tracks.filter((t) => hot.has(t.id) && !music.used[t.id] && !(music.deny || {})[t.id] && !t.moods.includes("chill"));
  let swapped = 0, left = 0;
  for (const e of queue) {
    if (!e.video || !e.music || Date.parse(e.at) < now + 3600000 || hot.has(e.music.id) || e.mix) continue; // voiced skits keep the track they were made with
    const t = free.shift();
    if (!t) { left++; continue; }
    if (music.used[e.music.id] === e.id) delete music.used[e.music.id];
    music.used[t.id] = e.id;
    e.music = { id: t.id, title: t.title, artist: t.artist };
    swapped++;
  }
  return { swapped, left };
}

// ---------- checks ----------
function probe(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(out), v = (j.streams || []).find((s) => s.codec_type === "video"), a = (j.streams || []).find((s) => s.codec_type === "audio");
  return { width: v && v.width, height: v && v.height, audio: !!a, seconds: Number(j.format && j.format.duration) };
}
function checkReel(e) {
  const mp4 = path.join(ROOT, "public", e.video), cover = path.join(ROOT, "public", e.cover);
  const bad = [];
  if (!fs.existsSync(mp4)) return ["video missing"];
  if (!fs.existsSync(cover) || fs.statSync(cover).size < 10000) bad.push("cover missing or empty");
  const mb = fs.statSync(mp4).size / 1048576;
  if (mb > 14) bad.push(`video is ${round(mb)} MB`);
  const p = probe(mp4);
  if (p.width !== 1080 || p.height !== 1920) bad.push(`video is ${p.width}x${p.height}`);
  if (!(p.seconds >= 5 && p.seconds <= 90)) bad.push(`video is ${round(p.seconds)} s`);
  if (!p.audio) bad.push("no sound track");
  if (!e.caption || e.caption.length > 2200 || (e.caption.match(/#/g) || []).length > 5) bad.push("caption missing, too long or over 5 hashtags");
  return bad;
}

// ---------- commands ----------
async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const summary = [];
  if (cmd === "plan") {
    const p = plan();
    console.log(p.skip ? `SKIP=${p.skip}` : `START=${p.start}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, p.skip ? `skip=${p.skip}\n` : `start=${p.start}\n`);
    return;
  }
  if (cmd === "prepare") {
    const start = arg || plan().start;
    // numbers -> weights
    try {
      const ins = await getJson(SITE + "/api/ig/insights");
      const log = mergeLog(readJson(LOG_FILE, {}), ins.posts || []);
      fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 1) + "\n");
      const f = readJson(FORMATS_FILE);
      const r = reweight(f.weights, log.posts);
      if (r.line) { f.weights = r.weights; f.history.push(r.line); fs.writeFileSync(FORMATS_FILE, JSON.stringify(f, null, 2) + "\n"); }
      summary.push(r.line || `Only ${log.posts.length} Reels with numbers so far, weights left alone.`);
    } catch (e) { summary.push(`Couldn't read the numbers (${e.message}); weights left alone.`); }
    // trending tracks
    const music = readJson(MUSIC_FILE);
    try {
      const { seen = [] } = await getJson(SITE + "/api/ig-music?seen=1");
      const add = pickTrending(seen, music, start || today());
      music.tracks.push(...add);
      summary.push(`Added ${add.length} trending tracks: ${add.map((t) => `${t.title} (${t.artist})`).join(", ") || "none new that passed the checks"}.`);
    } catch (e) { summary.push(`Couldn't read the trending list (${e.message}).`); }
    const more = await topUp(music);
    if (more.length) summary.push(`Topped up the pool with ${more.length} Sound Collection tracks.`);
    fs.writeFileSync(MUSIC_FILE, JSON.stringify(music, null, 1) + "\n");
    const free = music.tracks.filter((t) => !music.used[t.id] && !(music.deny || {})[t.id]);
    summary.push(`${free.length} unused tracks (${free.filter((t) => t.moods.includes("trending")).length} trending).`);
  } else if (cmd === "finish") {
    const music = readJson(MUSIC_FILE);
    let queue = readJson(QUEUE, []);
    // every Reel queued for the future gets checked, not only this week's
    const now = Date.now(), broken = [];
    for (const e of queue.filter((x) => x.video && Date.parse(x.at) > now)) {
      const bad = checkReel(e);
      if (bad.length) broken.push(`${e.id}: ${bad.join(", ")}`);
    }
    if (broken.length) {
      const ids = new Set(broken.map((b) => b.split(":")[0]));
      queue = queue.filter((e) => !ids.has(e.id));
      for (const [tid, pid] of Object.entries(music.used)) if (ids.has(pid)) delete music.used[tid];
      summary.push(`Left out ${broken.length} broken Reel(s): ${broken.join("; ")}.`);
    }
    const s = swapTracks(queue, music, now);
    summary.push(`Gave ${s.swapped} queued Reels a trending track${s.left ? `; ${s.left} still have a non-trending one` : ""}.`);
    fs.writeFileSync(MUSIC_FILE, JSON.stringify(music, null, 1) + "\n");
    fs.writeFileSync(QUEUE, JSON.stringify(queue, null, 1) + "\n");
    const last = queue.filter((e) => e.video).map((e) => e.id.slice(0, 10)).sort().pop();
    summary.push(`Reels now queued through ${last}.`);
    if (broken.length > 3) { console.log(summary.join("\n")); throw new Error("too many broken Reels; not committing"); }
  } else {
    console.error("usage: node scripts/weekly-reels.js plan | prepare [start] | finish <out-dir>");
    process.exit(2);
  }
  console.log(summary.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.map((l) => "- " + l).join("\n") + "\n");
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { plan, reweight, mergeLog, pickTrending, swapTracks, topUp };
