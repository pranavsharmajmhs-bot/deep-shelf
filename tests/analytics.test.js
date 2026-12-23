const test = require("node:test");
const assert = require("node:assert");
const stats = require("../api/_lib/stats");
const analytics = require("../api/_lib/analytics");
const socials = require("../api/_lib/socials");

// Vercel runs these tests while building a preview, where real counting is switched off.
delete process.env.VERCEL_ENV;

// In-memory stand-in for the Redis commands the analytics code uses.
function fakeStore() {
  const kv = new Map(), hs = new Map(), sets = new Map();
  return async (cmds) => cmds.map(([c, k, ...a]) => {
    if (c === "SET") { if (a.includes("NX") && kv.has(k)) return null; kv.set(k, a[0]); return "OK"; }
    if (c === "GET") return kv.has(k) ? kv.get(k) : null;
    if (c === "MGET") return [k, ...a].map((x) => (kv.has(x) ? kv.get(x) : null));
    if (c === "INCR") { const v = Number(kv.get(k) || 0) + 1; kv.set(k, String(v)); return v; }
    if (c === "PFADD") { const s = sets.get(k) || new Set(); const n = s.size; a.forEach((x) => s.add(x)); sets.set(k, s); return s.size > n ? 1 : 0; }
    if (c === "PFCOUNT") return (sets.get(k) || new Set()).size;
    if (c === "HINCRBY") { const h = hs.get(k) || new Map(); h.set(a[0], (h.get(a[0]) || 0) + Number(a[1])); hs.set(k, h); return h.get(a[0]); }
    if (c === "HEXISTS") return (hs.get(k) || new Map()).has(a[0]) ? 1 : 0;
    if (c === "HLEN") return (hs.get(k) || new Map()).size;
    if (c === "HGETALL") return [...(hs.get(k) || new Map())].flatMap(([f, v]) => [f, String(v)]);
    if (c === "EXPIRE") return 1;
    throw new Error("unknown " + c);
  });
}
function call(handler, method, url, body, headers = {}) {
  return new Promise((resolve) => {
    const res = { setHeader() {}, end(b) { this.body = b; resolve(this); } };
    Promise.resolve(handler({ method, url, headers, body }, res));
  });
}

test("referrers and sources are cleaned, our own domain is not a referrer", () => {
  assert.deepStrictEqual(analytics.clean({ ref: "www.Instagram.com", src: "IG", mobile: true }), { host: "instagram.com", tag: "ig", dev: "mobile" });
  assert.strictEqual(analytics.clean({ ref: "deepshelf.io" }).host, null);
  assert.strictEqual(analytics.clean({ ref: "<script>" }).host, null);
  assert.strictEqual(analytics.clean({ src: "a b" }).tag, null);
  assert.strictEqual(analytics.clean({}).dev, null);
});

