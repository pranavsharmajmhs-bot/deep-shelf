const test = require("node:test");
const assert = require("node:assert");
const { PUZZLES, match, dayIndex, cleanGuess } = require("../api/_lib/game");

test("every accepted spelling maps back to its own answer", () => {
  const bad = [];
  PUZZLES.forEach((day, d) => day.forEach((p, q) => p.a.forEach((ent, i) => ent.slice(1).forEach((s) => {
    if (match(p, s) !== i) bad.push(`day ${d + 1} prompt ${q + 1}: "${s}"`);
  }))));
  assert.deepStrictEqual(bad, []);
});

test("every day has five prompts and no duplicate answers", () => {
  PUZZLES.forEach((day) => {
    assert.strictEqual(day.length, 5);
    day.forEach((p) => {
      const names = p.a.map((e) => e[1].toLowerCase());
      assert.strictEqual(new Set(names).size, names.length, p.q);
      p.a.forEach((e) => assert.ok(Number.isInteger(e[0]) && e[0] >= 0 && e[0] <= 4, p.q));
    });
  });
});

test("forgiving matches", () => {
  const [bennet, carol, tragedy] = PUZZLES[0];
  assert.strictEqual(bennet.a[match(bennet, "Lizzy")][1], "Elizabeth Bennet");
  assert.strictEqual(bennet.a[match(bennet, "Elizabth Bennet")][1], "Elizabeth Bennet");
  assert.strictEqual(match(bennet, "Darcy"), -1);
  assert.strictEqual(match(carol, "Cratchit"), -2);
  assert.strictEqual(carol.a[match(carol, "mrs cratchit")][1], "Mrs. Cratchit");
  assert.strictEqual(tragedy.a[match(tragedy, "romeo & juliet")][1], "Romeo and Juliet");
  assert.strictEqual(match(tragedy, "Twelfth Night"), -1);
});

test("dates: launch day works, future and junk are refused", () => {
  assert.strictEqual(dayIndex("2026-12-01"), 0);
  assert.strictEqual(dayIndex("2026-11-30"), null);
  assert.strictEqual(dayIndex("2099-01-01"), null);
  assert.strictEqual(dayIndex("2026-02-31"), null);
  assert.strictEqual(dayIndex("../../etc"), null);
  assert.strictEqual(dayIndex(42), null);
});

test("guesses are cleaned and capped", () => {
  assert.strictEqual(cleanGuess("  Hamlet \n"), "Hamlet");
  assert.strictEqual(cleanGuess(""), null);
  assert.strictEqual(cleanGuess("x".repeat(81)), null);
  assert.strictEqual(cleanGuess({ $gt: "" }), null);
});

test("puzzle days are dated, in order, with no gaps", () => {
  const { DAYS, START, isoDay } = require("../api/_lib/game");
  assert.strictEqual(DAYS[0].date, new Date(START).toISOString().slice(0, 10));
  DAYS.forEach((d, i) => assert.strictEqual(d.date, isoDay(i), `day ${i + 1} should be ${isoDay(i)}, found ${d.date}`));
});

test("every prompt is well formed and has a deep cut", () => {
  const bad = [];
  PUZZLES.forEach((day, d) => day.forEach((p) => {
    const where = `day ${d + 1} "${p.q}"`;
    if (typeof p.q !== "string" || !p.q || typeof p.src !== "string" || !p.src) bad.push(where + ": needs q and src");
    if (!Array.isArray(p.a) || p.a.length < 5) bad.push(where + ": needs at least 5 answers");
    if (!p.a.some((e) => e[0] <= 1)) bad.push(where + ": needs an easy (tier 0 or 1) answer");
    if (!p.a.some((e) => e[0] >= 3)) bad.push(where + ": needs a Signed Copy or First Edition answer");
    p.a.forEach((e) => e.slice(1).forEach((s) => {
      if (typeof s !== "string" || !s.trim() || s.length > 80 || /[<>\u0000-\u001f]/.test(s)) bad.push(where + `: bad spelling ${JSON.stringify(s)}`);
    }));
  }));
  assert.deepStrictEqual(bad, []);
});

test("no prompt repeats within 90 days", () => {
  const seen = new Map(), bad = [];
  PUZZLES.forEach((day, d) => day.forEach((p) => {
    const k = p.q.toLowerCase().trim();
    if (seen.has(k) && d - seen.get(k) < 90) bad.push(`"${p.q}" on day ${seen.get(k) + 1} and day ${d + 1}`);
    seen.set(k, d);
  }));
  assert.deepStrictEqual(bad, []);
});

