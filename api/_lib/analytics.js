// Site analytics, kept in the same Upstash Redis as the game stats (see stats.js), so Pranav
// gets real numbers without a third-party tracker or cookie banner. Only counts are stored:
// the browser's random player id (the same one /api/finish uses) is used to count people once
// and to tell new players from returning ones, and is never linked to anything else.
//
// Keys, per game day D (the player's date, which /api/today also uses), kept KEEP days:
//   an:D:pv            page loads                      an:D:u   unique visitors (HyperLogLog)
//   an:D:new / :ret    first-time / returning visitors an:D:st  people who started a game (HLL)
//   an:D:ref           referrer host -> visitors       an:D:src utm_source (or ?src=) -> visitors
//   an:D:dev           mobile/desktop -> visitors      an:D:cc  country -> visitors
//   an:D:app           instagram/tiktok/facebook (their built-in browsers) or browser -> visitors
//   an:D:ev            event.app -> count: how a share ended, friend challenges, reminders (EVENTS)
//   an:D:sh            share method -> clicks          an:D:g   guess result -> count
//   an:D:seen:<pid>    marks a visitor counted today (3 days)
//   an:first:<pid>     the day a visitor was first seen
//   an:cohort:F        for visitors first seen on day F: "0" -> how many, "N" -> how many came
//                      back N days later (retention)
//   snap:D             the morning snapshot for day D (site + social), written by
//                      api/cron/daily-stats.js
"use strict";
const store = require("./stats");

const KEEP = String(400 * 86400);
const DAY = 86400000;
const HOST = /^[a-z0-9.-]{1,80}$/;
const TAG = /^[a-z0-9_.-]{1,40}$/;
const OWN = /(^|\.)deepshelf\.io$|vercel\.app$|^localhost$/;
const GUESS = new Set(["hit", "miss", "suggest", "choose", "ambiguous", "why"]);
const SHARE = new Set(["copy", "share"]);
const APPS = new Set(["instagram", "tiktok", "facebook", "browser"]);
// share_* and copy_*: whether the tap on Share or Copy worked. vs_*: a friend's challenge opened,
// and a game finished after one. buzzer: an answer still in the box that counted when time ran out.
const EVENTS = new Set(["share_done", "share_closed", "share_failed", "copy_done", "copy_failed", "vs_open", "vs_finish", "buzzer", "remind", "install"]);
const MAX_FIELDS = 300; // a hash with this many fields stops taking new ones (stops junk floods)

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Cleans what the browser sends. Returns null fields for anything that doesn't look right.
function clean({ ref, src, mobile } = {}) {
  let host = null;
  if (typeof ref === "string" && ref) {
    host = ref.toLowerCase().replace(/^www\./, "").slice(0, 80);
    if (!HOST.test(host) || OWN.test(host)) host = null;
  }
  let tag = typeof src === "string" ? src.toLowerCase().trim().slice(0, 40) : "";
  if (!TAG.test(tag)) tag = null;
  return { host, tag, dev: mobile === true ? "mobile" : mobile === false ? "desktop" : null };
}

// Adds to a hash field, unless the hash is already full of other fields.
async function bump(key, field) {
  const [has, len] = await store.run([["HEXISTS", key, field], ["HLEN", key]]);
  if (!has && len >= MAX_FIELDS) return;
  await store.run([["HINCRBY", key, field, "1"], ["EXPIRE", key, KEEP]]);
}

