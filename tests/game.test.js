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
