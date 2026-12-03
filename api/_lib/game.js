// Shared server logic: which puzzle is live, answer matching, and safe request handling.
// Nothing in api/_lib is exposed as an endpoint (Vercel skips files that start with "_").
// puzzles.json is a list of {date, prompts}. Each prompt is {q, src, rule?, people?, a, from?, no?}
// (see PUZZLE_WRITING.md for rule, from and no), and each
// answer is [tier, "Display name", ...other accepted spellings]. Tiers run from 0 (Paperback,
// the answer most people give) to 4 (First Edition, the rarest). people: true lets a unique
// first or last name count. See README.md for how new days are added.
const DAYS = require("./puzzles.json");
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

// ---------- typo distance ----------
// A weighted edit distance. Plain edits cost 1. The slips people make most often cost
// half: two letters swapped ("Hermoine"), a vowel for a vowel ("Hagred"), a key next to
// the right one, letters that sound alike (c/k/s, d/t, i/y), a doubled or missing double
// letter ("Dumbledoore"), a dropped vowel ("Medsa"), or a stray space ("Mc Gonagall").
const VOWELS = new Set("aeiouy");
const KEYROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const NEAR = new Set();
KEYROWS.forEach((row, r) => [...row].forEach((ch, i) => {
  const add = (o) => { if (o) { NEAR.add(ch + o); NEAR.add(o + ch); } };
  add(row[i - 1]); add(row[i + 1]);
  if (KEYROWS[r + 1]) { add(KEYROWS[r + 1][i]); add(KEYROWS[r + 1][i - 1]); }
}));
const SOUND = new Set(["ck", "kc", "cs", "sc", "kq", "qk", "sz", "zs", "iy", "yi", "dt", "td", "bp", "pb", "fv", "vf", "gj", "jg", "mn", "nm", "xz", "zx"]);
// Substitution costs as lookup tables by character code (norm leaves only a-z, 0-9 and
// space). A key next to the right one only counts as a slip in longer words, where it
// can't turn one real name into another, and a different first letter is never a slip
// unless it sounds the same ("Kerberos").
const SUB_FIRST = new Float32Array(128 * 128).fill(1);
for (let x = 0; x < 128; x++) SUB_FIRST[x * 128 + x] = 0;
const SUB_SHORT = SUB_FIRST.slice(), SUB_LONG = SUB_FIRST.slice();
const half = (t, x, y) => { t[x.charCodeAt(0) * 128 + y.charCodeAt(0)] = 0.5; };
SOUND.forEach((pair) => [SUB_FIRST, SUB_SHORT, SUB_LONG].forEach((t) => half(t, pair[0], pair[1])));
VOWELS.forEach((x) => VOWELS.forEach((y) => { if (x !== y) { half(SUB_SHORT, x, y); half(SUB_LONG, x, y); } }));
NEAR.forEach((pair) => half(SUB_LONG, pair[0], pair[1]));
// cost of adding or dropping s[i]
function gapCost(s, i) {
  const ch = s[i];
  if (ch === " " || ch === s[i - 1] || ch === s[i + 1] || VOWELS.has(ch)) return 0.5;
  return 1;
}
// Three reusable rows (the one two back is for swapped letters) and gap costs worked out
// once per word, so a guess checked against hundreds of spellings allocates nothing.
let R0 = new Float32Array(64), R1 = new Float32Array(64), R2 = new Float32Array(64), GA = new Float32Array(64), GB = new Float32Array(64);
function lev(a, b, cap = 9) {
  if (Math.abs(a.length - b.length) * 0.5 > cap) return 9;
  const T = a.length >= 7 && b.length >= 7 ? SUB_LONG : SUB_SHORT;
  const n = Math.max(a.length, b.length) + 1;
  if (n > R0.length) { R0 = new Float32Array(n); R1 = new Float32Array(n); R2 = new Float32Array(n); GA = new Float32Array(n); GB = new Float32Array(n); }
  for (let i = 0; i < a.length; i++) GA[i] = gapCost(a, i);
  for (let j = 0; j < b.length; j++) GB[j] = gapCost(b, j);
  let pp = R0, prev = R1, cur = R2;
  prev[0] = 0;
  for (let j = 1; j <= b.length; j++) prev[j] = prev[j - 1] + GB[j - 1];
  for (let i = 1; i <= a.length; i++) {
    const ac = a.charCodeAt(i - 1), row = ac * 128, ga = GA[i - 1];
    cur[0] = prev[0] + ga;
    let rowMin = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const bc = b.charCodeAt(j - 1);
      let v = prev[j] + ga;
      const ins = cur[j - 1] + GB[j - 1]; if (ins < v) v = ins;
      const sub = prev[j - 1] + (i === 1 && j === 1 ? SUB_FIRST : T)[row + bc]; if (sub < v) v = sub;
      if (i > 1 && j > 1 && ac === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === bc) { const tr = pp[j - 2] + 0.5; if (tr < v) v = tr; }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return 9;
    const t = pp; pp = prev; prev = cur; cur = t;
  }
  return prev[b.length];
}
// "ph" for "f", "ck" for "k", doubled letters and a final "ie"/"ey"/"y" all read the same.
const simpleMemo = new Map();
function simple(s) {
  let v = simpleMemo.get(s);
  if (v === undefined) {
    v = s.replace(/ph/g, "f").replace(/ck/g, "k").replace(/(.)\1+/g, "$1").replace(/(ie|ey|ee)\b/g, "y");
    if (simpleMemo.size > 50000) simpleMemo.clear();
    simpleMemo.set(s, v);
  }
  return v;
}
function dist(a, b, cap, sa = simple(a), sb = simple(b)) {
  if (a === b) return 0;
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return 9; // District 12 is not District 13
  if (sa === sb) return 0.5;
  if (b.length <= 4) return 9; // short names: only "Totto" for "Toto"
  const d = Math.min(lev(a, b, cap), lev(sa, sb, cap) + 0.5);
  if (d > cap) return 9;
  // With the same number of words, each word has to be a near miss on its own, so
  // "Little Ann" can't become "Little John".
  const wa = a.split(" "), wb = b.split(" ");
  if (wa.length > 1 && wa.length === wb.length) {
    for (let n = 0; n < wa.length; n++) {
      if (wa[n] === wb[n]) continue;
      const allow = Math.max(1, allowFor(Math.min(wa[n].length, wb[n].length)));
      if (lev(wa[n], wb[n], allow) > allow) return 9;
    }
  }
  return d;
}
// How many weighted slips an answer of this length can absorb. Names of four letters or
// fewer only forgive a doubled letter ("Totto"), so "Midas" never turns into "Idas".
function allowFor(len) {
  if (len < 4) return 0;
  if (len === 4) return 0.5;
  if (len === 5) return 1;
  if (len <= 7) return 1;
  if (len === 8) return 1.5;
  if (len <= 12) return 2;
  if (len <= 17) return 2.5;
  if (len <= 24) return 3;
  return 3.5;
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
  // every accepted spelling with its words, for matching partial or longer titles
  const keys = [];
  p.a.forEach((ent, i) => new Set(ent.slice(1).map(norm)).forEach((k) => { if (k) keys.push({ k, i, toks: words(k) }); }));
  const fuzz = [];
  exact.forEach((i, k) => { if (k.length >= 4) fuzz.push([k, i, simple(k)]); });
  ambiguous.forEach((k) => { if (k.length >= 4 && !exact.has(k)) fuzz.push([k, -2, simple(k)]); });
  const no = new Map();
  (Array.isArray(p.no) ? p.no : []).forEach(([name, , ...more]) => [name].concat(more).forEach((s) => { const k = norm(s); if (k) no.set(k, true); }));
  const idx = { exact, ambiguous, keys, fuzz, no, people: !!p.people };
  indexCache.set(p, idx);
  return idx;
}

