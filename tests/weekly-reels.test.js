const test = require("node:test");
const assert = require("node:assert");
const w = require("../scripts/weekly-reels");

test("the weekly job starts the day after the last queued Reel, and skips when 8+ days are queued", () => {
  assert.deepStrictEqual(w.plan([{ id: "2026-12-20-1-chat" }], "2026-12-17"), { start: "2026-12-21" });
  assert.ok(w.plan([{ id: "2026-12-26-3-boss" }], "2026-12-17").skip);
  assert.deepStrictEqual(w.plan([], "2026-12-17"), { start: "2026-12-18" });
});

test("formats are reweighted only on clear, repeated differences", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  const p = (format, views, d) => ({ format, views, posted: `2026-12-${d}T13:00:00Z`, likes: 1, comments: 0, shares: 0, saved: 0 });
  const posts = [p("chat", 3000, 10), p("chat", 2500, 11), p("ladder", 50, 10), p("ladder", 60, 11), p("ladder", 40, 12), p("boss", 500, 12), p("boss", 520, 13), p("bold", 480, 14)];
  const r = w.reweight({ chat: 1.7, ladder: 0.5, boss: 1.2, bold: 1 }, posts, now);
  assert.strictEqual(r.weights.chat, 2.2);
  assert.strictEqual(r.weights.ladder, 0.3);
  assert.strictEqual(r.weights.boss, 1.2);
  assert.strictEqual(w.reweight({ chat: 1 }, posts.slice(0, 3), now).line, null, "too few posts");
});

test("trending songs need a not-explicit flag or an artist already checked by hand", () => {
  const music = { tracks: [{ id: "1", artist: "Outkast", moods: ["trending"] }], deny: {}, used: {} };
  const seen = [
    { id: "9", title: "Hey Ya (live)", artist: "Outkast", runs: 9, last: new Date().toISOString().slice(0, 10), seconds: 200 },
    { id: "8", title: "Unknown Rap", artist: "Some Rapper", runs: 30, last: new Date().toISOString().slice(0, 10), seconds: 200 },
    { id: "7", title: "Jingle Bell Rock", artist: "Outkast", runs: 30, last: new Date().toISOString().slice(0, 10), seconds: 200 },
  ];
  assert.deepStrictEqual(w.pickTrending(seen, music, "2026-12-27").map((t) => t.id), ["9"]);
});

test("queued Reels that haven't posted get a free trending track, never a used one", () => {
  const music = { tracks: [{ id: "t1", title: "A", artist: "x", moods: ["trending"] }, { id: "old", title: "B", artist: "y", moods: ["pop"] }], used: { old: "2026-12-30-1-chat" }, deny: {} };
  const queue = [{ id: "2026-12-30-1-chat", video: "ig/a.mp4", at: "2026-12-30T13:00:00Z", music: { id: "old" } }];
  const r = w.swapTracks(queue, music, Date.parse("2026-12-20T00:00:00Z"));
  assert.strictEqual(r.swapped, 1);
  assert.strictEqual(queue[0].music.id, "t1");
  assert.deepStrictEqual(music.used, { t1: "2026-12-30-1-chat" });
});
