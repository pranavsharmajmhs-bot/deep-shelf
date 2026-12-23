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

test("rules, sources and known near-misses are well formed", () => {
  const { DAYS, whyNot } = require("../api/_lib/game");
  const bad = [], text = (s, max) => typeof s === "string" && s.trim() && s.length <= max && !/[<>\u0000-\u001f]/.test(s);
  DAYS.forEach((d) => d.prompts.forEach((p) => {
    const where = `${d.date} "${p.q}"`;
    // every new-style day states what counts, so players and the list never disagree
    if (d.date >= "2026-12-03" && !text(p.rule, 120)) bad.push(where + ": needs a rule (one line, up to 120 characters)");
    if (p.rule !== undefined && !text(p.rule, 120)) bad.push(where + ": bad rule");
    if (p.from !== undefined) {
      const names = new Set(p.a.map((e) => e[1]));
      if (typeof p.from !== "object" || Array.isArray(p.from)) bad.push(where + ": from must be an object");
      else Object.entries(p.from).forEach(([k, v]) => {
        if (!names.has(k)) bad.push(where + `: from names "${k}", which isn't an answer`);
        if (!text(v, 60)) bad.push(where + `: bad source for "${k}"`);
      });
    }
    if (p.no !== undefined) {
      if (!Array.isArray(p.no)) bad.push(where + ": no must be a list");
      else p.no.forEach((e) => {
        if (!Array.isArray(e) || e.length < 2 || !text(e[0], 80) || !text(e[1], 100)) return bad.push(where + `: bad near-miss ${JSON.stringify(e)}`);
        [e[0]].concat(e.slice(2)).forEach((s) => {
          // a near-miss that matches a real answer would never be shown, and means the lists disagree
          if (match(p, s) !== -1) bad.push(where + `: near-miss "${s}" matches an accepted answer`);
          else if (whyNot(p, s) !== e[1]) bad.push(where + `: near-miss "${s}" doesn't find its reason`);
        });
      });
    }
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

test("days stay easy enough to land: known prompts, one stretch, one title prompt", () => {
  // The floor from PUZZLE_WRITING.md ("Can a teenager land it?"), for days written from Dec 25, 2026 on.
  const { DAYS } = require("../api/_lib/game");
  const bad = [];
  for (const d of DAYS.filter((x) => x.date >= "2026-12-25")) {
    const stretch = d.prompts.filter((p) => !p.known);
    if (stretch.length > 1) bad.push(`${d.date}: ${stretch.length} prompts without "known": ${stretch.map((p) => p.q).join(" | ")}`);
    if (d.prompts.filter((p) => /^Name an? (book|play|novel|story|poem|book or story) by /.test(p.q)).length > 1) bad.push(`${d.date}: more than one single-author prompt`);
    if (!d.prompts.some((p) => /\btitle$/.test(p.q))) bad.push(`${d.date}: no prompt about a book's title`);
    for (const p of d.prompts) {
      const at = `${d.date} "${p.q}"`, count = (t) => p.a.filter((e) => e[0] === t).length;
      if (p.known !== undefined && (typeof p.known !== "string" || !p.known.trim() || p.known.length > 120 || /[<>]/.test(p.known))) bad.push(at + ": bad known");
      if (p.known && count(0) + count(1) < 6) bad.push(at + ": fewer than 6 answers in the two easiest tiers");
      if ([0, 1, 2, 3, 4].some((t) => !count(t))) bad.push(at + ": an empty tier");
    }
  }
  assert.deepEqual(bad, []);
});

test("matching on the new days", () => {
  const { DAYS, puzzleFor } = require("../api/_lib/game");
  const find = (q) => { for (const d of PUZZLES) for (const p of d) if (p.q === q) return p; throw new Error(q); };
  const name = (p, g) => { const i = match(p, g); return i >= 0 ? p.a[i][1] : i; };
  const hp = find("Name a Harry Potter character");
  assert.strictEqual(name(hp, "Professor Sprout"), "Pomona Sprout");
  assert.strictEqual(name(hp, "Snape"), "Severus Snape");
  assert.strictEqual(name(hp, "Hermoine"), "Hermione Granger");
  assert.strictEqual(name(hp, "Gandalf"), -1);
  const hg = find("Name a Hunger Games character");
  assert.strictEqual(name(hg, "Everdeen"), "Katniss Everdeen");
  assert.strictEqual(name(hg, "President Snow"), "President Snow");
  const poet = find("Name a famous poet");
  assert.strictEqual(name(poet, "Lord Tennyson"), "Alfred, Lord Tennyson");
  assert.strictEqual(name(poet, "Hughes"), -2);
  assert.strictEqual(name(poet, "Langston Hughes"), "Langston Hughes");
  assert.strictEqual(name(find("Name a famous detective from a book or comic"), "Inspector Poirot"), "Hercule Poirot");
  assert.strictEqual(name(find("Name a play by Shakespeare"), "Henry IV"), "Henry IV, Part 1");
  assert.strictEqual(name(find("Name a play by Shakespeare"), "Midsumer Nights Dream"), "A Midsummer Night's Dream");
  assert.strictEqual(name(find("Name a Goosebumps book"), "Monster Blood 2"), "Monster Blood II");
  assert.strictEqual(name(find("Name a book with a number in its title"), "1984"), "Nineteen Eighty-Four");
  assert.strictEqual(name(find("Name a villain from a book or comic"), "King Joffrey"), "Joffrey Baratheon");
  const norse = find("Name a Norse god or goddess");
  assert.strictEqual(match(norse, "Fenrir"), -1);
  assert.match(require("../api/_lib/game").whyNot(norse, "Fenris"), /wolf/);
  assert.strictEqual(name(find("Name a fictional pig from a book or comic"), "Piggy"), "Miss Piggy");
  assert.strictEqual(name(find("Name a fictional cat, big or small"), "Simba"), "Simba");
  // a date past the last written day still gets a puzzle
  assert.ok(Array.isArray(puzzleFor(DAYS.length + 400)) && puzzleFor(DAYS.length + 400).length === 5);
  assert.strictEqual(puzzleFor(7), DAYS[7].prompts);
});

test("strong typo matching forgives real slips but not different answers", () => {
  const find = (q) => { for (const d of PUZZLES) for (const p of d) if (p.q === q) return p; throw new Error(q); };
  const name = (p, g) => { const i = match(p, g); return i >= 0 ? p.a[i][1] : i; };
  const hp = find("Name a Harry Potter character");
  const ok = [
    [hp, "Dumbldore", "Albus Dumbledore"], [hp, "Voldermort", "Lord Voldemort"], [hp, "Mcgonagal", "Minerva McGonagall"],
    [hp, "Hagird", "Rubeus Hagrid"], [hp, "Draco Malfroy", "Draco Malfoy"], [hp, "Gilderoy Lockheart", "Gilderoy Lockhart"],
    [hp, "Hermione Jean Granger", "Hermione Granger"], [hp, "Dobbie", "Dobby"], [hp, "Umbrige", "Dolores Umbridge"],
  ];
  const dog = find("Name a fictional dog from a book or comic");
  ok.push([dog, "Snoopie", "Snoopy"], [dog, "Cliford", "Clifford"], [dog, "Scoby", "Scooby-Doo"], [dog, "Old Yellar", "Old Yeller"], [dog, "Totto", "Toto"]);
  const dahl = find("Name a book by Roald Dahl");
  ok.push([dahl, "Charlie and the chocolate", "Charlie and the Chocolate Factory"], [dahl, "Chocolate Factory", "Charlie and the Chocolate Factory"],
    [dahl, "Giant Peach", "James and the Giant Peach"], [dahl, "Georges Marvelous Medicine", "George's Marvellous Medicine"], [dahl, "Matilada", "Matilda"]);
  const greek = find("Name a monster from Greek myth");
  ok.push([greek, "Kerberos", "Cerberus"], [greek, "Medussa", "Medusa"], [greek, "Minotuar", "The Minotaur"], [greek, "Carybdis", "Charybdis"]);
  const num = find("Name a book with a number in its title");
  ok.push([num, "Farenheit 451", "Fahrenheit 451"], [num, "Musketeers", "The Three Musketeers"], [num, "Twenty Thousand Leagues", "Twenty Thousand Leagues Under the Sea"]);
  for (const [p, g, want] of ok) assert.strictEqual(name(p, g), want, g);
  // wrong answers that look a bit like right ones stay wrong
  const no = [[hp, "Gandalf"], [hp, "Harry Styles"], [hp, "Percy Jackson"], [dahl, "James"], [dahl, "The Hobbit"], [greek, "Zeus"],
    [greek, "Medea"], [num, "The Hunger Games"], [num, "Number the Stars"], [find("Name a Norse god or goddess"), "Fenrr"], [find("Name a hero from Greek myth"), "Midas"]];
  for (const [p, g] of no) assert.ok(match(p, g) < 0, g + " should not match");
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
    list.forEach((e) => { assert.ok(e.length === 2 || (e.length === 3 && typeof e[2] === "string")); assert.ok(Number.isInteger(e[0]) && typeof e[1] === "string"); });
    for (let k = 1; k < list.length; k++) assert.ok(list[k - 1][0] >= list[k][0]);
  });
  assert.strictEqual(call("GET", "/api/answers?date=2099-01-01").statusCode, 400);
  assert.strictEqual(call("GET", "/api/answers?date=nope").statusCode, 400);
  assert.strictEqual(call("POST", "/api/answers?date=2026-12-01").statusCode, 405);
});

// A tiny in-memory stand-in for the Redis commands the stats code uses.
function fakeStore() {
  const kv = new Map(), hs = new Map(), zs = new Map();
  return async (cmds) => cmds.map(([c, k, ...a]) => {
    if (c === "SET") { if (a.includes("NX") && kv.has(k)) return null; kv.set(k, a[0]); return "OK"; }
    if (c === "GET") return kv.has(k) ? kv.get(k) : null;
    if (c === "INCR") { const v = Number(kv.get(k) || 0) + 1; kv.set(k, String(v)); return v; }
    if (c === "HINCRBY") { const h = hs.get(k) || new Map(); h.set(a[0], (h.get(a[0]) || 0) + Number(a[1])); hs.set(k, h); return h.get(a[0]); }
    if (c === "HGETALL") return [...(hs.get(k) || new Map())].flatMap(([f, v]) => [f, String(v)]);
    if (c === "EXPIRE") return 1;
    if (c === "ZINCRBY") { const z = zs.get(k) || new Map(); z.set(a[1], (z.get(a[1]) || 0) + Number(a[0])); zs.set(k, z); return String(z.get(a[1])); }
    if (c === "ZREMRANGEBYRANK") return 0;
    if (c === "ZREVRANGEBYSCORE") {
      const min = Number(a[1]), lim = Number(a[a.indexOf("LIMIT") + 2]);
      return [...(zs.get(k) || new Map())].filter(([, v]) => v >= min).sort((x, y) => y[1] - x[1]).slice(0, lim).flatMap(([m, v]) => [m, String(v)]);
    }
    throw new Error("unknown " + c);
  });
}
function call(handler, method, url, body) {
  return new Promise((resolve) => {
    const res = { setHeader() {}, end(b) { this.body = b; resolve(this); } };
    Promise.resolve(handler({ method, url, headers: {}, body }, res));
  });
}

test("finished games are counted once, scored on the server", async (t) => {
  // a Vercel preview build runs these tests with VERCEL_ENV=preview, where /api/finish never records
  const env = process.env.VERCEL_ENV; delete process.env.VERCEL_ENV;
  t.after(() => { if (env !== undefined) process.env.VERCEL_ENV = env; });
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

test("wrong guesses are counted, and only repeated ones are listed", async () => {
  const stats = require("../api/_lib/stats");
  const guess = require("../api/guess"), misses = require("../api/misses");
  const g = (text) => call(guess, "POST", "/api/guess", { date: "2026-12-01", i: 0, guess: text });
  stats.useStore(null);
  assert.strictEqual(JSON.parse((await g("Darcy")).body).result, "miss", "guessing works with no store");
  assert.strictEqual((await call(misses, "GET", "/api/misses?date=2026-12-01")).statusCode, 503);
  stats.useStore(fakeStore());
  await g("Darcy"); await g("  the darcy "); await g("Wickham"); await g("!!"); await g("Lizzy");
  const r = await call(misses, "GET", "/api/misses?date=2026-12-01");
  assert.strictEqual(r.statusCode, 200);
  const body = JSON.parse(r.body);
  assert.strictEqual(body.prompts.length, PUZZLES[0].length);
  assert.deepStrictEqual(body.prompts[0].misses, [["darcy", 2]], "typed once (Wickham) stays hidden; hits and junk are never stored");
  assert.deepStrictEqual(body.prompts[1].misses, []);
  assert.strictEqual((await call(misses, "GET", "/api/misses?date=2099-01-01")).statusCode, 400);
  stats.useStore(null);
});

test("today's shelf hints at one topic from tomorrow, never a prompt", () => {
  const { DAYS } = require("../api/_lib/game"), today = require("../api/today");
  const RealDate = global.Date, when = RealDate.parse("2026-12-04T12:00:00Z");
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [when])); } static now() { return when; } };
  try {
    let hints = 0;
    for (let d = 0; d < 4; d++) {
      const res = { setHeader() {}, end(b) { this.body = b; } };
      today({ method: "GET", url: "/api/today?date=" + DAYS[d].date, headers: {} }, res);
      const { next } = JSON.parse(res.body);
      if (next) { hints++; assert.ok(DAYS[d + 1].prompts.some((p) => p.src === next)); assert.doesNotMatch(next, /^(Any )?book|^Name /i); }
    }
    assert.ok(hints > 0);
  } finally { global.Date = RealDate; }
});

test("players see the rule, the reason for a known near-miss, and where answers come from", async () => {
  const { DAYS } = require("../api/_lib/game");
  const at = (q) => { const di = DAYS.findIndex((d) => d.prompts.some((p) => p.q === q)); return [DAYS[di].date, DAYS[di].prompts.findIndex((p) => p.q === q)]; };
  const today = require("../api/today"), guess = require("../api/guess"), answers = require("../api/answers");
  const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } });
  const RealDate = global.Date, when = RealDate.parse("2026-12-04T12:00:00Z");
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [when])); } static now() { return when; } };
  try {
    const [date, i] = at("Name a Norse god or goddess");
    const t = res(); today({ method: "GET", url: "/api/today?date=" + date, headers: {} }, t);
    assert.match(JSON.parse(t.body).prompts[i].rule, /Giants/);
    const g = await call(guess, "POST", "/api/guess", { date, i, guess: "Fenrir" });
    assert.deepStrictEqual(JSON.parse(g.body), { result: "miss", why: "a giant wolf, not a god" });
    const [d2, j] = at("Name a fictional dog from a book or comic");
    const a = res(); answers({ method: "GET", url: "/api/answers?date=" + d2, headers: {} }, a);
    assert.ok(JSON.parse(a.body).prompts[j].some((e) => e[1] === "Snoopy" && e[2] === "Peanuts"));
  } finally { global.Date = RealDate; }
});