test("visits, starts, shares and guesses are counted, and returning players are told apart", async () => {
  const hit = require("../api/stats"), guess = require("../api/guess");
  stats.useStore(fakeStore());
  const v = (pid, date, extra = {}) => call(hit, "POST", "/api/stats", { e: "visit", date, pid, ...extra }, { "x-vercel-ip-country": "US" });
  let r = await v("aaaaaaaaaaaa01", "2026-12-01", { ref: "l.instagram.com", src: "ig", mobile: true, app: "instagram" });
  assert.strictEqual(r.statusCode, 200);
  assert.deepStrictEqual(JSON.parse(r.body), { ok: true, counted: true, returning: false });
  await v("aaaaaaaaaaaa01", "2026-12-01"); // a reload: a page view, not a new visitor
  await v("bbbbbbbbbbbb02", "2026-12-01", { mobile: false });
  r = await v("aaaaaaaaaaaa01", "2026-12-02");
  assert.strictEqual(JSON.parse(r.body).returning, true);
  await call(hit, "POST", "/api/stats", { e: "start", date: "2026-12-01", pid: "aaaaaaaaaaaa01" });
  await call(hit, "POST", "/api/stats", { e: "start", date: "2026-12-01", pid: "aaaaaaaaaaaa01" });
  await call(hit, "POST", "/api/stats", { e: "share", date: "2026-12-01", pid: "aaaaaaaaaaaa01", how: "copy" });
  await call(guess, "POST", "/api/guess", { date: "2026-12-01", i: 0, guess: "Kitty Bennet" });
  await call(guess, "POST", "/api/guess", { date: "2026-12-01", i: 0, guess: "zzz not a thing" });
  await call(hit, "POST", "/api/stats", { e: "event", date: "2026-12-01", pid: "aaaaaaaaaaaa01", name: "copy_done", app: "instagram" });
  await call(hit, "POST", "/api/stats", { e: "event", date: "2026-12-01", pid: "aaaaaaaaaaaa01", name: "vs_open", app: "<b>" });
  await call(hit, "POST", "/api/stats", { e: "event", date: "2026-12-01", pid: "aaaaaaaaaaaa01", name: "made_up" });
  const d1 = await analytics.read("2026-12-01");
  assert.deepStrictEqual(d1.events, { "copy_done.instagram": 1, "vs_open.browser": 1 });
  assert.deepStrictEqual(d1.apps, { instagram: 1 });
  assert.strictEqual(d1.pageviews, 3);
  assert.strictEqual(d1.visitors, 2);
  assert.strictEqual(d1.newVisitors, 2);
  assert.strictEqual(d1.started, 1);
  assert.deepStrictEqual(d1.referrers, { "l.instagram.com": 1, direct: 1 });
  assert.deepStrictEqual(d1.sources, { ig: 1 });
  assert.deepStrictEqual(d1.devices, { mobile: 1, desktop: 1 });
  assert.deepStrictEqual(d1.countries, { US: 2 });
  assert.deepStrictEqual(d1.shares, { copy: 1 });
  assert.strictEqual(d1.guesses.hit, 1);
  assert.strictEqual(d1.guesses.miss, 1);
  assert.strictEqual((await analytics.read("2026-12-02")).returning, 1);
  const [ret] = await analytics.retention(["2026-12-01"], "2026-12-03");
  assert.deepStrictEqual(ret, { cohort: "2026-12-01", size: 2, d1: 1, d3: null, d7: null, d30: null });
  // bad input
  assert.strictEqual((await call(hit, "POST", "/api/stats", { e: "visit", date: "2026-12-01", pid: "BAD!" })).statusCode, 400);
  assert.strictEqual((await call(hit, "POST", "/api/stats", { e: "nope", date: "2026-12-01", pid: "aaaaaaaaaaaa01" })).statusCode, 400);
  assert.strictEqual((await call(hit, "POST", "/api/stats", { e: "visit", date: "2099-01-01", pid: "aaaaaaaaaaaa01" })).statusCode, 400);
  assert.strictEqual((await call(hit, "PUT", "/api/stats")).statusCode, 405);
  stats.useStore(null);
});

test("the report endpoint returns days, today and retention", async () => {
  const report = require("../api/cron/daily-stats");
  stats.useStore(null);
  assert.strictEqual((await call(report, "GET", "/api/cron/daily-stats", undefined, { "x-real-ip": "10.0.0.9" })).statusCode, 503);
  stats.useStore(fakeStore());
  const r = await call(report, "GET", "/api/cron/daily-stats?days=3", undefined, { "x-real-ip": "10.0.0.9" });
  assert.strictEqual(r.statusCode, 200);
  const body = JSON.parse(r.body);
  assert.strictEqual(body.days.length, 3);
  assert.ok(body.today && typeof body.today.visitors === "number");
  assert.ok(Array.isArray(body.retention));
  stats.useStore(null);
});

test("TikTok and YouTube counts are read from their public pages", () => {
  assert.deepStrictEqual(socials.parseTikTok('..."followerCount":120,"followingCount":3,"heartCount":4500,"videoCount":9,...'), { ok: true, followers: 120, likes: 4500, videos: 9 });
  assert.strictEqual(socials.parseTikTok("<html></html>").ok, false);
  const yt = socials.parseYouTube('{"content":"1.2K subscribers"},{"content":"34 videos"} "5,678 views"');
  assert.deepStrictEqual(yt, { ok: true, subscribers: 1200, videos: 34, views: 5678 });
  assert.strictEqual(socials.count("3,456"), 3456);
});

test("the site stays within the Hobby plan's 12 functions per deployment", () => {
  const fs = require("fs"), path = require("path");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name.startsWith("_") ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [e.name] : []));
  const n = walk(path.join(__dirname, "..", "api")).length;
  assert.ok(n <= 12, `api/ has ${n} functions; Vercel Hobby refuses more than 12, so fold new endpoints into existing files`);
});

test("Instagram gains are counted post by post, so a post leaving the queue is not a loss", () => {
  const { instagramChange } = require("../api/_lib/report");
  const prev = { followers: 30, likes: 90, comments: 9, views: 6827, perPost: [{ id: "old", likes: 60, comments: 5, views: 5000 }, { id: "a", likes: 30, comments: 4, views: 1827 }] };
  const cur = { followers: 32, likes: 41, comments: 5, views: 2100, perPost: [{ id: "a", likes: 33, comments: 4, views: 1900 }, { id: "new", likes: 8, comments: 1, views: 200 }] };
  assert.deepStrictEqual(instagramChange(cur, prev), { followers: 2, likes: 11, comments: 1, views: 273 });
});
