// Shared server logic: which puzzle is live, answer matching, and safe request handling.
// Nothing in api/_lib is exposed as an endpoint (Vercel skips files that start with "_").
// puzzles.json is a list of {date, prompts}. Each prompt is {q, src, people?, a}, and each
// answer is [tier, "Display name", ...other accepted spellings]. Tiers run from 0 (Paperback,
// the answer most people give) to 4 (First Edition, the rarest). people: true lets a unique
// first or last name count. See README.md for how new days are added.
const DAYS = require("./puzzles.json");
// Bonus prompts that only appear in unlimited mode, never as a daily puzzle.
const UNLIMITED = require("./unlimited.json");
const PUZZLES = DAYS.map((d) => d.prompts);
const BY_DATE = new Map(DAYS.map((d) => [d.date, d.prompts]));

const START = Date.UTC(2026, 11, 1); // puzzle No. 1 is December 1, 2026
const DAY = 86400000;
const TIERS = [
  { name: "Paperback", pts: 10 },
  { name: "Library Copy", pts: 25 },
  { name: "Hardcover", pts: 50 },
  { name: "Signed Copy", pts: 75 },
  { name: "First Edition", pts: 100 },
];
const MAX_GUESS = 80;

// ---------- dates ----------
// Players send their own local date. We accept any day from launch up to one day past
// the server's UTC date (the earliest time zones are about 14 hours ahead), so nobody can
// fetch tomorrow's prompts early.
function dayIndex(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null;
  const idx = Math.round((t - START) / DAY);
  if (idx < 0 || idx > utcDay() + 1) return null;
  return idx;
}
// The server's own day number, by UTC date.
function utcDay() {
  const now = new Date();
  return Math.round((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - START) / DAY);
}
const isoDay = (idx) => new Date(START + idx * DAY).toISOString().slice(0, 10);
// The puzzle written for that date. If the supply ever runs dry, an older day is
// reused so the game never goes dark.
const puzzleFor = (idx) => BY_DATE.get(isoDay(idx)) || PUZZLES[idx % PUZZLES.length];

// ---------- unlimited mode ----------
// The pool is the bonus prompts plus every daily puzzle that has ended in all time
// zones (two UTC days back), so unlimited mode never shows today's or a future prompt.
// Ids are "u<n>" for bonus prompts and "<date>.<i>" for past days.
const lastPastDay = () => utcDay() - 2;
function unlimitedPool() {
  const out = UNLIMITED.map((p, k) => ({ id: "u" + k, p }));
  for (let d = 0; d <= Math.min(lastPastDay(), DAYS.length - 1); d++) puzzleFor(d).forEach((p, i) => out.push({ id: `${isoDay(d)}.${i}`, p }));
  return out;
}
function promptById(id) {
  if (typeof id !== "string" || id.length > 16) return null;
  let m = /^u(\d{1,4})$/.exec(id);
  if (m) return UNLIMITED[Number(m[1])] || null;
  m = /^(\d{4}-\d{2}-\d{2})\.(\d)$/.exec(id);
  if (!m) return null;
  const idx = dayIndex(m[1]);
  if (idx === null || idx > lastPastDay()) return null;
  return puzzleFor(idx)[Number(m[2])] || null;
}

// ---------- matching ----------
const STOP = new Set(["the","a","an","of","and","in","mr","mrs","miss","ms","dr","sir","de","la","le","von","van","young","old","little","great","lord","lady","king","queen","prince","count","captain","father","aunt","uncle","reverend","professor","governor","colonel","judge","sister","master","mistress","ghost","christmas",
  "madame","monsieur","mademoiselle","duke","duchess","earl","baron","countess","princess","inspector","bishop","abbe","doctor","admiral","nurse"]);
const HON = /^(mr|mrs|miss|ms|dr|sir) /;

function norm(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ").replace(/['’`]/g, "").replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/^(the|a|an) /, "");
}

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}

// Lookup from accepted spellings to answers. A bare surname (or "Cratchit" from
// "Mrs. Cratchit") only counts when exactly one answer in the prompt contains it.
const indexCache = new WeakMap();
function buildIndex(p) {
  if (indexCache.has(p)) return indexCache.get(p);
  const exact = new Map(), ambiguous = new Set();
  p.a.forEach((ent, i) => ent.slice(1).forEach((s) => { const k = norm(s); if (k && !exact.has(k)) exact.set(k, i); }));
  const count = new Map(), owner = new Map();
  p.a.forEach((ent, i) => {
    new Set(norm(ent[1]).split(" ").filter((t) => t.length >= 3 && !STOP.has(t)))
      .forEach((t) => { count.set(t, (count.get(t) || 0) + 1); owner.set(t, i); });
  });
  const weak = new Map();
  p.a.forEach((ent, i) => ent.slice(1).forEach((s) => {
    const k = norm(s), st = k.replace(HON, "");
    if (st !== k && !exact.has(st)) weak.set(st, weak.has(st) && weak.get(st) !== i ? -1 : i);
  }));
  weak.forEach((i, k) => { if (i >= 0 && (count.get(k) || 0) <= 1) exact.set(k, i); else ambiguous.add(k); });
  if (p.people) count.forEach((c, t) => {
    if (exact.has(t)) return;
    if (c === 1) exact.set(t, owner.get(t)); else ambiguous.add(t);
  });
  const idx = { exact, ambiguous };
  indexCache.set(p, idx);
  return idx;
}

// Returns the answer index, -1 for no match, or -2 when the guess fits several answers.
function match(p, guess) {
  const idx = buildIndex(p);
  const g = norm(guess);
  if (!g) return -1;
  if (idx.exact.has(g)) return idx.exact.get(g);
  const gs = g.replace(HON, "");
  if (idx.exact.has(gs)) return idx.exact.get(gs);
  if (idx.ambiguous.has(gs)) return -2;
  if (gs.length >= 5) {
    let best = -1, bestD = 9;
    idx.exact.forEach((i, k) => {
      if (k.length < 5) return;
      const d = lev(gs, k), allow = k.length >= 9 ? 2 : 1;
      if (d <= allow && d < bestD) { best = i; bestD = d; }
    });
    return best;
  }
  return -1;
}

// ---------- http helpers ----------
function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

// Reads a small JSON body. Vercel usually parses it already; the fallback reads the
// stream ourselves with a hard size cap so a huge request can't tie up the function.
async function readJson(req, limit = 2048) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { if (req.body.length > limit) throw new Error("too large"); return JSON.parse(req.body); }
  return await new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

// A light per-instance limit on guesses from one address. It stops simple scripted
// floods; the Vercel firewall is the place for heavier protection.
const hits = new Map();
function rateLimited(req, max = 90, windowMs = 60000) {
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "local").split(",")[0].trim();
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.t > windowMs) { hits.set(ip, { t: now, n: 1 }); }
  else if (++rec.n > max) return true;
  if (hits.size > 5000) hits.clear();
  return false;
}

function cleanGuess(g) {
  if (typeof g !== "string") return null;
  const s = g.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!s || s.length > MAX_GUESS) return null;
  return s;
}

module.exports = { DAYS, PUZZLES, UNLIMITED, START, isoDay, TIERS, MAX_GUESS, dayIndex, utcDay, puzzleFor, unlimitedPool, promptById, norm, match, buildIndex, send, readJson, rateLimited, cleanGuess };
