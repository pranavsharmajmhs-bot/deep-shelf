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

// Letters that accents can't explain, and the Greek and Russian alphabets, spelled the way
// English writes them, so "Óðinn", "Þórr", "Mjølnir", "Ζεύς" and "Раскольников" all match.
const LETTERS = { "ð": "d", "þ": "th", "æ": "ae", "ø": "o", "œ": "oe", "ß": "ss", "ł": "l", "đ": "d", "ħ": "h", "ı": "i", "ŋ": "ng",
  "α": "a", "β": "b", "γ": "g", "δ": "d", "ε": "e", "ζ": "z", "η": "e", "θ": "th", "ι": "i", "κ": "k", "λ": "l", "μ": "m", "ν": "n",
  "ξ": "x", "ο": "o", "π": "p", "ρ": "r", "σ": "s", "ς": "s", "τ": "t", "υ": "y", "φ": "ph", "χ": "ch", "ψ": "ps", "ω": "o",
  "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l",
  "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh",
  "щ": "shch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya", "і": "i", "ї": "yi", "є": "ye" };
const SPELL = new RegExp("[" + Object.keys(LETTERS).join("") + "]", "g");
function norm(s) {
  return String(s).toLowerCase().normalize("NFC").replace(/й/g, "y").normalize("NFD")
    .replace(/([αεηιουωρ])\u0314/g, (m, c) => (c === "ρ" ? "ρh" : "h" + c)) // a rough breathing is an "h": Ἡρακλῆς
    .replace(/[̀-ͯ]/g, "").normalize("NFC")
    .replace(/([αεοη])υ/g, "$1u").replace(SPELL, (c) => LETTERS[c])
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
// "ph" for "f", "ck" for "k", doubled letters and a final "ie"/"ey"/"ee"/"i"/"y" all read the same.
const simpleMemo = new Map();
function simple(s) {
  let v = simpleMemo.get(s);
  if (v === undefined) {
    v = s.replace(/ph/g, "f").replace(/ck/g, "k").replace(/(ie|ey|ee|i)\b/g, "y").replace(/(.)\1+/g, "$1");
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
      const short = Math.min(wa[n].length, wb[n].length);
      const allow = Math.max(1, allowFor(short));
      if (lev(wa[n], wb[n], allow) > allow && lev(simple(wa[n]), simple(wb[n]), allow) + 0.5 > allow) return 9;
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
  const order = byWordsAll(idx, g);
  if (!order.length) return -1;
  return order.length === 1 || order[0][1] < order[1][1] ? order[0][0] : -2;
}
// every answer the words could belong to, as [index, how many words apart], best first
function byWordsAll(idx, g, soft = false) {
  const gt = words(g);
  if (!gt.length) return [];
  if (gt.length === 1 && (gt[0].length < 5 || STOP.has(gt[0]))) return [];
  const hit = new Map();
  const note = (i, extra) => { if (!hit.has(i) || extra < hit.get(i)) hit.set(i, extra); };
  const last = gt.length - 1;
  for (const { toks, i } of idx.keys) {
    if (!toks.length) continue;
    let solid = 0, ok = true;
    const covered = new Set();
    for (let n = 0; n < gt.length && ok; n++) {
      const t = gt[n];
      let a = toks.findIndex((w, j) => w === t && !covered.has(j)); // "Llama Llama" covers both llamas
      if (a < 0) a = toks.indexOf(t);
      if (a < 0 && n === last && gt.length > 1 && t.length >= 4) a = toks.findIndex((w) => w.startsWith(t));
      if (a >= 0) { solid++; covered.add(a); continue; }
      if (gt.length > 1 && t.length >= 5) {
        // a misspelt word still counts as typed; when only suggesting, it covers its word too
        const w = toks.findIndex((x) => near(t, x));
        if (w >= 0) { if (soft && dist(t, toks[w], 1) <= 1) covered.add(w); continue; }
      }
      ok = false;
    }
    if (ok && solid && covered.size * 2 >= toks.length) { note(i, toks.length - gt.length); continue; }
    // a fuller name only for people; a title with extra words is usually another book
    if (idx.people && toks.length >= 2 && toks.length * 3 >= gt.length && toks.every((a) => gt.some((t) => near(t, a)))) note(i, gt.length - toks.length + 0.5);
  }
  return [...hit.entries()].sort((a, b) => a[1] - b[1]);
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

// ---------- did you mean ----------
// judge() is what players see. A guess that is the answer, only written another way (any
// listed spelling, a bare surname, "Professor Sprout", "Spiderman" for "Spider-Man"),
// counts straight away. A guess that needs correcting first (a typo, a number in words,
// a sound-alike spelling, swapped word order, part of a title) comes back as a
// suggestion the player confirms. When it fits several answers, the player picks one.
// Returns {kind: "hit", i} | {kind: "suggest", i} | {kind: "choose", list: [i, ...]} | {kind: "none"}.
const NONE = { kind: "none" };
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13 };
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18,
  nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, hundredth: 100 };
// Numbers written out become digits: "ben ten" is "ben 10", "catch twenty two" is
// "catch 22", "nineteen eighty four" is "1984", "twenty thousand" is "20000", and "Henry IV",
// "Henry the Fourth" and "Henry 4th" are all "henry 4".
function digits(k) {
  const out = [];
  let groups = [], cur = null;
  const flush = () => { if (cur !== null) groups.push(cur); if (groups.length) out.push(groups.join("")); groups = []; cur = null; };
  const toks = k.replace(/(\d) (?=\d{3}\b)/g, "$1").split(" ");
  toks.forEach((t, n) => {
    if (/^\d+(st|nd|rd|th)$/.test(t)) t = t.replace(/\D+$/, "");                          // 4th
    if (t in ORD) {                                                                       // fourth, twenty first
      const v = ORD[t];
      if (cur !== null && cur >= 20 && cur % 10 === 0 && cur < 100 && v < 10) cur += v; else { if (cur !== null) groups.push(cur); cur = v; }
      flush();
    } else if (t in NUM) {
      const v = NUM[t];
      if (cur === null) cur = v;
      else if (cur >= 20 && cur % 10 === 0 && cur < 100 && v < 10) cur += v;               // twenty two
      else if (cur >= 100 && cur % 100 === 0 && v < 100) cur += v;                        // one hundred one
      else if (cur >= 1000 && cur % 1000 === 0 && v < 1000) cur += v;
      else { groups.push(cur); cur = v; }                                                 // nineteen | eighty four
    } else if ((t === "hundred" || t === "thousand" || t === "million") && (cur !== null || n === 0 || toks[n - 1] === "a")) {
      cur = (cur === null ? 1 : cur) * (t === "hundred" ? 100 : t === "thousand" ? 1000 : 1000000);
    } else if (t === "and" && cur !== null && cur >= 100 && toks[n + 1] in NUM) {
      // "one hundred and one"
    } else if (t in ROMAN && n > 0) { flush(); out.push(String(ROMAN[t])); }
    else { flush(); out.push(t); }
  });
  flush();
  return out.join(" ");
}
const FILLER = new Set(["the", "a", "an", "of", "and", "part"]);
const SHORT = { mister: "mr", missus: "mrs", missis: "mrs", miss: "ms", doctor: "dr", saint: "st", junior: "jr", senior: "sr", versus: "vs", captain: "capt", sergeant: "sgt", lieutenant: "lt", professor: "prof", mount: "mt" };
const squash = (k) => k.replace(/ /g, "");
const canon = (k) => squash(digits(k).split(" ").filter((t) => !FILLER.has(t)).map((t) => SHORT[t] || t).join(" "));
const sorted = (k) => k.split(" ").filter((t) => !FILLER.has(t)).sort().join(" ");
// A rough sound-alike code for one word, in the spirit of Metaphone: "Shurlok" and
// "Sherlock", "Kristofer" and "Christopher", "Fibi" and "Phoebe" come out the same.
function soundWord(w) {
  if (/^\d+$/.test(w)) return w;
  w = w.replace(/^(kn|gn|pn|wr|ps)/, (m) => m[1]).replace(/([ao])l(?=m)/g, "$1").replace(/^x/, "s").replace(/^wh/, "w").replace(/mb$/, "m")
    .replace(/sch/g, "sk").replace(/tch/g, "ch").replace(/^chr/, "kr").replace(/ch(?=[^aeiouy]|$)/g, "k").replace(/ph/g, "f")
    .replace(/gh(?![aeiouy])/g, "").replace(/ck/g, "k").replace(/dg(?=[eiy])/g, "j").replace(/tio/g, "xo").replace(/c(?=[eiy])/g, "s")
    .replace(/ch|sh/g, "x").replace(/th/g, "0").replace(/[cq]/g, "k").replace(/x(?!$)/g, (m, i, str) => str[i] === "x" && i > 0 ? "ks" : m)
    .replace(/z/g, "s").replace(/g(?=[eiy])/g, "j").replace(/v/g, "f").replace(/w(?![aeiouy])/g, "").replace(/h(?![aeiouy])/g, "")
    .replace(/(.)\1+/g, "$1");
  const head = /[aeiouy]/.test(w[0]) ? "a" : w[0];
  return (head + w.slice(1).replace(/[aeiouyhw]/g, "")).replace(/(.)\1+/g, "$1");
}
const sound = (k) => k.split(" ").filter((t) => !FILLER.has(t)).map(soundWord).join(" ");

const looseCache = new WeakMap();
function looseIndex(p, idx) {
  let L = looseCache.get(p);
  if (L) return L;
  const put = (m, key, i) => { if (!key) return; const was = m.get(key); if (was === undefined) m.set(key, i); else if (was !== i) m.set(key, -2); };
  const sq = new Map(), cn = new Map(), so = new Map(), wo = new Map(), soKey = new Map();
  // "Henry IV" is short for "Henry IV, Part 1" (and for Part 2, if that's an answer too)
  const whole = (k) => { const w = digits(k).replace(/ part \d+$/, ""); return w === digits(k) ? null : canon(w); };
  p.a.forEach((ent, i) => ent.slice(1).forEach((s) => {
    const k = norm(s);
    if (!k) return;
    put(sq, squash(k), i); put(cn, canon(k), i); put(cn, whole(k), i);
    if (k.replace(/ /g, "").length >= 5) { put(so, sound(k), i); soKey.set(sound(k), k); }
    if (k.includes(" ")) put(wo, sorted(k), i);
  }));
  // a short key or one shared by two answers is ambiguous; keep the owners so the player can pick
  const owners = new Map();
  const own = (key, i) => { if (!key) return; if (!owners.has(key)) owners.set(key, new Set()); owners.get(key).add(i); };
  p.a.forEach((ent, i) => ent.slice(1).forEach((s) => {
    const k = norm(s);
    k.split(" ").forEach((t) => own(t, i)); own(k.replace(HON, ""), i); own(squash(k), i); own(canon(k), i); own(whole(k), i);
  }));
  const noSound = new Set();
  idx.no.forEach((_, k) => noSound.add(sound(k)));
  L = { sq, cn, so, wo, soKey, owners, noSound };
  looseCache.set(p, L);
  return L;
}

// the closest answers within a typo allowance, best first, as [{i, d}]. A near miss of a
// name several answers share ("Weasly") counts toward each of them.
function rankTypos(idx, L, variants) {
  const best = new Map();
  const note = (i, d) => { if (!best.has(i) || d < best.get(i)) best.set(i, d); };
  let noBest = 9;
  for (const v of variants) {
    if (v.length < 3) continue;
    const sv = simple(v);
    for (const [k, i, sk] of idx.fuzz) {
      const allow = v.length <= 4 ? Math.min(0.5, allowFor(k.length)) : allowFor(k.length);
      if (!allow || Math.abs(k.length - v.length) * 0.5 > allow) continue;
      const d = dist(v, k, allow, sv, sk) + (k.length <= 6 && v[0] !== k[0] ? 0.5 : 0);
      if (d > allow) continue;
      if (i >= 0) note(i, d); else (L.owners.get(k) || []).forEach((o) => note(o, d));
    }
    idx.no.forEach((_, k) => {
      const allow = allowFor(k.length);
      if (allow && Math.abs(k.length - v.length) * 0.5 <= allow) noBest = Math.min(noBest, dist(v, k, allow));
    });
  }
  return [...best.entries()].map(([i, d]) => ({ i, d })).filter((x) => x.d < noBest).sort((a, b) => a.d - b.d);
}
// A choice lists at most three answers, the best known first, so it never hands out a
// rare answer the player hadn't thought of ahead of the obvious ones.
function choose(p, list) {
  return { kind: "choose", list: [...new Set(list)].sort((a, b) => p.a[a][0] - p.a[b][0] || a - b).slice(0, 3) };
}
function pick(p, list) { // one clear winner is a suggestion; close runners-up make it a choice
  if (!list.length) return null;
  if (list.length === 1 || list[1].d - list[0].d >= 0.5) return { kind: "suggest", i: list[0].i };
  return choose(p, list.filter((x) => x.d - list[0].d < 0.5).map((x) => x.i));
}
function ownersOf(p, L, keys) {
  for (const k of keys) {
    const set = L.owners.get(k);
    if (set && set.size > 1) return choose(p, [...set]);
  }
  return choose(p, []);
}
// One misspelt word of a longer name or title, "Sherlok" or "Muskateers": find the word it
// was meant to be and read that instead.
function oneWord(idx, t) {
  if (t.length < 7 || STOP.has(t)) return [];
  const seen = new Set(), out = [];
  for (const { toks } of idx.keys) for (const w of toks) {
    if (w.length < 7 || seen.has(w) || STOP.has(w)) continue;
    seen.add(w);
    const allow = w.length >= 10 ? 1 : 0.5;
    if (Math.abs(w.length - t.length) * 0.5 <= allow && dist(t, w, allow) <= allow) byWordsAll(idx, w).forEach((x) => out.push(x));
  }
  return out.sort((a, b) => a[1] - b[1]);
}

const by = (r, how) => { r.by = how; return r; }; // which rule fired, for tests and the review script
function judge(p, guess) {
  const idx = buildIndex(p), L = looseIndex(p, idx);
  const g = norm(guess);
  if (!g) return NONE;
  const gs = g.replace(HON, "");
  const ws = gs.split(" ");
  let k = 0;
  while (k < ws.length - 1 && STOP.has(ws[k])) k++;
  const rest = k > 0 ? ws.slice(k).join(" ") : gs;
  // the answer, only written another way
  for (const v of [g, gs, rest]) {
    if (idx.exact.has(v)) return { kind: "hit", i: idx.exact.get(v) };
    if (idx.ambiguous.has(v)) return ownersOf(p, L, [v]);
  }
  if (idx.no.has(g) || idx.no.has(gs) || idx.no.has(rest)) return NONE;
  for (const v of [g, rest]) {
    const i = L.sq.get(squash(v));
    if (i >= 0) return { kind: "hit", i };
  }
  // needs correcting first: numbers in words, word order, typos, part of a title, sound-alikes
  for (const v of [g, rest]) {
    const c = canon(v), i = L.cn.get(c);
    if (i >= 0) return { kind: "suggest", i };
    if (i === -2) return ownersOf(p, L, [c]);
  }
  if (rest.includes(" ")) { const i = L.wo.get(sorted(rest)); if (i >= 0) return { kind: "suggest", i }; }
  const variants = rest === gs ? [gs] : [gs, rest];
  const typo = pick(p, rankTypos(idx, L, variants));
  if (typo) return by(typo, "typo");
  let words = byWordsAll(idx, rest, true);
  if (!words.length && !rest.includes(" ")) words = oneWord(idx, rest);
  if (words.length) {
    const ids = [...new Set(words.filter((w) => w[1] === words[0][1]).map((w) => w[0]))];
    return by(ids.length === 1 ? { kind: "suggest", i: ids[0] } : choose(p, ids), "words");
  }
  // sounds the same, written by ear ("Kristofer Robin"). A short code says too little ("Midas"
  // isn't "Medusa"), and the spelling still has to be close ("Frederick" isn't "Firedrake").
  const code = sound(rest);
  if (code.replace(/ /g, "").length >= (code.includes(" ") ? 4 : 5) && !L.noSound.has(code)) {
    const i = L.so.get(code), k = L.soKey.get(code);
    if (i >= 0 && lev(simple(rest), simple(k), 4) <= 1 + 0.5 * code.split(" ").length) return { kind: "suggest", i, by: "sound" };
  }
  return NONE;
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

module.exports = { DAYS, PUZZLES, START, isoDay, TIERS, MAX_GUESS, dayIndex, utcDay, puzzleFor, norm, match, judge, whyNot, buildIndex, send, readJson, rateLimited, cleanGuess };