test("matching on the new days", () => {
  const { DAYS, puzzleFor } = require("../api/_lib/game");
  const find = (q) => { for (const d of PUZZLES) for (const p of d) if (p.q === q) return p; throw new Error(q); };
  const name = (p, g) => { const i = match(p, g); return i >= 0 ? p.a[i][1] : i; };
  assert.strictEqual(name(find("Name a character in Fahrenheit 451"), "Montag"), "Guy Montag");
  assert.strictEqual(name(find("Name a character in Les Misérables"), "Thenardier"), "Monsieur Thenardier");
  assert.strictEqual(name(find("Name a character in Les Misérables"), "Thénardier"), "Monsieur Thenardier");
  assert.strictEqual(name(find("Name a character in A Tale of Two Cities"), "Defarge"), -2);
  assert.strictEqual(name(find("Name a character in Anna Karenina"), "Vronsky"), "Alexei Vronsky");
  assert.strictEqual(name(find("Name a character in Anna Karenina"), "Alexei"), -2);
  assert.strictEqual(name(find("Name a novel by Thomas Hardy"), "Far from the Maddening Crowd"), "Far from the Madding Crowd");
  assert.strictEqual(name(find("Name a novel by Jules Verne"), "20,000 Leagues Under the Sea"), "Twenty Thousand Leagues Under the Sea");
  assert.strictEqual(name(find("Name a book by George Orwell"), "1984"), "Nineteen Eighty-Four");
  assert.strictEqual(name(find("Name a play by Oscar Wilde"), "The Importance of Being Ernest"), "The Importance of Being Earnest");
  assert.strictEqual(name(find("Name a book by Virginia Woolf"), "Dalloway"), "Mrs Dalloway");
  // a date past the last written day still gets a puzzle
  assert.ok(Array.isArray(puzzleFor(DAYS.length + 400)) && puzzleFor(DAYS.length + 400).length === 5);
  assert.strictEqual(puzzleFor(7), DAYS[7].prompts);
});

test("answers endpoint sends names and tiers only, rarest first", () => {
  const handler = require("../api/answers");
  const call = (method, url) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    handler({ method, url, headers: {} }, res);
    return res;
  };
  const ok = call("GET", "/api/answers?date=2026-12-01");
  assert.strictEqual(ok.statusCode, 200);
  const { prompts } = JSON.parse(ok.body);
  assert.strictEqual(prompts.length, PUZZLES[0].length);
  prompts.forEach((list, i) => {
    assert.strictEqual(list.length, PUZZLES[0][i].a.length);
    list.forEach((e) => { assert.strictEqual(e.length, 2); assert.ok(Number.isInteger(e[0]) && typeof e[1] === "string"); });
    for (let k = 1; k < list.length; k++) assert.ok(list[k - 1][0] >= list[k][0]);
  });
  assert.strictEqual(call("GET", "/api/answers?date=2099-01-01").statusCode, 400);
  assert.strictEqual(call("GET", "/api/answers?date=nope").statusCode, 400);
  assert.strictEqual(call("POST", "/api/answers?date=2026-12-01").statusCode, 405);
});

// A tiny in-memory stand-in for the Redis commands the stats code uses.
function fakeStore() {
  const kv = new Map(), hs = new Map();
  return async (cmds) => cmds.map(([c, k, ...a]) => {
    if (c === "SET") { if (a.includes("NX") && kv.has(k)) return null; kv.set(k, a[0]); return "OK"; }
    if (c === "GET") return kv.has(k) ? kv.get(k) : null;
    if (c === "INCR") { const v = Number(kv.get(k) || 0) + 1; kv.set(k, String(v)); return v; }
    if (c === "HINCRBY") { const h = hs.get(k) || new Map(); h.set(a[0], (h.get(a[0]) || 0) + Number(a[1])); hs.set(k, h); return h.get(a[0]); }
    if (c === "HGETALL") return [...(hs.get(k) || new Map())].flatMap(([f, v]) => [f, String(v)]);
    if (c === "EXPIRE") return 1;
    throw new Error("unknown " + c);
  });
}
function call(handler, method, url, body) {
  return new Promise((resolve) => {
    const res = { setHeader() {}, end(b) { this.body = b; resolve(this); } };
    Promise.resolve(handler({ method, url, headers: {}, body }, res));
  });
}