test("did you mean: a misspelling is offered back, never scored on its own", () => {
  const { judge, DAYS } = require("../api/_lib/game");
  const find = (q) => { for (const d of DAYS) for (const p of d.prompts) if (p.q === q) return p; throw new Error(q); };
  const say = (p, guess) => {
    const r = judge(p, guess);
    if (r.kind === "hit" || r.kind === "suggest") return r.kind + " " + p.a[r.i][1];
    if (r.kind === "choose") return "choose " + r.list.map((i) => p.a[i][1]).join(" | ");
    return "none";
  };
  const fake = { q: "test", a: [[0, "Ben 10"], [1, "Catch-22"], [2, "Sherlock Holmes"], [3, "Henry IV, Part 1"], [3, "Henry IV, Part 2"],
    [4, "Christopher Robin"], [2, "Phoebe Buffay"], [1, "Spider-Man"], [0, "1984"], [2, "Fantastic Mr Fox"], [1, "The Three Musketeers"]] };
  const cases = {
    "ben ten": "suggest Ben 10", "Ben 10": "hit Ben 10", "catch twenty two": "suggest Catch-22", "nineteen eighty four": "suggest 1984",
    "Shurlok Homes": "suggest Sherlock Holmes", "Sherlok": "suggest Sherlock Holmes", "Holmes Sherlock": "suggest Sherlock Holmes",
    "henry the fourth": "choose Henry IV, Part 1 | Henry IV, Part 2", "henry 4th part 2": "suggest Henry IV, Part 2",
    "Kristofer Robin": "suggest Christopher Robin", "Fibi Bufay": "suggest Phoebe Buffay", "spiderman": "hit Spider-Man",
    "Fantastic Mister Fox": "suggest Fantastic Mr Fox", "Muskateers": "suggest The Three Musketeers", "gandalf": "none", "": "none",
  };
  for (const [g, want] of Object.entries(cases)) assert.strictEqual(say(fake, g), want, g);
  const hp = find("Name a Harry Potter character");
  assert.strictEqual(say(hp, "Dumbldore"), "suggest Albus Dumbledore");
  assert.strictEqual(say(hp, "Hermoine Granger"), "suggest Hermione Granger");
  assert.strictEqual(say(hp, "Professor Snape"), "hit Severus Snape");
  assert.strictEqual(say(hp, "Gandalf"), "none");
  const greek = find("Name a monster from Greek myth");
  assert.strictEqual(say(greek, "Midas"), "none", "a different name that only sounds a bit alike");
  assert.strictEqual(say(greek, "Kerberos"), "suggest Cerberus");
  const norse = find("Name a Norse god or goddess");
  assert.strictEqual(say(norse, "Fenrir"), "none", "a known wrong answer stays wrong");
  assert.strictEqual(say(norse, "Fenrr"), "none", "and so does a misspelling of one");
  assert.strictEqual(say(norse, "Lokee"), "suggest Loki");
  // a choice never lists more than three, the best known first
  PUZZLES.forEach((day) => day.forEach((p) => p.a.forEach((e) => {
    const r = judge(p, e[1].split(" ").pop());
    if (r.kind !== "choose") return;
    assert.ok(r.list.length <= 3);
    for (let k = 1; k < r.list.length; k++) assert.ok(p.a[r.list[k - 1]][0] <= p.a[r.list[k]][0], p.q);
  })));
});