// Words that carry meaning in a title: three letters or more, minus filler.
const FILL = new Set(["the", "and", "of", "in", "on", "at", "to", "for", "with", "from", "by", "is", "or", "mr", "mrs", "ms", "dr", "an"]);
const words = (k) => k.split(" ").filter((t) => (t.length >= 3 || /^\d+$/.test(t)) && !FILL.has(t));
function near(t, a) {
  if (t === a) return true;
  if (a.length < 4 || t.length < 3) return false;
  const allow = allowFor(a.length);
  return Math.abs(a.length - t.length) * 0.5 <= allow && dist(t, a, allow) <= allow;
}

// Closest spelling within its typo allowance. A tie between two answers is ambiguous,
// and a known wrong answer that is just as close wins, so it stays wrong.
function fuzzy(idx, variants) {
  let best = 9, bestI = -1, second = 9;
  const consider = (d, i) => {
    if (i === bestI) { best = Math.min(best, d); return; }
    if (d < best) { second = Math.min(second, best); best = d; bestI = i; } else second = Math.min(second, d);
  };
  let noBest = 9;
  for (const v of variants) {
    if (v.length < 3) continue;
    const sv = simple(v);
    for (const [k, i, sk] of idx.fuzz) {
      // a guess of four letters or fewer gets one small slip at most, and a short name
      // that starts with a different letter is a different name ("Buggy" isn't "Piggy")
      const allow = v.length <= 4 ? Math.min(0.5, allowFor(k.length)) : allowFor(k.length);
      if (!allow || Math.abs(k.length - v.length) * 0.5 > allow) continue;
      const d = dist(v, k, allow, sv, sk) + (k.length <= 6 && v[0] !== k[0] ? 0.5 : 0);
      if (d <= allow) consider(d, i);
    }
    idx.no.forEach((_, k) => {
      const allow = allowFor(k.length);
      if (allow && Math.abs(k.length - v.length) * 0.5 <= allow) noBest = Math.min(noBest, dist(v, k, allow));
    });
  }
  if (bestI === -1 || noBest <= best) return -1;
  if (second - best < 0.5) return -2;
  return bestI;
}

