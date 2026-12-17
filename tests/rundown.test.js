const test = require("node:test");
const assert = require("node:assert");
const rundown = require("../api/_lib/rundown");

const day = (date, visitors, extra = {}) => ({ date, site: { visitors, newVisitors: 1, returning: visitors - 1, started: 4, finished: 3, finishRate: 75, avgShelves: 6, bestShelves: 9, guessTotal: 20, hitRate: 40, referrers: { direct: visitors }, devices: { mobile: 3, desktop: 1 }, countries: { US: visitors } }, ...extra });

test("the rundown email is written from the numbers alone", async () => {
  const days = [day("2026-12-16", 30, { instagram: { followers: 40, change: { followers: 2, likes: 5 }, perPost: [{ format: "chat", posted: "2026-12-16T13:00:00Z", link: "https://www.instagram.com/reel/x/", likes: 9, comments: 2, views: 500 }] } }),
    ...Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(15 - i).padStart(2, "0")}`, 10))];
  const health = await rundown.checkHealth({ now: new Date("2026-12-17T12:40:00Z"), igStatus: { configured: true, posts: [{ id: "a", at: "2026-12-16T13:00:00Z", state: "posted" }] }, puzzlesLast: "2026-12-29", queueLast: "2026-12-26T22:00:00Z", gh: async () => ({ workflow_runs: [] }) });
  assert.ok(health.ok, health.lines.join(" "));
  const m = rundown.compose({ today: { date: "2026-12-17" }, days, retention: [] }, health);
  assert.strictEqual(m.subject, "Deep Shelf rundown – Dec 16");
  assert.match(m.text, /30 visitors/);
  assert.match(m.text, /spiked to 30/);
  assert.match(m.html, /<a href="https:\/\/www.instagram.com\/reel\/x\/">the chat Reel<\/a>/);
  assert.doesNotMatch(m.html, /<script/);
});

test("the health check flags missed posts, short runways and failed jobs", async () => {
  const h = await rundown.checkHealth({
    now: new Date("2026-12-17T12:40:00Z"),
    igStatus: { configured: true, posts: [{ id: "b", at: "2026-12-16T22:00:00Z", state: "missed" }] },
    puzzlesLast: "2026-12-20", queueLast: "2026-12-18T22:00:00Z",
    gh: async () => ({ workflow_runs: [{ name: "Weekly Reels", status: "completed", conclusion: "failure", created_at: "2026-12-13T20:00:00Z", html_url: "https://github.com/x" }] }),
  });
  assert.strictEqual(h.ok, false);
  assert.strictEqual(h.problems.length, 4, h.problems.join(" | "));
});

test("the history CSV keeps the old columns, oldest day first", () => {
  const out = rundown.csv([day("2026-12-16", 3), day("2026-12-15", 2)]).trim().split("\n");
  assert.strictEqual(out[0], rundown.CSV_COLS.join(","));
  assert.ok(out[1].startsWith("2026-12-15,2,"));
});

test("nothing is sent without a key and an address", async () => {
  assert.deepStrictEqual(await rundown.send({ subject: "x", text: "x", html: "x", date: "2026-12-16" }, {}), { sent: false, why: "no RESEND_API_KEY" });
});