test("did you mean: every listed spelling counts, every known wrong answer stays wrong", () => {
  const { judge, DAYS } = require("../api/_lib/game");
  const bad = [];
  DAYS.forEach((d) => d.prompts.forEach((p) => {
    p.a.forEach((e, i) => e.slice(1).forEach((s) => {
      const r = judge(p, s);
      if (!(r.kind === "hit" && r.i === i) && !(r.kind === "choose" && r.list.includes(i))) bad.push(`${p.q}: "${s}" -> ${r.kind}`);
    }));
    (p.no || []).forEach(([n, , ...more]) => [n].concat(more).forEach((s) => { if (judge(p, s).kind !== "none") bad.push(`${p.q}: no "${s}"`); }));
  }));
  assert.deepStrictEqual(bad, []);
});

test("did you mean: the guess endpoint offers the fix, and only the confirmed name scores", async () => {
  const { DAYS } = require("../api/_lib/game");
  const stats = require("../api/_lib/stats"), guess = require("../api/guess"), misses = require("../api/misses");
  const di = DAYS.findIndex((d) => d.prompts.some((p) => p.q === "Name a Harry Potter character"));
  const date = DAYS[di].date, i = DAYS[di].prompts.findIndex((p) => p.q === "Name a Harry Potter character");
  const RealDate = global.Date, when = RealDate.parse(date + "T12:00:00Z");
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [when])); } static now() { return when; } };
  stats.useStore(fakeStore());
  try {
    const g = async (text) => JSON.parse((await call(guess, "POST", "/api/guess", { date, i, guess: text })).body);
    assert.deepStrictEqual(await g("Dumbldore"), { result: "suggest", answer: "Albus Dumbledore" }, "no tier until confirmed");
    const ok = await g("Albus Dumbledore");
    assert.strictEqual(ok.result, "hit");
    assert.strictEqual(ok.answer, "Albus Dumbledore");
    assert.ok(Number.isInteger(ok.tier));
    // a word several answers share comes back as a short list to pick from
    const { judge } = require("../api/_lib/game");
    const p = DAYS[di].prompts[i];
    const shared = p.a.map((e) => e[1].split(" ").pop()).find((w) => judge(p, w).kind === "choose" && judge(p, w).list.length);
    assert.ok(shared, "this prompt has a shared surname");
    const pick = await g(shared);
    assert.strictEqual(pick.result, "choose");
    assert.deepStrictEqual(pick.answers, judge(p, shared).list.map((n) => p.a[n][1]));
    assert.ok(!("tier" in pick));
    await g("Dumbldore"); await g("Gandalf"); await g("Gandalf");
    const m = JSON.parse((await call(misses, "GET", "/api/misses?date=" + date)).body);
    assert.deepStrictEqual(m.prompts[i].misses, [["gandalf", 2]], "a suggestion is not a miss");
  } finally { global.Date = RealDate; stats.useStore(null); }
});