test("finished games are counted once, scored on the server", async () => {
  const stats = require("../api/_lib/stats");
  const finish = require("../api/finish"), get = require("../api/stats");
  stats.useStore(null);
  assert.strictEqual((await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "abcdefabcdef12", answers: [null, null, null, null, null] })).statusCode, 503);
  stats.useStore(fakeStore());
  const answers = ["Kitty Bennet", "Topper", "Hamlet", null, "not a real answer"];
  let r = await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "abcdefabcdef12", answers });
  assert.strictEqual(r.statusCode, 200);
  let s = JSON.parse(r.body);
  const expected = Math.round((100 + 100 + 10) / 10);
  assert.strictEqual(s.players, 1);
  assert.strictEqual(s.scores[expected], 1);
  assert.strictEqual(s.picks[0]["Kitty Bennet"], 1);
  assert.deepStrictEqual(s.picks[3], {});
  r = await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "abcdefabcdef12", answers });
  assert.strictEqual(JSON.parse(r.body).players, 1, "same player twice counts once");
  await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "zzzzzzzzzzzz99", answers: ["Jane Bennet", null, null, null, null] });
  s = JSON.parse((await call(get, "GET", "/api/stats?date=2026-12-01")).body);
  assert.strictEqual(s.players, 2);
  assert.strictEqual(s.scores.length, 51);
  assert.strictEqual((await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "BAD id!", answers })).statusCode, 400);
  assert.strictEqual((await call(finish, "POST", "/api/finish", { date: "2026-12-01", pid: "abcdefabcdef13", answers: ["x"] })).statusCode, 400);
  assert.strictEqual((await call(finish, "POST", "/api/finish", { date: "2099-01-01", pid: "abcdefabcdef13", answers })).statusCode, 400);
  stats.useStore(null);
});

test("unlimited mode never serves today's or a future daily prompt", async () => {
  const { unlimitedPool, promptById, UNLIMITED, utcDay, isoDay } = require("../api/_lib/game");
  const pool = unlimitedPool();
  assert.ok(pool.length >= UNLIMITED.length);
  pool.forEach(({ id, p }) => assert.strictEqual(promptById(id), p));
  const day = (d) => `${isoDay(d)}.0`;
  assert.strictEqual(promptById(day(utcDay())), null);
  assert.strictEqual(promptById(day(utcDay() - 1)), null);
  assert.strictEqual(promptById(day(utcDay() + 1)), null);
  ["u99999", "u-1", "2026-12-01.9", "../x", 7, null].forEach((bad) => assert.strictEqual(promptById(bad), null));
  const list = JSON.parse((await call(require("../api/unlimited"), "GET", "/api/unlimited")).body).prompts;
  assert.strictEqual(list.length, pool.length);
  list.forEach((x) => assert.deepStrictEqual(Object.keys(x).sort(), ["id", "q", "src"]));
});

test("unlimited prompts are well formed and never used as a daily prompt", () => {
  const { UNLIMITED } = require("../api/_lib/game");
  const daily = new Set(PUZZLES.flat().map((p) => p.q.toLowerCase().trim()));
  const bad = [], seen = new Set();
  UNLIMITED.forEach((p, k) => {
    const where = `unlimited ${k} "${p.q}"`, key = p.q.toLowerCase().trim();
    if (daily.has(key)) bad.push(where + ": is also a daily prompt");
    if (seen.has(key)) bad.push(where + ": listed twice");
    seen.add(key);
    if (!Array.isArray(p.a) || p.a.length < 5) bad.push(where + ": needs at least 5 answers");
    if (!p.a.some((e) => e[0] <= 1) || !p.a.some((e) => e[0] >= 3)) bad.push(where + ": needs easy and deep answers");
    const names = p.a.map((e) => e[1].toLowerCase());
    if (new Set(names).size !== names.length) bad.push(where + ": duplicate answers");
    p.a.forEach((ent, i) => {
      if (!Number.isInteger(ent[0]) || ent[0] < 0 || ent[0] > 4) bad.push(where + ": bad tier");
      ent.slice(1).forEach((s) => { if (match(p, s) !== i) bad.push(`${where}: "${s}" doesn't match its own answer`); });
    });
  });
  assert.deepStrictEqual(bad, []);
});
