// Posts the Instagram queue to @playdeepshelf through the Instagram API with
// Unified Login (graph.facebook.com).
//
// ig-queue.json lists posts as {id, caption, at, until} plus either `image` (a picture post) or
// `video` + `cover` (a Reel), and for Reels optionally `music` {id, title, artist}: a track from
// Instagram's music library, attached when the Reel is created. Anything in the queue on main
// goes up (Pranav lets the weekly task merge its own batches). A post goes up in the first
// publish run after `at`; if it is still unposted at `until` (null = never), it is skipped
// instead, so a day's teaser never goes up late.
//
// Reels take Instagram a while to process, so a run creates the containers, polls them for up
// to RUN_BUDGET, publishes the ones that finish, and leaves the rest for the next run (the
// container id is kept in Redis, so nothing is created twice). If a Reel fails to process with
// its library track attached, it is tried once more without the track, so a music problem never
// costs a post.
//
// The access token is the IG_ACCESS_TOKEN environment variable: a Business Integration System
// User token from the Meta app "Deep Shelf Poster", which never expires. With it, /me is the
// system user, so the Instagram account id comes from /me/assigned_instagram_accounts.
//
// Redis keys: ig:user (Instagram account id), ig:done:<id> {state, media?, t, music?},
// ig:err:<id> {msg, t} for the last failure, ig:lock:<id> while a run is posting it,
// ig:c:<id> {c, music} for a container that is still processing.
"use strict";
const store = require("./stats");
const QUEUE = require("./ig-queue.json");

const SITE = "https://deepshelf-game.vercel.app"; // where Instagram fetches the media; posts themselves show deepshelf.io
const API = "https://graph.facebook.com/v27.0";
const HANDLE = "playdeepshelf";
const MAX_PER_RUN = 4;
const RUN_BUDGET = 200000; // ms of polling per run; the cron function may run for 300 s
// Every Reel now carries its own library track and only sound effects of its own (no beat), so
// the track leads and the effects sit under it.
const MUSIC_VOLUME = 85;   // the library track, 1-100
const VIDEO_VOLUME = 75;   // the reel's own sound effects, 1-100

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Which posts are due now, and which have missed their window. Pure, for tests.
function plan(queue, now, done) {
  const t = now.getTime(), due = [], missed = [];
  for (const p of [...queue].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (done.has(p.id) || Date.parse(p.at) > t) continue;
    if (p.until && Date.parse(p.until) <= t) missed.push(p);
    else due.push(p);
  }
  return { due: due.slice(0, MAX_PER_RUN), missed };
}

