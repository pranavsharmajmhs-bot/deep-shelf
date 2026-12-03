// Posts the approved Instagram queue to @playdeepshelf through the Instagram API with
// Unified Login (graph.facebook.com).
//
// ig-queue.json lists posts as {id, image, caption, at, until}. Anything in it on main has been
// approved by Pranav. A post goes up in the first publish run after `at`; if it is still
// unposted at `until` (null = never), it is skipped instead, so a day's teaser never goes up late.
//
// The access token is the IG_ACCESS_TOKEN environment variable: a Business Integration System
// User token from the Meta app "Deep Shelf Poster", which never expires. With it, /me is the
// system user, so the Instagram account id comes from /me/assigned_instagram_accounts.
//
// Redis keys: ig:user (Instagram account id), ig:done:<id> {state, media?, t},
// ig:err:<id> {msg, t} for the last failure, ig:lock:<id> while a run is posting it.
"use strict";
const store = require("./stats");
const QUEUE = require("./ig-queue.json");

const SITE = "https://deepshelf-game.vercel.app";
const API = "https://graph.facebook.com/v27.0";
const HANDLE = "playdeepshelf";
const MAX_PER_RUN = 4;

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
    signal: AbortSignal.timeout(15000),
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

async function publishOne(t, uid, p) {
  const { id: container } = await ig("POST", `/${uid}/media`, { image_url: `${SITE}/${p.image}`, caption: p.caption, access_token: t });
  for (let i = 0; i < 6; i++) {
    const { status_code } = await ig("GET", `/${container}`, { fields: "status_code", access_token: t });
    if (status_code === "FINISHED") break;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error("instagram could not process the image (" + status_code + ")");
    await sleep(2500);
  }
  const { id } = await ig("POST", `/${uid}/media_publish`, { creation_id: container, access_token: t });
  return id;
}

async function doneSet(queue) {
  if (!queue.length) return new Set();
  const vals = await store.run([["MGET", ...queue.map((p) => "ig:done:" + p.id)]]);
  return new Set(queue.filter((p, i) => vals[0] && vals[0][i]).map((p) => p.id));
}

// One publish run. Returns a short report for the cron log.
async function run(now = new Date()) {
  if (!store.enabled()) return { ok: false, why: "no store" };
  const tok = token();
  if (!tok) return { ok: false, why: "no IG_ACCESS_TOKEN" };
  const { due, missed } = plan(QUEUE, now, await doneSet(QUEUE));
  const report = { posted: [], missed: missed.map((p) => p.id), failed: [] };
  for (const p of missed) await store.run([["SET", "ig:done:" + p.id, JSON.stringify({ state: "missed", t: now.toISOString() })]]);
  if (!due.length) return { ok: true, ...report };
  const uid = await userId(tok);
  for (const p of due) {
    const [claimed] = await store.run([["SET", "ig:lock:" + p.id, "1", "NX", "EX", "900"]]);
    if (claimed !== "OK") continue;
    try {
      const media = await publishOne(tok, uid, p);
      await store.run([["SET", "ig:done:" + p.id, JSON.stringify({ state: "posted", media, t: new Date().toISOString() })], ["DEL", "ig:err:" + p.id]]);
      report.posted.push(p.id);
    } catch (e) {
      await store.run([["SET", "ig:err:" + p.id, JSON.stringify({ msg: String(e.message).slice(0, 300), t: new Date().toISOString() }), "EX", String(30 * 86400)], ["DEL", "ig:lock:" + p.id]]);
      report.failed.push({ id: p.id, error: String(e.message).slice(0, 300) });
    }
  }
  return { ok: report.failed.length === 0, ...report };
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
  const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
  return {
    configured,
    queued: QUEUE.length,
    lastQueued: QUEUE.length ? QUEUE[QUEUE.length - 1].at : null,
    posts: near.map((p, i) => {
      const d = parse(done[i]), e = parse(errs[i]);
      return { id: p.id, at: p.at, state: d ? d.state : "waiting", ...(d && d.t ? { when: d.t } : {}), ...(e && !d ? { error: e.msg } : {}) };
    }),
  };
}

module.exports = { plan, run, status, QUEUE, SITE, MAX_PER_RUN };
