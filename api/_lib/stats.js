// Player counts, kept in Upstash Redis through its REST API (no extra packages).
// Vercel adds the KV_REST_API_* variables when an Upstash for Redis store is connected
// to the project; until then enabled() is false and the stats endpoints answer 503.
// Keys per day: ds:<date>:n players, ds:<date>:s shelves -> count, ds:<date>:a<i> answer -> count,
// ds:<date>:p:<player id> so one browser is counted once, and ds:<date>:m<i> wrong guess -> count.
const URL_ = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const KEEP = String(400 * 86400); // keep a day's numbers for about a year
const ONCE = String(3 * 86400);
const MAX_SHELVES = 50;

async function upstash(cmds) {
  const res = await fetch(URL_ + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmds),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error("store " + res.status);
  return (await res.json()).map((r) => { if (r.error) throw new Error("store " + r.error); return r.result; });
}
let exec = URL_ && TOKEN ? upstash : null;
const enabled = () => !!exec;
// Practice copy: a preview deployment (only signed-in team members can open one) reads the
// real numbers but never adds to them, so replays don't count as players or wrong guesses.
let practice = process.env.VERCEL_ENV === "preview";
const isPractice = () => practice;
// tests swap in an in-memory store (and test the real, counting behaviour)
const useStore = (fn) => { exec = fn; practice = false; };

const pairs = (arr) => {
  const o = {};
  if (Array.isArray(arr)) for (let j = 0; j + 1 < arr.length; j += 2) o[arr[j]] = Number(arr[j + 1]) || 0;
  return o;
};

async function read(date, n) {
  const k = "ds:" + date, cmds = [["GET", k + ":n"], ["HGETALL", k + ":s"]];
  for (let i = 0; i < n; i++) cmds.push(["HGETALL", `${k}:a${i}`]);
  const out = await exec(cmds);
  const scores = Array(MAX_SHELVES + 1).fill(0);
  Object.entries(pairs(out[1])).forEach(([s, c]) => { const v = Number(s); if (Number.isInteger(v) && v >= 0 && v <= MAX_SHELVES) scores[v] += c; });
  return { players: Number(out[0]) || 0, scores, picks: out.slice(2).map(pairs) };
}

// picks: the display name each prompt was answered with, or null for a miss
async function record(date, pid, shelves, picks) {
  if (practice) return read(date, picks.length);
  const k = "ds:" + date;
  const [fresh] = await exec([["SET", `${k}:p:${pid}`, "1", "NX", "EX", ONCE]]);
  if (fresh === "OK") {
    const cmds = [["INCR", k + ":n"], ["HINCRBY", k + ":s", String(shelves), "1"]];
    picks.forEach((name, i) => { if (name) cmds.push(["HINCRBY", `${k}:a${i}`, name, "1"]); });
    [k + ":n", k + ":s"].concat(picks.map((_, i) => `${k}:a${i}`)).forEach((key) => cmds.push(["EXPIRE", key, KEEP]));
    await exec(cmds);
  }
  return read(date, picks.length);
}

// Wrong guesses, so we can spot correct answers missing from a list. Only the cleaned-up
// guess text is kept (no player id, no address), at most MISS_CAP per prompt, for 120 days.
const MISS_KEEP = String(120 * 86400);
const MISS_CAP = 300;
async function recordMiss(date, i, text) {
  if (practice) return;
  const key = `ds:${date}:m${i}`;
  const cmds = [["ZINCRBY", key, "1", text], ["EXPIRE", key, MISS_KEEP]];
  // now and then, drop all but the most common guesses so one prompt can't grow without limit
  if (Math.random() < 0.1) cmds.push(["ZREMRANGEBYRANK", key, "0", String(-MISS_CAP - 1)]);
  await exec(cmds);
}
// The most common wrong guesses for each prompt, as [text, count], typed by at least `min` players.
async function readMisses(date, n, top = 30, min = 2) {
  const cmds = [];
  for (let i = 0; i < n; i++) cmds.push(["ZREVRANGEBYSCORE", `ds:${date}:m${i}`, "+inf", String(min), "WITHSCORES", "LIMIT", "0", String(top)]);
  return (await exec(cmds)).map((arr) => {
    const list = [];
    if (Array.isArray(arr)) for (let j = 0; j + 1 < arr.length; j += 2) list.push([String(arr[j]), Number(arr[j + 1]) || 0]);
    return list;
  });
}

// raw commands, for other server code that keeps its own keys (the Instagram poster)
const run = (cmds) => exec(cmds);

module.exports = { enabled, isPractice, useStore, run, read, record, recordMiss, readMisses, MAX_SHELVES };