async function ig(method, path, params) {
  const body = new URLSearchParams(params);
  const url = API + path + (method === "GET" ? "?" + body : "");
  const res = await fetch(url, {
    method,
    body: method === "GET" ? undefined : body,
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    throw new Error(`instagram ${res.status}: ${String(e.message || "request failed").slice(0, 200)}${e.code ? ` (code ${e.code})` : ""}`);
  }
  return json;
}

function token() {
  return (process.env.IG_ACCESS_TOKEN || "").trim() || null;
}

async function userId(t) {
  const [cached] = await store.run([["GET", "ig:user"]]);
  if (cached) return cached;
  const { data = [] } = await ig("GET", "/me/assigned_instagram_accounts", { fields: "id,username", access_token: t });
  const acct = data.find((a) => a.username === HANDLE) || data[0];
  if (!acct) throw new Error("the token has no Instagram account assigned");
  await store.run([["SET", "ig:user", String(acct.id), "EX", String(30 * 86400)]]);
  return String(acct.id);
}

// Creates the media container for a post; returns its id.
async function createContainer(t, uid, p, withMusic) {
  if (!p.video) {
    return (await ig("POST", `/${uid}/media`, { image_url: `${SITE}/${p.image}`, caption: p.caption, access_token: t })).id;
  }
  const params = { media_type: "REELS", video_url: `${SITE}/${p.video}`, caption: p.caption, share_to_feed: "true", access_token: t };
  if (p.cover) params.cover_url = `${SITE}/${p.cover}`;
  if (withMusic) params.audio_configuration = JSON.stringify({ audio_id: String(p.music.id),
    // a voiced Reel (p.mix, e.g. the huss skit) keeps its track low under the voice
    audio_volume: (p.mix && p.mix.music) || MUSIC_VOLUME, video_volume: (p.mix && p.mix.video) || VIDEO_VOLUME });
  return (await ig("POST", `/${uid}/media`, params)).id;
}

async function doneSet(queue) {
  if (!queue.length) return new Set();
  const vals = await store.run([["MGET", ...queue.map((p) => "ig:done:" + p.id)]]);
  return new Set(queue.filter((p, i) => vals[0] && vals[0][i]).map((p) => p.id));
}

const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
const errText = (e) => String(e && e.message ? e.message : e).slice(0, 300);

// One publish run. Returns a short report for the cron log.
// `queue` and `pollMs` are only overridden by tests.
async function run(now = new Date(), queue = QUEUE, pollMs = 8000) {
  if (!store.enabled()) return { ok: false, why: "no store" };
  const tok = token();
  if (!tok) return { ok: false, why: "no IG_ACCESS_TOKEN" };
  const started = Date.now();
  const { due, missed } = plan(queue, now, await doneSet(queue));
  const report = { posted: [], missed: missed.map((p) => p.id), failed: [], waiting: [] };
  for (const p of missed) await store.run([["SET", "ig:done:" + p.id, JSON.stringify({ state: "missed", t: now.toISOString() })], ["DEL", "ig:c:" + p.id]]);
  if (!due.length) return { ok: true, ...report };
  const uid = await userId(tok);

  const fail = async (w, e) => {
    w.over = true;
    await store.run([["SET", "ig:err:" + w.p.id, JSON.stringify({ msg: errText(e), t: new Date().toISOString() }), "EX", String(30 * 86400)],
      ["DEL", "ig:lock:" + w.p.id], ["DEL", "ig:c:" + w.p.id]]);
    report.failed.push({ id: w.p.id, error: errText(e) });
  };
  const start = async (w, withMusic) => { // create (or re-create) the container and remember it
    w.c = await createContainer(tok, uid, w.p, withMusic);
    w.music = withMusic;
    await store.run([["SET", "ig:c:" + w.p.id, JSON.stringify({ c: w.c, music: withMusic }), "EX", String(23 * 3600)]]);
  };
  const posted = async (w, media) => {
    w.over = true;
    const rec = { state: "posted", media, t: new Date().toISOString(), ...(w.p.music ? { music: w.music } : {}) };
    await store.run([["SET", "ig:done:" + w.p.id, JSON.stringify(rec)], ["DEL", "ig:err:" + w.p.id], ["DEL", "ig:c:" + w.p.id]]);
    report.posted.push(w.p.id);
  };

  // claim each due post and make sure it has a container
  const work = [];
  for (const p of due) {
    const [claimed] = await store.run([["SET", "ig:lock:" + p.id, "1", "NX", "EX", "600"]]);
    if (claimed !== "OK") continue;
    const w = { p, over: false };
    work.push(w);
    const [saved] = await store.run([["GET", "ig:c:" + p.id]]);
    const s = parse(saved);
    if (s && s.c) { w.c = s.c; w.music = !!s.music; continue; }
    const wantMusic = !!(p.video && p.music && p.music.id);
    try { await start(w, wantMusic); }
    catch (e) {
      if (!wantMusic) { await fail(w, e); continue; }
      try { await start(w, false); } catch (e2) { await fail(w, e2); }
    }
  }

  // poll until each container is ready, then publish it
  for (;;) {
    for (const w of work.filter((x) => !x.over)) {
      try {
        const st = await ig("GET", `/${w.c}`, { fields: "status_code,status", access_token: tok });
        if (st.status_code === "FINISHED") {
          const { id } = await ig("POST", `/${uid}/media_publish`, { creation_id: w.c, access_token: tok });
          await posted(w, id);
        } else if (st.status_code === "PUBLISHED") {
          await posted(w, null); // published by an earlier run that didn't get to record it
        } else if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
          if (w.music) await start(w, false); // try once more without the library track
          else await fail(w, `instagram could not process the ${w.p.video ? "video" : "image"} (${st.status_code}${st.status ? ": " + String(st.status).slice(0, 120) : ""})`);
        }
      } catch (e) { await fail(w, e); }
    }
    if (!work.some((x) => !x.over) || Date.now() - started > RUN_BUDGET) break;
    await sleep(work.some((x) => !x.over && x.p.video) ? pollMs : Math.min(pollMs, 2500));
  }

  // anything still processing is picked up by the next run
  for (const w of work.filter((x) => !x.over)) {
    await store.run([["DEL", "ig:lock:" + w.p.id]]);
    report.waiting.push(w.p.id);
  }
  return { ok: report.failed.length === 0, ...report };
}