// Partial titles and fuller names: "Chocolate Factory", "Harry Potter and the Order",
// "Hermione Jean Granger". Every word typed must belong to one answer (the last word may
// be half typed) and cover at least half of its words, or, for people, every word of a
// two-word-plus answer must be in the guess. A single word only counts when it's a whole, distinctive
// word of the title ("Musketeers"), never a near miss of one.
function byWords(idx, g) {
  const gt = words(g);
  if (!gt.length) return -1;
  if (gt.length === 1 && (gt[0].length < 5 || STOP.has(gt[0]))) return -1;
  const hit = new Map();
  const note = (i, extra) => { if (!hit.has(i) || extra < hit.get(i)) hit.set(i, extra); };
  const last = gt.length - 1;
  for (const { toks, i } of idx.keys) {
    if (!toks.length) continue;
    let solid = 0, ok = true;
    const covered = new Set();
    for (let n = 0; n < gt.length && ok; n++) {
      const t = gt[n];
      let a = toks.indexOf(t);
      if (a < 0 && n === last && gt.length > 1 && t.length >= 4) a = toks.findIndex((w) => w.startsWith(t));
      if (a >= 0) { solid++; covered.add(a); continue; }
      if (gt.length > 1 && t.length >= 5 && toks.some((w) => near(t, w))) continue;
      ok = false;
    }
    if (ok && solid && covered.size * 2 >= toks.length) { note(i, toks.length - gt.length); continue; }
    // a fuller name only for people; a title with extra words is usually another book
    if (idx.people && toks.length >= 2 && toks.length * 3 >= gt.length && toks.every((a) => gt.some((t) => near(t, a)))) note(i, gt.length - toks.length + 0.5);
  }
  if (!hit.size) return -1;
  const order = [...hit.entries()].sort((a, b) => a[1] - b[1]);
  return order.length === 1 || order[0][1] < order[1][1] ? order[0][0] : -2;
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
  // "Professor Sprout", "Lord Tennyson", "Inspector Poirot": drop leading titles and try again.
  const ws = gs.split(" ");
  let k = 0;
  while (k < ws.length - 1 && STOP.has(ws[k])) k++;
  const rest = k > 0 ? ws.slice(k).join(" ") : gs;
  if (k > 0) {
    if (idx.exact.has(rest)) return idx.exact.get(rest);
    if (idx.ambiguous.has(rest)) return -2;
  }
  // A known wrong answer stays wrong, however close it is to a right one.
  if (idx.no.has(g) || idx.no.has(gs) || idx.no.has(rest)) return -1;
  const f = fuzzy(idx, rest === gs ? [gs] : [gs, rest]);
  if (f !== -1) return f;
  return byWords(idx, rest);
}

// Known near-misses: answers players often try that don't fit, each with a short reason
// ("Piggy is a boy's nickname in Lord of the Flies"). Returns the reason, or null.
const noCache = new WeakMap();
function whyNot(p, guess) {
  if (!Array.isArray(p.no) || !p.no.length) return null;
  let m = noCache.get(p);
  if (!m) {
    m = new Map();
    p.no.forEach(([name, why, ...more]) => [name].concat(more).forEach((s) => { const k = norm(s); if (k && !m.has(k)) m.set(k, why); }));
    noCache.set(p, m);
  }
  const g = norm(guess);
  return m.get(g) || m.get(g.replace(HON, "")) || null;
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

module.exports = { DAYS, PUZZLES, START, isoDay, TIERS, MAX_GUESS, dayIndex, utcDay, puzzleFor, norm, match, whyNot, buildIndex, send, readJson, rateLimited, cleanGuess };
