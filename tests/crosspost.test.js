const test = require("node:test");
const assert = require("node:assert");
const store = require("../api/_lib/stats");
const xp = require("../api/_lib/crosspost");
const rundown = require("../api/_lib/rundown");
const { QUEUE } = require("../api/_lib/instagram");

const reel = (o = {}) => ({ id: "r1", video: "ig/r1.mp4", cover: "ig/r1-cover.jpg", caption: "name a fictional giant. go 👇\n\nthe game's in bio\n\n#deepshelf #booktok #bookstagram", at: "2026-12-24T22:00:00Z", until: "2026-12-25T12:00:00Z", ...o });
const CHANNELS = [
  { id: "ct", name: "playdeepshelf", service: "tiktok" }, { id: "cy", name: "Deep Shelf", service: "youtube" }, { id: "ci", name: "x", service: "instagram" },
];

// Runs crosspost against an in-memory Redis and a fake Buffer. `reply` may override any answer.
async function withBuffer(reply, fn) {
  const kv = new Map(), calls = [];
  const saved = { fetch: global.fetch, key: process.env.BUFFER_API_KEY };
  store.useStore(async (cmds) => cmds.map(([op, ...a]) => {
    if (op === "GET") return kv.get(a[0]) ?? null;
    if (op === "MGET") return a.map((k) => kv.get(k) ?? null);
    if (op === "SET") { if (a.includes("NX") && kv.has(a[0])) return null; kv.set(a[0], a[1]); return "OK"; }
    if (op === "DEL") return kv.delete(a[0]) ? 1 : 0;
    throw new Error("unexpected " + op);
  }));
  process.env.BUFFER_API_KEY = "k";
  global.fetch = async (url, opt) => {
    const body = JSON.parse(opt.body), q = body.query || "";
    const kind = url.includes("uploads.") ? "upload" : (q.match(/createPost|assets\(|post\(|channels\(|organizations/) || ["?"])[0];
    calls.push({ kind, body, input: body.variables && body.variables.input });
    const own = reply && (await reply(kind, body, calls));
    if (own) return { ok: (own.http || 200) < 400, status: own.http || 200, json: async () => own.json };
    const json = {
      upload: { id: "a1", status: "ready" },
      organizations: { data: { account: { organizations: [{ id: "o1" }] } } },
      "channels(": { data: { channels: CHANNELS } },
      createPost: { data: { createPost: { __typename: "PostActionSuccess", post: { id: "b" + calls.length } } } },
      "post(": { data: { post: { status: "sent", externalLink: "https://x/1", error: null } } },
    }[kind];
    return { ok: true, status: 200, json: async () => json };
  };
  try { return await fn({ kv, calls, get: (k) => JSON.parse(kv.get(k) || "null"), of: (k) => calls.filter((c) => c.kind === k) }); }
  finally {
    global.fetch = saved.fetch; store.useStore(null);
    if (saved.key === undefined) delete process.env.BUFFER_API_KEY; else process.env.BUFFER_API_KEY = saved.key;
  }
}

test("a Reel is uploaded once, scheduled on both platforms at its Instagram time, and never again", () => withBuffer(null, async (b) => {
  const now = new Date("2026-12-24T17:10:00Z");
  const r = await xp.run(now, [reel()], 0);
  assert.deepStrictEqual(r.problems, []);
  assert.deepStrictEqual(r.scheduled, ["tiktok:r1", "youtube:r1"]);
  assert.strictEqual(b.of("upload").length, 1);
  assert.strictEqual(b.of("upload")[0].body.url, "https://deepshelf-game.vercel.app/ig/r1.mp4");
  const [t, y] = b.of("createPost").map((c) => c.input);
  assert.deepStrictEqual([t.channelId, t.mode, t.dueAt, t.schedulingType], ["ct", "customScheduled", "2026-12-24T22:00:00.000Z", "automatic"]);
  assert.deepStrictEqual(t.assets, [{ video: { id: "a1" } }]);
  assert.strictEqual(y.channelId, "cy");
  assert.strictEqual(y.metadata.youtube.title, "Name a fictional giant.");
  await xp.run(now, [reel()], 0);
  assert.strictEqual(b.of("createPost").length, 2);
  // the run after its time confirms it went up
  const later = await xp.run(new Date("2026-12-25T13:05:00Z"), [reel()], 0);
  assert.deepStrictEqual(later.sent, ["tiktok:r1", "youtube:r1"]);
  assert.strictEqual(b.get("xp:tiktok:r1").link, "https://x/1");
}));

test("a Reel past its time goes up at once, and one past its window is skipped", () => withBuffer(null, async (b) => {
  const r = await xp.run(new Date("2026-12-24T22:30:00Z"), [reel(), reel({ id: "old", at: "2026-12-23T13:00:00Z", until: "2026-12-23T23:00:00Z" }), reel({ id: "far", at: "2026-12-27T13:00:00Z", until: null })], 0);
  assert.deepStrictEqual(b.of("createPost").map((c) => [c.input.mode, c.input.dueAt]), [["shareNow", undefined], ["shareNow", undefined]]);
  assert.deepStrictEqual(r.missed, []); // over before the first run ever, so nothing went wrong
  assert.strictEqual(b.get("xp:tiktok:old").state, "skipped");
  const next = await xp.run(new Date("2026-12-26T13:00:00Z"), [reel({ id: "gone" })], 0);
  assert.deepStrictEqual(next.missed, ["tiktok:gone", "youtube:gone"]);
  assert.ok(!b.kv.has("xp:tiktok:far"));
}));

test("a refusal is retried next run; the other platform still posts", () => {
  let full = true;
  return withBuffer((k, body) => (k === "createPost" && full && body.variables.input.channelId === "cy"
    ? { json: { data: { createPost: { __typename: "LimitReachedError", message: "daily limit" } } } } : null), async (b) => {
    const now = new Date("2026-12-24T17:10:00Z");
    const r = await xp.run(now, [reel()], 0);
    assert.deepStrictEqual(r.scheduled, ["tiktok:r1"]);
    assert.match(r.problems[0], /YouTube r1: .*daily limit/);
    full = false;
    assert.deepStrictEqual((await xp.run(now, [reel()], 0)).scheduled, ["youtube:r1"]);
    assert.strictEqual(b.of("upload").length, 1);
  });
});

test("when Buffer never answers, the Reel is reported and not sent twice", () => withBuffer((k) => { if (k === "createPost") throw new Error("timeout"); }, async (b) => {
  const now = new Date("2026-12-24T17:10:00Z");
  const r = await xp.run(now, [reel()], 0);
  assert.strictEqual(r.problems.length, 2);
  await xp.run(now, [reel()], 0);
  assert.strictEqual(b.of("createPost").length, 2);
  assert.strictEqual(b.get("xp:tiktok:r1").state, "sending");
}));

test("a video Buffer is still processing waits for the next run", () => {
  let ready = false;
  return withBuffer((k) => (k === "upload" ? { http: 202, json: { id: "a9", status: "processing" } }
    : k === "assets(" ? { json: { data: { assets: { edges: [{ node: { id: "a9", status: ready ? "ready" : "processing" } }] } } } } : null), async (b) => {
    const now = new Date("2026-12-24T17:10:00Z");
    assert.strictEqual((await xp.run(now, [reel()], 0)).scheduled.length, 0);
    ready = true;
    assert.strictEqual((await xp.run(now, [reel()], 0)).scheduled.length, 2);
    assert.strictEqual(b.of("upload").length, 1);
  });
});

test("a disconnected or missing channel, a bad key and no key are all reported, never thrown", async () => {
  const now = new Date("2026-12-24T17:10:00Z");
  await withBuffer((k) => (k === "channels(" ? { json: { data: { channels: [{ ...CHANNELS[0], isDisconnected: true }] } } } : null), async () => {
    const r = await xp.run(now, [reel()], 0);
    assert.deepStrictEqual(r.problems, ["TikTok needs reconnecting in Buffer.", "YouTube is not connected in Buffer."]);
  });
  await withBuffer(() => ({ http: 401, json: { message: "nope" } }), async (b) => {
    assert.match((await xp.run(now, [reel()], 0)).problems[0], /key is wrong or has expired/);
    assert.ok(!b.kv.has("xp:lock"));
  });
  await withBuffer(null, async (b) => {
    delete process.env.BUFFER_API_KEY;
    assert.strictEqual((await xp.run(now, [reel()], 0)).why, "no BUFFER_API_KEY");
    assert.strictEqual(b.calls.length, 0);
  });
});

test("YouTube gets one Reel a day, the skit when there is one; TikTok gets them all", () => {
  const q = [["a", "2026-12-26T13:00:00Z", "shift"], ["b", "2026-12-26T22:00:00Z", "skit"], ["c", "2026-12-27T13:00:00Z", "chat"], ["d", "2026-12-27T22:00:00Z", "loot"]]
    .map(([id, at, format]) => reel({ id, at, format, until: null }));
  assert.deepStrictEqual(xp.platformsOf(q), { a: ["tiktok"], b: ["tiktok", "youtube"], c: ["tiktok", "youtube"], d: ["tiktok"] });
  const { due } = xp.plan(q, new Date("2026-12-26T13:05:00Z"), new Set());
  assert.deepStrictEqual(due.map((x) => [x.p.id, x.platforms.length]), [["a", 1], ["b", 2]]);
});

test("YouTube posts are always 24 hours apart, even when an evening skit is followed by a morning one", () => {
  const q = [["a", "2026-12-28T13:00:00Z", "countdown"], ["b", "2026-12-28T22:00:00Z", "skit"], ["c", "2026-12-29T13:00:00Z", "skit-today"], ["d", "2026-12-29T22:00:00Z", "tierlist"]]
    .map(([id, at, format]) => reel({ id, at, format, until: null }));
  const now = new Date("2026-12-27T22:55:00Z"); // the evening run hands over the next morning's copies
  const { due } = xp.plan(q, now, new Set());
  assert.deepStrictEqual(due.map((x) => [x.p.id, x.platforms]), [["a", ["tiktok"]], ["b", ["youtube"]]]);
  assert.strictEqual(xp.postInput(q[1], "youtube", "cy", "a1", now).dueAt, "2026-12-28T13:00:00.000Z");
  assert.strictEqual(xp.postInput(q[2], "youtube", "cy", "a1", now).dueAt, "2026-12-29T13:00:00.000Z");
  assert.strictEqual(xp.postInput(q[1], "tiktok", "ct", "a1", now).dueAt, "2026-12-28T22:00:00.000Z");
});

test("every queued Reel's wording fits TikTok and YouTube", () => {
  for (const p of QUEUE.filter((x) => x.video)) {
    const y = xp.youtube(p.caption), t = xp.caption(p.caption);
    assert.ok(y.title.length >= 10 && y.title.length <= 100 && !/[<>#]/.test(y.title), p.id + " title: " + y.title);
    assert.ok(!/\bbio\b|bookstagram/i.test(t + y.description), p.id + ": " + t);
    assert.ok(t.length <= 2200 && y.description.length <= 5000, p.id + " length");
  }
});

test("the rundown flags cross-posts that failed, and only those", async () => {
  const now = new Date("2026-12-25T12:30:00Z"), base = { now, igStatus: { configured: true, posts: [] }, gh: async () => ({ workflow_runs: [] }) };
  const post = (platform, state, o) => ({ platform, id: "r1", at: "2026-12-24T22:00:00Z", state, ...o });
  const good = await rundown.checkHealth({ ...base, xpStatus: { configured: true, lastRun: { problems: [] }, posts: [post("tiktok", "sent"), post("youtube", "scheduled")] } });
  assert.ok(good.ok, good.problems.join());
  const bad = await rundown.checkHealth({ ...base, xpStatus: { configured: true, lastRun: { problems: ["TikTok needs reconnecting in Buffer."] }, posts: [post("tiktok", "waiting"), post("youtube", "error", { error: "too long" })] } });
  assert.match(bad.problems.join(" "), /TikTok posts.*YouTube posts.*too long.*reconnecting/);
  // a plan-wide refusal shows even when no copy was due in the last day, and only once when one was
  const refusal = "buffer refused the post: Automatic publishing to YouTube is not available on the Free plan right now.", lastRun = { problems: ["YouTube r2: " + refusal] };
  for (const posts of [[post("tiktok", "sent")], [post("youtube", "waiting", { error: refusal })]]) {
    const h = await rundown.checkHealth({ ...base, xpStatus: { configured: true, lastRun, posts } });
    assert.strictEqual(h.problems.join(" ").split("Free plan").length, 2, h.problems.join(" "));
  }
  assert.ok((await rundown.checkHealth({ ...base, xpStatus: { configured: false, posts: [] } })).ok);
});