// Searches Instagram's music library (the tracks it lets apps attach to Reels), for /api/ig-music.
// With no query it is Instagram's popular list. `pages` follows the paging cursor when Instagram
// gives one, for more than one page of results.
async function searchMusic(q, pages = 1) {
  const tok = token();
  if (!tok) throw new Error("no IG_ACCESS_TOKEN");
  const params = { audio_type: "music", user_id: await userId(tok), access_token: tok };
  if (q) params.search_query = q;
  const out = [], ids = new Set();
  for (let pg = 0; pg < pages; pg++) {
    const { audio = [], paging } = await ig("GET", "/ig_audio", params);
    for (const a of audio) {
      const id = String(a.audio_id);
      if (ids.has(id)) continue;
      ids.add(id);
      // any explicit-content flag Instagram sends along is passed on, so explicit songs can be skipped
      const flag = Object.keys(a).find((k) => /explicit/i.test(k));
      out.push({
        id, title: a.title, artist: a.display_artist,
        seconds: Math.round((a.duration_in_ms || 0) / 1000), preview: a.on_platform_audio_preview_link || null,
        ...(flag ? { explicit: !!a[flag] } : {}),
      });
    }
    const after = paging && paging.cursors && paging.cursors.after;
    if (!after || !audio.length) break;
    params.after = after;
  }
  return out;
}

// Pranav (Dec 7): "make sure to only use trending audios". Instagram's popular list holds about 25
// songs at a time and changes every few days, so every publish run notes what is on it in the
// Redis hash ig:pop (track id -> {title, artist, seconds, first, last, runs}); the weekly task reads
// it (GET /api/ig-music?seen=1), picks the catchy, clean ones into social/music.json as
// "trending" and gives them to the Reels still waiting. Best effort: it never stops a run.
const POP = "ig:pop";
async function notePopular(now = new Date()) {
  try {
    const list = await searchMusic("", 3);
    if (!list.length) return 0;
    const day = now.toISOString().slice(0, 10);
    const [old] = await store.run([["HMGET", POP, ...list.map((t) => t.id)]]);
    await store.run(list.map((t, i) => {
      const o = parse(old && old[i]) || {};
      return ["HSET", POP, t.id, JSON.stringify({ title: t.title, artist: t.artist, seconds: t.seconds, ...("explicit" in t ? { explicit: t.explicit } : {}),
        first: o.first || day, last: day, runs: (o.runs || 0) + 1 })];
    }).concat([["EXPIRE", POP, String(60 * 86400)]]));
    return list.length;
  } catch (e) {
    return 0;
  }
}
// Everything noted in ig:pop, most recently seen first, for /api/ig-music?seen=1.
async function seenPopular() {
  const [flat] = await store.run([["HGETALL", POP]]);
  const out = [];
  if (Array.isArray(flat)) for (let i = 0; i + 1 < flat.length; i += 2) { const v = parse(flat[i + 1]); if (v) out.push({ id: String(flat[i]), ...v }); }
  return out.sort((a, b) => String(b.last).localeCompare(String(a.last)) || (b.runs || 0) - (a.runs || 0));
}

// Which video format a queue entry is, for comparing how formats do. Newer entries say so in
// `format`; older ids end in the kind of Reel they were. Pure, for tests.
function formatOf(p) {
  if (p.format) return p.format;
  const id = String(p.id);
  if (/^(starter|welcome)-/.test(id)) return "picture";
  const m = id.match(/-(prompt|answers|passage|loot)$/);
  return m ? { prompt: "countdown", answers: "ladder", passage: "passage", loot: "loot" }[m[1]] : id.split("-").pop();
}

