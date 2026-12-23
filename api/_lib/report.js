// The daily numbers: one snapshot per game day with the site (visitors, where they came from,
// starts, guesses, finishes, shares) and social media (Instagram followers and each post's likes
// and comments, plus TikTok and YouTube when their public pages give counts). The cron
// api/cron/daily-stats.js saves yesterday's every morning as snap:<date>, so the social numbers
// build up a history; GET /api/cron/daily-stats?days=7 returns the last few days for the morning rundown.
"use strict";
const store = require("./stats");
const analytics = require("./analytics");
const instagram = require("./instagram");
const socials = require("./socials");
const { dayIndex, isoDay, puzzleFor } = require("./game");

const DAY = 86400000;
// Game starts were first counted partway through 2026-12-07, after many games had already been
// played, so finishes can't be compared with starts until the next day.
const STARTS_SINCE = "2026-12-08";
const shift = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
const settle = async (p) => { try { return await p; } catch (e) { return { ok: false, why: String(e.message || e).slice(0, 160) }; } };

async function site(date) {
  const idx = dayIndex(date);
  const n = idx === null ? 5 : puzzleFor(idx).length;
  const [a, g] = await Promise.all([analytics.read(date), store.read(date, n)]);
  const total = g.scores.reduce((s, c) => s + c, 0);
  const sum = g.scores.reduce((s, c, v) => s + c * v, 0);
  let best = 0; g.scores.forEach((c, v) => { if (c) best = v; });
  const guesses = Object.values(a.guesses).reduce((s, c) => s + c, 0);
  return {
    ...a,
    finished: g.players,
    avgShelves: total ? Math.round((sum / total) * 10) / 10 : null,
    bestShelves: total ? best : null,
    guessTotal: guesses,
    hitRate: guesses ? Math.round(((a.guesses.hit || 0) / guesses) * 100) : null,
    finishRate: date >= STARTS_SINCE && a.started ? Math.round((g.players / a.started) * 100) : null,
  };
}

async function social() {
  const [acct, ins, tiktok, youtube] = await Promise.all([settle(instagram.account()), settle(instagram.insights()), settle(socials.tiktok()), settle(socials.youtube())]);
  const posts = (ins.posts || []).filter((p) => !p.error).map((p) => {
    const row = { id: p.id, format: p.format, posted: p.posted, link: p.link, likes: p.likes, comments: p.comments };
    for (const k of ["views", "reach", "shares", "saved"]) if (p[k] != null) row[k] = p[k];
    return row;
  });
  const sum = (k) => posts.reduce((s, p) => s + (Number(p[k]) || 0), 0);
  return {
    instagram: {
      ...(acct.ok ? { followers: acct.followers, following: acct.following, posts: acct.posts } : { accountError: acct.why }),
      likes: sum("likes"), comments: sum("comments"),
      ...(posts.some((p) => p.views != null) ? { views: sum("views"), shares: sum("shares"), saved: sum("saved") } : { viewsMissing: "token lacks the insights permission" }),
      perPost: posts,
      ...(ins.ok === false ? { insightsError: ins.why } : {}),
    },
    tiktok, youtube,
  };
}

// Builds (and with save, stores) the snapshot for one day.
async function snapshot(date, { withSocial = true, save = true, now = new Date() } = {}) {
  const snap = { date, at: now.toISOString(), site: await site(date) };
  if (withSocial) Object.assign(snap, await social());
  if (save) await store.run([["SET", "snap:" + date, JSON.stringify(snap), "EX", analytics.KEEP]]);
  return snap;
}

// What Instagram gained between two snapshots. The queue drops posts a few days after they go up, so the
// totals cover a moving set of posts and can fall while every post gains: likes, comments and views are
// counted post by post, over the posts in the newer snapshot (a new post counts in full). Pure, for tests.
function instagramChange(cur, prev) {
  const change = {};
  if (cur.followers != null && prev.followers != null) change.followers = cur.followers - prev.followers;
  const before = new Map((prev.perPost || []).map((p) => [p.id, p]));
  if (cur.perPost && prev.perPost) for (const k of ["likes", "comments", "views"]) {
    if (cur[k] == null || prev[k] == null) continue;
    change[k] = cur.perPost.reduce((n, p) => {
      const was = before.get(p.id);
      return p[k] == null || (was && was[k] == null) ? n : n + p[k] - (was ? was[k] : 0);
    }, 0);
  }
  return change;
}

// The last `days` finished days (newest first), today so far, and retention by first-visit day.
async function report(days = 7, now = new Date(), live = false) {
  const today = utcToday(now);
  const dates = Array.from({ length: days }, (_, i) => shift(today, -1 - i));
  const [saved] = await store.run([["MGET", ...dates.map((d) => "snap:" + d)]]);
  const daysOut = await Promise.all(dates.map(async (d, i) => parse(saved && saved[i]) || { ...(await snapshot(d, { withSocial: false, save: false, now })), note: "no morning snapshot; site numbers only" }));
  // snapshots saved before STARTS_SINCE existed still carry a rate
  daysOut.forEach((s) => { if (s.date < STARTS_SINCE && s.site) s.site.finishRate = null; });
  // day-over-day change in the social numbers
  daysOut.forEach((s, i) => {
    const prev = daysOut.slice(i + 1).find((p) => p.instagram && p.instagram.followers != null);
    if (s.instagram && prev) s.instagram.change = instagramChange(s.instagram, prev.instagram);
  });
  const cohorts = Array.from({ length: 31 }, (_, i) => shift(today, -1 - i));
  const retention = (await analytics.retention(cohorts, today)).filter((r) => r.size);
  const out = { ok: true, at: now.toISOString(), today: { date: today, ...(await site(today)) }, days: daysOut, retention, trackingSince: "2026-12-07" };
  if (live) out.socialNow = await social(); // social totals right now, when a snapshot is missing or stale
  return out;
}

module.exports = { snapshot, report, instagramChange, site, social, shift, utcToday, isoDay };
