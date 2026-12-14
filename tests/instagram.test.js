const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { plan, QUEUE, MAX_PER_RUN } = require("../api/_lib/instagram");

// JPEG width/height from its first SOF marker.
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

// Top-level MP4 boxes, in order (Instagram wants the moov box before the media data).
function mp4Boxes(buf) {
  const out = [];
  for (let i = 0; i + 8 <= buf.length;) {
    let size = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    if (size === 1) size = Number(buf.readBigUInt64BE(i + 8));
    if (size < 8) break;
    out.push(type);
    i += size;
  }
  return out;
}

const media = (rel) => path.join(__dirname, "..", "public", rel);

test("every queued Instagram post is valid", () => {
  const ids = new Set();
  for (const p of QUEUE) {
    assert.ok(/^[a-z0-9-]+$/.test(p.id), "id " + p.id);
    assert.ok(!ids.has(p.id), "duplicate id " + p.id);
    ids.add(p.id);
    assert.ok(!Number.isNaN(Date.parse(p.at)), p.id + " at");
    if (p.until !== null) assert.ok(Date.parse(p.until) > Date.parse(p.at), p.id + " until must be after at");
    assert.ok(typeof p.caption === "string" && p.caption.length > 0 && p.caption.length <= 2200, p.id + " caption length");
    assert.ok((p.caption.match(/#\w+/g) || []).length <= 30, p.id + " too many hashtags");
    assert.ok(!!p.image !== !!p.video, p.id + " needs an image or a video, not both");
    if (p.image) {
      assert.ok(/^ig\/[a-z0-9-]+\.jpg$/.test(p.image), p.id + " image path");
      assert.ok(fs.existsSync(media(p.image)), p.id + " image is missing");
      const buf = fs.readFileSync(media(p.image));
      assert.ok(buf.length < 8 * 1024 * 1024, p.id + " image over 8 MB");
      const size = jpegSize(buf);
      assert.ok(size, p.id + " image is not a JPEG");
      const ratio = size.w / size.h;
      assert.ok(ratio >= 0.8 - 1e-9 && ratio <= 1.91, p.id + " aspect ratio outside 4:5 to 1.91:1");
      assert.ok(size.w >= 320 && size.w <= 1440, p.id + " width");
    } else {
      assert.ok(/^ig\/[a-z0-9-]+\.mp4$/.test(p.video), p.id + " video path");
      assert.ok(fs.existsSync(media(p.video)), p.id + " video is missing");
      const buf = fs.readFileSync(media(p.video));
      assert.ok(buf.length < 50 * 1024 * 1024, p.id + " video over 50 MB");
      const boxes = mp4Boxes(buf);
      assert.strictEqual(boxes[0], "ftyp", p.id + " is not an MP4");
      assert.ok(boxes.indexOf("moov") > 0 && boxes.indexOf("moov") < boxes.indexOf("mdat"), p.id + " moov must come before mdat");
      assert.ok(/^ig\/[a-z0-9-]+-cover\.jpg$/.test(p.cover), p.id + " cover path");
      assert.ok(fs.existsSync(media(p.cover)), p.id + " cover is missing");
      const cbuf = fs.readFileSync(media(p.cover)), size = jpegSize(cbuf);
      assert.ok(size && cbuf.length < 8 * 1024 * 1024, p.id + " cover must be a JPEG under 8 MB");
      assert.ok(Math.abs(size.w / size.h - 9 / 16) < 0.01 && size.w <= 1920, p.id + " cover should be 9:16");
      if (p.music !== null && p.music !== undefined) {
        assert.ok(/^\d+$/.test(p.music.id) && p.music.title && p.music.artist, p.id + " music needs id, title, artist");
      }
    }
  }
});

test("queued Reel captions keep to 5 hashtags and stay off depth wording", () => {
  for (const p of QUEUE.filter((p) => p.video)) { // the picture posts from Dec 3 are already up
    assert.ok((p.caption.match(/#\w+/g) || []).length <= 5, p.id + " has more than 5 hashtags (Instagram shows 5)");
    // "how deep", diving and the like read like Krillion, another rare-answer game
    assert.ok(!/\b(deep|deeper|deepest|depths?|dive|diving)\b/i.test(p.caption.replace(/deep ?shelf/gi, "")), p.id + " caption uses depth wording");
  }
});

test("no two queued Reels look alike", () => {
  // Pranav (Dec 3): no two Reels the same. Every Reel of a format has its own look, and a format
  // never runs twice in a day.
  const reels = QUEUE.filter((p) => p.video && p.format && p.format !== "passage");
  const seen = new Set(), days = new Set();
  for (const p of reels) {
    if (Number.isInteger(p.look)) {
      assert.ok(!seen.has(p.format + "/" + p.look), p.id + " repeats the look of an earlier " + p.format);
      seen.add(p.format + "/" + p.look);
    }
    const day = p.id.slice(0, 10) + "/" + p.format;
    assert.ok(!days.has(day), p.id + ": " + p.format + " twice in one day");
    days.add(day);
  }
});

test("every Reel from Dec 6 on has its own library track, never reused", () => {
  // Pranav (Dec 5): don't reuse audio between Reels, and make it catchy. music.json's `used`
  // records which post took each track; a track goes on one Reel only, ever.
  const MUSIC = require("../social/music.json");
  const known = new Set(MUSIC.tracks.map((t) => t.id));
  const seen = new Map();
  for (const p of QUEUE.filter((p) => p.video)) {
    if (p.at >= "2026-12-06") assert.ok(p.music && p.music.id, p.id + " has no track");
    if (!p.music) continue;
    assert.ok(!seen.has(p.music.id), p.id + " reuses the track of " + seen.get(p.music.id));
    seen.set(p.music.id, p.id);
    if (p.at >= "2026-12-06") {
      assert.ok(known.has(p.music.id), p.id + " track is not in music.json");
      assert.strictEqual(MUSIC.used[p.music.id], p.id, p.id + " track is not recorded as used by it in music.json");
    }
  }
  for (const t of MUSIC.tracks) {
    assert.ok(/^\d+$/.test(t.id) && t.title && t.artist, "music.json track " + t.id + " needs id, title, artist");
    assert.ok(Array.isArray(t.moods) && t.moods.length && t.moods.every((m) => m in MUSIC.moods), "music.json track " + t.id + " moods");
  }
  assert.strictEqual(new Set(MUSIC.tracks.map((t) => t.id)).size, MUSIC.tracks.length, "music.json lists a track twice");
  // Dec 7: popular tracks that must never go on a Reel (explicit, sad), with the reason
  for (const [id, why] of Object.entries(MUSIC.deny || {})) {
    assert.ok(/^\d+$/.test(id) && typeof why === "string" && why, "music.json deny entry " + id + " needs a reason");
    const p = QUEUE.find((e) => e.music && e.music.id === id);
    assert.ok(!p, p && p.id + " has a denied track: " + why);
  }
});

test("every file in public/ig is used by the queue", () => {
  const used = new Set(QUEUE.flatMap((p) => [p.image, p.video, p.cover].filter(Boolean).map((f) => path.basename(f))));
  for (const f of fs.readdirSync(path.join(__dirname, "..", "public", "ig"))) assert.ok(used.has(f), "unused media file " + f);
});

test("publish plan: due posts in time order, late ones skipped, posted ones left alone", () => {
  const q = [
    { id: "b", at: "2026-12-04T13:00:00Z", until: "2026-12-04T23:00:00Z" },
    { id: "a", at: "2026-12-03T22:00:00Z", until: "2026-12-04T12:00:00Z" },
    { id: "c", at: "2026-12-04T22:00:00Z", until: null },
    { id: "s", at: "2026-12-01T00:00:00Z", until: null },
    { id: "done", at: "2026-12-04T13:00:00Z", until: null },
  ];
  const r = plan(q, new Date("2026-12-04T13:20:00Z"), new Set(["done"]));
  assert.deepStrictEqual(r.due.map((p) => p.id), ["s", "b"]);
  assert.deepStrictEqual(r.missed.map((p) => p.id), ["a"]);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: "x" + i, at: "2026-12-01T00:00:00Z", until: null }));
  assert.strictEqual(plan(many, new Date("2026-12-02T00:00:00Z"), new Set()).due.length, MAX_PER_RUN);
});

// ---------- the publish run, against a fake Redis and a fake Instagram ----------
function harness(script) {
  const kv = new Map();
  const statsPath = require.resolve("../api/_lib/stats");
  const igPath = require.resolve("../api/_lib/instagram");
  const saved = { stats: require.cache[statsPath], ig: require.cache[igPath], fetch: global.fetch, tok: process.env.IG_ACCESS_TOKEN };
  require.cache[statsPath] = { id: statsPath, filename: statsPath, loaded: true, exports: {
    enabled: () => true,
    run: async (cmds) => cmds.map(([op, ...a]) => {
      if (op === "GET") return kv.has(a[0]) ? kv.get(a[0]) : null;
      if (op === "MGET") return a.map((k) => (kv.has(k) ? kv.get(k) : null));
      if (op === "SET") { if (a.includes("NX") && kv.has(a[0])) return null; kv.set(a[0], a[1]); return "OK"; }
      if (op === "DEL") { kv.delete(a[0]); return 1; }
      const h = () => { if (!kv.has(a[0])) kv.set(a[0], new Map()); return kv.get(a[0]); };
      if (op === "HSET") { h().set(a[1], a[2]); return 1; }
      if (op === "HMGET") return a.slice(1).map((f) => (kv.has(a[0]) ? kv.get(a[0]).get(f) ?? null : null));
      if (op === "HGETALL") return kv.has(a[0]) ? [...kv.get(a[0])].flat() : [];
      if (op === "EXPIRE") return 1;
      return null;
    }),
  } };
  delete require.cache[igPath];
  const calls = [];
  global.fetch = async (url, opt = {}) => {
    const u = new URL(url), body = opt.body ? Object.fromEntries(new URLSearchParams(opt.body)) : Object.fromEntries(u.searchParams);
    const call = { method: opt.method || "GET", path: u.pathname.replace(/^\/v[\d.]+/, ""), body };
    calls.push(call);
    const json = script(call, calls);
    return { ok: !json.error, status: json.error ? 400 : 200, json: async () => json };
  };
  process.env.IG_ACCESS_TOKEN = "test-token";
  const ig = require("../api/_lib/instagram");
  const restore = () => {
    if (saved.stats) require.cache[statsPath] = saved.stats; else delete require.cache[statsPath];
    if (saved.ig) require.cache[igPath] = saved.ig; else delete require.cache[igPath];
    global.fetch = saved.fetch;
    if (saved.tok === undefined) delete process.env.IG_ACCESS_TOKEN; else process.env.IG_ACCESS_TOKEN = saved.tok;
  };
  return { ig, kv, calls, restore };
}

const reel = { id: "r1", video: "ig/r1.mp4", cover: "ig/r1-cover.jpg", music: { id: "123", title: "Song", artist: "Band" }, caption: "c", at: "2026-12-04T13:00:00Z", until: "2026-12-04T23:00:00Z" };
const NOW = new Date("2026-12-04T13:05:00Z");

test("a reel goes up with its library track", async () => {
  let polls = 0;
  const h = harness((c) => {
    if (c.path === "/me/assigned_instagram_accounts") return { data: [{ id: "17", username: "playdeepshelf" }] };
    if (c.path === "/17/media") return { id: "c1" };
    if (c.path === "/c1") return { status_code: ++polls < 2 ? "IN_PROGRESS" : "FINISHED" };
    if (c.path === "/17/media_publish") return { id: "m1" };
    return { error: { message: "unexpected " + c.path } };
  });
  try {
    const r = await h.ig.run(NOW, [reel], 0);
    assert.deepStrictEqual(r.posted, ["r1"]);
    const create = h.calls.find((c) => c.path === "/17/media").body;
    assert.strictEqual(create.media_type, "REELS");
    assert.strictEqual(create.video_url, "https://deepshelf-game.vercel.app/ig/r1.mp4");
    assert.strictEqual(create.cover_url, "https://deepshelf-game.vercel.app/ig/r1-cover.jpg");
    assert.strictEqual(JSON.parse(create.audio_configuration).audio_id, "123");
    assert.strictEqual(JSON.parse(h.kv.get("ig:done:r1")).state, "posted");
    assert.ok(!h.kv.has("ig:c:r1"));
  } finally { h.restore(); }
});

test("a reel whose track fails is posted again without it", async () => {
  const h = harness((c) => {
    if (c.path === "/me/assigned_instagram_accounts") return { data: [{ id: "17", username: "playdeepshelf" }] };
    if (c.path === "/17/media") return { id: c.body.audio_configuration ? "withMusic" : "plain" };
    if (c.path === "/withMusic") return { status_code: "ERROR", status: "Error: audio" };
    if (c.path === "/plain") return { status_code: "FINISHED" };
    if (c.path === "/17/media_publish") return { id: "m2" };
    return { error: { message: "unexpected " + c.path } };
  });
  try {
    const r = await h.ig.run(NOW, [reel], 0);
    assert.deepStrictEqual(r.posted, ["r1"]);
    assert.strictEqual(h.calls.filter((c) => c.path === "/17/media").length, 2);
    assert.strictEqual(JSON.parse(h.kv.get("ig:done:r1")).music, false);
  } finally { h.restore(); }
});

test("a reel still processing is left for the next run, which publishes it without re-creating it", async () => {
  let ready = false;
  const h = harness((c) => {
    if (c.path === "/me/assigned_instagram_accounts") return { data: [{ id: "17", username: "playdeepshelf" }] };
    if (c.path === "/17/media") return { id: "c9" };
    if (c.path === "/c9") return { status_code: ready ? "FINISHED" : "IN_PROGRESS" };
    if (c.path === "/17/media_publish") return { id: "m9" };
    return { error: { message: "unexpected " + c.path } };
  });
  try {
    const realNow = Date.now;
    let fake = realNow(); Date.now = () => (fake += 60000); // every check costs a minute, so the run's budget runs out
    let r;
    try { r = await h.ig.run(NOW, [reel], 0); } finally { Date.now = realNow; }
    assert.deepStrictEqual(r.waiting, ["r1"]);
    assert.ok(!h.kv.has("ig:lock:r1"));
    ready = true;
    const r2 = await h.ig.run(NOW, [reel], 0);
    assert.deepStrictEqual(r2.posted, ["r1"]);
    assert.strictEqual(h.calls.filter((c) => c.path === "/17/media").length, 1);
  } finally { h.restore(); }
});

test("each run notes Instagram's popular list, so Reels can stick to trending tracks", async () => {
  const h = harness((c) => {
    if (c.path === "/me/assigned_instagram_accounts") return { data: [{ id: "17", username: "playdeepshelf" }] };
    if (c.path === "/ig_audio" && !c.body.after) return { audio: [{ audio_id: 11, title: "Hit", display_artist: "A", duration_in_ms: 150000 }], paging: { cursors: { after: "p2" } } };
    if (c.path === "/ig_audio") return { audio: [{ audio_id: 12, title: "Other Hit", display_artist: "B", duration_in_ms: 90000, is_explicit: true }] };
    return { error: { message: "unexpected " + c.path } };
  });
  try {
    assert.strictEqual(await h.ig.notePopular(new Date("2026-12-07T13:00:00Z")), 2);
    assert.strictEqual(await h.ig.notePopular(new Date("2026-12-08T13:00:00Z")), 2);
    const seen = await h.ig.seenPopular();
    assert.deepStrictEqual(seen.map((t) => t.id).sort(), ["11", "12"]);
    const hit = seen.find((t) => t.id === "11");
    assert.deepStrictEqual([hit.title, hit.first, hit.last, hit.runs], ["Hit", "2026-12-07", "2026-12-08", 2]);
    assert.strictEqual(seen.find((t) => t.id === "12").explicit, true);
  } finally { h.restore(); }
  const broken = harness(() => ({ error: { message: "down" } }));
  try { assert.strictEqual(await broken.ig.notePopular(), 0); } finally { broken.restore(); } // never stops a run
});

test("formatOf names each post's video format", () => {
  const { formatOf } = require("../api/_lib/instagram");
  assert.equal(formatOf({ id: "2026-12-05-1-prompt" }), "countdown");
  assert.equal(formatOf({ id: "2026-12-05-2-answers" }), "ladder");
  assert.equal(formatOf({ id: "2026-12-06-3-passage" }), "passage");
  assert.equal(formatOf({ id: "2026-12-04-loot" }), "loot");
  assert.equal(formatOf({ id: "welcome-1-intro" }), "picture");
  assert.equal(formatOf({ id: "2026-12-11-2-tierlist", format: "tierlist" }), "tierlist");
});

test("queued comment replies: each goes up once, a few per run, to the right comment", () => {
  const { pending, findComment, keyOf, MAX_REPLIES } = require("../api/_lib/ig-comments");
  const rs = [1, 2, 3, 4, 5].map((n) => ({ post: "p", to: "u" + n, text: "hi " + n }));
  assert.strictEqual(pending(rs, new Set()).length, MAX_REPLIES);
  assert.deepStrictEqual(pending(rs, new Set([keyOf(rs[0])])).map((r) => r.to), ["u2", "u3", "u4"]);
  const cs = [{ id: "a", username: "x", text: "Frost" }, { id: "b", username: "x", text: "Homer" }];
  assert.strictEqual(findComment(cs, { to: "x" }).id, "a");
  assert.strictEqual(findComment(cs, { to: "x", has: "homer" }).id, "b");
  assert.strictEqual(findComment(cs, { to: "y" }), null);
  for (const r of require("../api/_lib/ig-replies.json")) {
    // the queue drops posts 4 days after their window, so an older post's id only has to look like a queue id
    assert.ok(QUEUE.some((p) => p.id === r.post) || /^20\d\d-\d\d-\d\d-[\w-]+$/.test(r.post), "reply to an unknown post: " + r.post);
    assert.ok(r.to && r.text && r.text.length <= 300, "bad reply: " + JSON.stringify(r));
  }
});
