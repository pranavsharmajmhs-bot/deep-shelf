// Comments on @playdeepshelf's own posts: reading them, and posting the replies queued in
// ig-replies.json through the Instagram API (instagram_manage_comments on IG_ACCESS_TOKEN).
//
// ig-replies.json lists replies as {post, to, text} plus optionally `has` (a few words the
// comment must contain, when someone commented twice): `post` is the queue id of one of our
// posts and `to` the commenter's username. Replying through the browser got refused as
// automated (Dec 9, 2026), so replies go out here, a few per publish run and spaced out, like
// someone working through their notifications. Each reply goes up once: Redis keeps
// ig:rep:<hash> {state, id?, t} for 400 days. A reply whose comment can't be found (deleted, or
// not there yet) is tried again on later runs.
"use strict";
const crypto = require("crypto");
const store = require("./stats");
const { ig, token, parse, errText, QUEUE } = require("./instagram");
const REPLIES = require("./ig-replies.json");

const MAX_REPLIES = 3;   // per publish run
const GAP_MS = 25000;    // between replies in one run
const KEEP = String(400 * 86400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (r) => "ig:rep:" + crypto.createHash("sha1").update(`${r.post}|${r.to}|${r.text}`).digest("hex").slice(0, 16);

// Which replies still need to go up, oldest first. Pure, for tests.
function pending(replies, doneKeys, max = MAX_REPLIES) {
  return replies.filter((r) => !doneKeys.has(keyOf(r))).slice(0, max);
}

// The comment a reply answers: by username, and by `has` when given. Pure, for tests.
function findComment(comments, r) {
  const has = r.has ? r.has.toLowerCase() : null;
  return comments.find((c) => c.username === r.to && (!has || String(c.text || "").toLowerCase().includes(has))) || null;
}

async function mediaOf(ids) {
  if (!ids.length) return {};
  const [vals] = await store.run([["MGET", ...ids.map((id) => "ig:done:" + id)]]);
  const out = {};
  ids.forEach((id, i) => { const d = parse(vals && vals[i]); if (d && d.media) out[id] = d.media; });
  return out;
}

async function commentsOn(tok, media) {
  const { data = [] } = await ig("GET", `/${media}/comments`, { fields: "id,username,text,timestamp,like_count,replies{id,username,text,timestamp}", limit: "50", access_token: tok });
  return data;
}

// One reply pass, called at the end of each publish run. `wait` is only overridden by tests.
async function replyRun(replies = REPLIES, wait = GAP_MS) {
  const tok = token();
  if (!tok || !store.enabled() || !replies.length) return { replied: 0 };
  const [vals] = await store.run([["MGET", ...replies.map(keyOf)]]);
  const done = new Set(replies.map(keyOf).filter((k, i) => vals && vals[i]));
  const todo = pending(replies, done);
  if (!todo.length) return { replied: 0 };
  const media = await mediaOf([...new Set(todo.map((r) => r.post))]);
  const cache = {}, out = { replied: 0, waiting: [], failed: [] };
  for (const r of todo) {
    const m = media[r.post];
    if (!m) { out.waiting.push(`${r.post}/${r.to}: post not up`); continue; }
    try {
      cache[m] = cache[m] || await commentsOn(tok, m);
      const c = findComment(cache[m], r);
      if (!c) { out.waiting.push(`${r.post}/${r.to}: comment not found`); continue; }
      if (out.replied) await sleep(wait);
      const { id } = await ig("POST", `/${c.id}/replies`, { message: r.text, access_token: tok });
      await store.run([["SET", keyOf(r), JSON.stringify({ state: "posted", id, t: new Date().toISOString() }), "EX", KEEP]]);
      out.replied++;
    } catch (e) {
      out.failed.push(`${r.post}/${r.to}: ${errText(e)}`);
    }
  }
  return out;
}

// Every comment on the last `days` days of our posts, with our replies, for /api/ig-status?comments=1.
// Comments are public on Instagram anyway; this shows nothing more.
async function recent(days = 7, now = new Date()) {
  const tok = token();
  if (!tok || !store.enabled()) return { ok: false, why: !tok ? "no IG_ACCESS_TOKEN" : "no store" };
  const ids = QUEUE.filter((p) => p.video && now - Date.parse(p.at) < days * 86400000 && Date.parse(p.at) <= now).map((p) => p.id);
  const media = await mediaOf(ids);
  const posts = await Promise.all(Object.entries(media).map(async ([id, m]) => {
    try { return { id, comments: (await commentsOn(tok, m)).map((c) => ({ user: c.username, text: c.text, t: c.timestamp, likes: c.like_count, replies: ((c.replies && c.replies.data) || []).map((x) => ({ user: x.username, text: x.text })) })) }; }
    catch (e) { return { id, error: errText(e) }; }
  }));
  return { ok: true, posts: posts.filter((p) => p.error || p.comments.length) };
}

module.exports = { pending, findComment, keyOf, replyRun, recent, MAX_REPLIES };