// One page load. info: {ref, src, mobile}, country: two-letter code from Vercel's header.
async function visit(date, pid, info, country) {
  const k = "an:" + date;
  const [, , fresh] = await store.run([
    ["INCR", k + ":pv"], ["PFADD", k + ":u", pid],
    ["SET", `${k}:seen:${pid}`, "1", "NX", "EX", String(3 * 86400)],
    ["EXPIRE", k + ":pv", KEEP], ["EXPIRE", k + ":u", KEEP],
  ]);
  if (fresh !== "OK") return { counted: false };
  const [, first] = await store.run([["SET", "an:first:" + pid, date, "NX", "EX", KEEP], ["GET", "an:first:" + pid]]);
  const age = first ? daysBetween(first, date) : 0;
  const isNew = !first || age <= 0;
  const cmds = [["INCR", k + (isNew ? ":new" : ":ret")], ["EXPIRE", k + (isNew ? ":new" : ":ret"), KEEP]];
  const cohort = "an:cohort:" + (isNew ? date : first);
  if (isNew) cmds.push(["HINCRBY", cohort, "0", "1"]);
  else if (age <= 60) cmds.push(["HINCRBY", cohort, String(age), "1"]);
  cmds.push(["EXPIRE", cohort, KEEP]);
  await store.run(cmds);
  const { host, tag, dev } = clean(info);
  const cc = typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : null;
  if (host) await bump(k + ":ref", host);
  else await bump(k + ":ref", "direct");
  if (tag) await bump(k + ":src", tag);
  if (dev) await bump(k + ":dev", dev);
  if (cc) await bump(k + ":cc", cc);
  if (info && APPS.has(info.app)) await bump(k + ":app", info.app);
  return { counted: true, returning: !isNew };
}

async function start(date, pid) {
  await store.run([["PFADD", `an:${date}:st`, pid], ["EXPIRE", `an:${date}:st`, KEEP]]);
}

async function share(date, how) {
  if (!SHARE.has(how)) return;
  await store.run([["HINCRBY", `an:${date}:sh`, how, "1"], ["EXPIRE", `an:${date}:sh`, KEEP]]);
}

async function event(date, name, app) {
  if (!EVENTS.has(name)) return;
  const key = `an:${date}:ev`;
  await store.run([["HINCRBY", key, `${name}.${APPS.has(app) ? app : "browser"}`, "1"], ["EXPIRE", key, KEEP]]);
}

// Called by /api/guess for every answer checked.
async function guess(date, result) {
  if (!GUESS.has(result)) return;
  await store.run([["HINCRBY", `an:${date}:g`, result, "1"], ["EXPIRE", `an:${date}:g`, KEEP]]);
}

const pairs = (arr) => {
  const o = {};
  if (Array.isArray(arr)) for (let j = 0; j + 1 < arr.length; j += 2) o[arr[j]] = Number(arr[j + 1]) || 0;
  return o;
};
const top = (o, n = 8) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));

// Everything counted for day D.
async function read(date) {
  const k = "an:" + date;
  const out = await store.run([
    ["GET", k + ":pv"], ["PFCOUNT", k + ":u"], ["GET", k + ":new"], ["GET", k + ":ret"], ["PFCOUNT", k + ":st"],
    ["HGETALL", k + ":ref"], ["HGETALL", k + ":src"], ["HGETALL", k + ":dev"], ["HGETALL", k + ":cc"],
    ["HGETALL", k + ":sh"], ["HGETALL", k + ":g"], ["HGETALL", k + ":app"], ["HGETALL", k + ":ev"],
  ]);
  const n = (v) => Number(v) || 0;
  return {
    pageviews: n(out[0]), visitors: n(out[1]), newVisitors: n(out[2]), returning: n(out[3]), started: n(out[4]),
    referrers: top(pairs(out[5])), sources: top(pairs(out[6])), devices: pairs(out[7]), countries: top(pairs(out[8])),
    shares: pairs(out[9]), guesses: pairs(out[10]),
    apps: pairs(out[11]), events: pairs(out[12]),
  };
}

// Retention for visitors first seen on each of the given days: how many came back 1, 3, 7 and
// 30 days later (null while that day hasn't happened yet).
async function retention(dates, today) {
  if (!dates.length) return [];
  const out = await store.run(dates.map((d) => ["HGETALL", "an:cohort:" + d]));
  return dates.map((d, i) => {
    const c = pairs(out[i]), size = c["0"] || 0, row = { cohort: d, size };
    for (const n of [1, 3, 7, 30]) row["d" + n] = daysBetween(d, today) > n ? c[String(n)] || 0 : null;
    return row;
  });
}

module.exports = { clean, visit, start, share, event, guess, read, retention, daysBetween, KEEP };