// The numbers Instagram gives for each post that went up (views, reach, likes, comments, shares,
// saves, average watch time), with its format, for /api/ig/insights. The weekly task reads these
// to give formats that do well more slots. Cached for an hour so the endpoint can't eat the
// account's API rate limit.
const METRICS = ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions"];
async function insights(now = new Date(), queue = QUEUE) {
  const tok = token();
  if (!tok || !store.enabled()) return { ok: false, why: !tok ? "no IG_ACCESS_TOKEN" : "no store" };
  const [cached] = await store.run([["GET", "ig:insights"]]);
  const c = parse(cached);
  if (c) return { ...c, cached: true };
  const posted = queue.length ? (await store.run([["MGET", ...queue.map((p) => "ig:done:" + p.id)]]))[0] || [] : [];
  const items = queue.map((p, i) => ({ p, d: parse(posted[i]) })).filter((x) => x.d && x.d.state === "posted" && x.d.media);
  const one = async ({ p, d }) => {
    const row = { id: p.id, format: formatOf(p), type: p.video ? "reel" : "image", ...(p.topic ? { topic: p.topic } : {}), ...(p.scene ? { scene: p.scene } : {}), posted: d.t, media: d.media };
    try {
      const m = await ig("GET", `/${d.media}`, { fields: "permalink,like_count,comments_count", access_token: tok });
      row.link = m.permalink; row.likes = m.like_count; row.comments = m.comments_count;
    } catch (e) { row.error = errText(e); }
    const read = async (list) => {
      const { data = [] } = await ig("GET", `/${d.media}/insights`, { metric: list.join(","), access_token: tok });
      for (const x of data) row[x.name] = x.values && x.values[0] ? x.values[0].value : x.total_value ? x.total_value.value : null;
    };
    try {
      await read(p.video ? [...METRICS, "ig_reels_avg_watch_time"] : METRICS);
      // Newer metrics Meta still marks as in development, so they are read apart: skip rate (share of
      // views gone within 3 seconds) and reposts. Losing one never costs the numbers above.
      if (p.video) for (const m of ["reels_skip_rate", "reposts"]) await read([m]).catch(() => {});
    } catch (e) { // an older API version or an image may not know every metric; fall back to the basics
      try { await read(["reach", "likes", "comments", "shares", "saved"]); } catch (e2) { row.insightsError = errText(e2); }
    }
    return row;
  };
  const rows = await Promise.all(items.map(one));
  const out = { ok: true, at: now.toISOString(), posts: rows };
  if (!rows.some((r) => r.insightsError)) await store.run([["SET", "ig:insights", JSON.stringify(out), "EX", "3600"]]);
  return out;
}

// The account's own totals (followers, following, posts) for the daily numbers.
async function account() {
  const tok = token();
  if (!tok || !store.enabled()) return { ok: false, why: !tok ? "no IG_ACCESS_TOKEN" : "no store" };
  const uid = await userId(tok);
  const a = await ig("GET", "/" + uid, { fields: "username,followers_count,follows_count,media_count", access_token: tok });
  return { ok: true, username: a.username, followers: a.followers_count, following: a.follows_count, posts: a.media_count };
}

// What's queued, what went up, and what failed, for /api/ig-status. Never includes the token.
async function status(now = new Date()) {
  const configured = !!(process.env.IG_ACCESS_TOKEN || "").trim();
  const near = QUEUE.filter((p) => Math.abs(Date.parse(p.at) - now.getTime()) < 8 * 86400000);
  let done = [], errs = [];
  if (store.enabled() && near.length) {
    const out = await store.run([["MGET", ...near.map((p) => "ig:done:" + p.id)], ["MGET", ...near.map((p) => "ig:err:" + p.id)]]);
    done = out[0] || []; errs = out[1] || [];
  }
  return {
    configured,
    queued: QUEUE.length,
    lastQueued: QUEUE.length ? QUEUE[QUEUE.length - 1].at : null,
    posts: near.map((p, i) => {
      const d = parse(done[i]), e = parse(errs[i]);
      return {
        id: p.id, at: p.at, type: p.video ? "reel" : "image",
        ...(p.music ? { music: `${p.music.title} (${p.music.artist})` } : {}),
        state: d ? d.state : "waiting",
        ...(d && d.t ? { when: d.t } : {}),
        ...(d && d.music === false ? { musicDropped: true } : {}),
        ...(e && !d ? { error: e.msg } : {}),
      };
    }),
  };
}

module.exports = { plan, run, status, insights, account, formatOf, searchMusic, notePopular, seenPopular, ig, token, parse, errText, QUEUE, SITE, MAX_PER_RUN };