test("what the player meant: answers said another way are offered back", () => {
  const { judge, DAYS } = require("../api/_lib/game");
  const find = (q) => { for (const d of DAYS) for (const p of d.prompts) if (p.q === q) return p; throw new Error(q); };
  const say = (q, guess) => {
    const p = find(q), r = judge(p, guess);
    if (r.kind === "hit" || r.kind === "suggest") return r.kind + " " + p.a[r.i][1];
    if (r.kind === "choose") return "choose " + r.list.map((i) => p.a[i][1]).join(" | ");
    return "none";
  };
  const cases = [
    // the answer with words around it
    ["Name a book by Roald Dahl", "Matilda by Roald Dahl", "suggest Matilda"],
    ["Name a book by Roald Dahl", "Roald Dahl's The Witches", "suggest The Witches"],
    ["Name a book by Roald Dahl", "i think its the bfg", "suggest The BFG"],
    ["Name a children's picture book", "hungry caterpilar by eric carle", "suggest The Very Hungry Caterpillar"],
    ["Name a Harry Potter character", "Ron from Harry Potter", "suggest Ron Weasley"],
    ["Name a fictional cat, big or small", "Crookshanks, Hermione's cat", "suggest Crookshanks"],
    // the book instead of the character, and the other way round
    ["Name a fictional robot", "Hitchhiker's Guide to the Galaxy", "suggest Marvin"],
    ["Name a fictional bird", "the owl in harry potter", "choose Hedwig | Errol | Pigwidgeon"],
    ["Name a fictional mouse or rat from a book or comic", "Ron's rat", "suggest Scabbers"],
    ["Name a book by Roald Dahl", "Willy Wonka", "suggest Charlie and the Chocolate Factory"],
    ["Name a book by Roald Dahl", "Miss Trunchbull", "suggest Matilda"],
    ["Name a book series for kids or teens", "Katniss", "suggest The Hunger Games"],
    ["Name a book by C. S. Lewis", "Aslan", "choose The Lion, the Witch and the Wardrobe | The Chronicles of Narnia"],
    // what the answer is
    ["Name a character in Charlotte's Web", "the pig", "hit Wilbur"],
    ["Name a character in Winnie-the-Pooh", "mom", "suggest Kanga"],
    ["Name a Batman character", "Batman's butler", "suggest Alfred Pennyworth"],
    ["Name a monster from Greek myth", "three headed dog", "suggest Cerberus"],
    ["Name a Norse god or goddess", "god of thunder", "suggest Thor"],
    ["Name a fictional bird", "Dumbledore's phoenix", "suggest Fawkes"],
    // initials, nicknames, half-typed names
    ["Name a book series for kids or teens", "LOTR", "suggest The Lord of the Rings"],
    ["Name a book by C. S. Lewis", "lww", "suggest The Lion, the Witch and the Wardrobe"],
    ["Name a Harry Potter character", "Nev Longbottom", "suggest Neville Longbottom"],
    ["Name a story or character from the Arabian Nights", "Scheheraz", "suggest Scheherazade"],
  ];
  for (const [q, g, want] of cases) assert.strictEqual(say(q, g), want, `${q}: ${g}`);
  // and what it must not do: a wrong answer stays wrong
  const traps = [
    ["Name one of the five Bennet sisters", "Darcy"],             // a link name alone hands out nothing
    ["Name a fictional bird", "Snoopy"],
    ["Name a book by Stephen King", "Stilgar"],                  // Dune's, not King's "The Dune"
    ["Name a famous poet", "Ezra Jack Keats"],                    // a nickname never makes someone else
    ["Name a book with a color in its title", "Girls Like Girls"], // one shared word of a title is too little
    ["Name a book by Neil Gaiman", "Sam"],                         // a short word isn't initials
    ["Name a fictional teacher", "Ariana Dumbledore"],             // a relative is someone else
    ["Name a fictional vampire", "Mariel"],
    ["Name a monster from Greek myth", "Midas"],
    ["Name one of the twelve Olympian gods", "Pollux"],
    ["Name a story or poem by Edgar Allan Poe", "Allen the Alien"],
  ];
  for (const [q, g] of traps) assert.strictEqual(say(q, g), "none", `${q}: ${g}`);
  // owl from Harry Potter is Hedwig's kind of owl, not Owl from Winnie-the-Pooh
  assert.ok(!say("Name a fictional bird", "owl from harry potter").includes("| Owl") && !say("Name a fictional bird", "owl from harry potter").endsWith(" Owl"));
});

test("about words are well formed", () => {
  const { DAYS } = require("../api/_lib/game");
  const bad = [];
  DAYS.forEach((d) => d.prompts.forEach((p) => {
    if (p.about === undefined) return;
    const where = `${d.date} "${p.q}"`, names = new Set(p.a.map((e) => e[1]));
    if (typeof p.about !== "object" || Array.isArray(p.about)) return bad.push(where + ": about must be an object");
    Object.entries(p.about).forEach(([k, v]) => {
      if (!names.has(k)) bad.push(where + `: about names "${k}", which isn't an answer`);
      if (typeof v !== "string" || !v.trim() || v.length > 120 || /[<>\u0000-\u001f]/.test(v) || v.split("|").length > 2) bad.push(where + `: bad about for "${k}"`);
      else if (!v.split("|")[0].trim()) bad.push(where + `: about for "${k}" needs a word for what it is before any "|"`);
    });
  }));
  assert.deepStrictEqual(bad, []);
});
