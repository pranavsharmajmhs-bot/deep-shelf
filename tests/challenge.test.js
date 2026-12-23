const test = require("node:test");
const assert = require("node:assert");
const C = require("../public/challenge");

test("a challenge link carries the shelf number and one character per prompt", () => {
  const code = C.encode(23, [{ tier: null }, { tier: 1 }, { tier: 0 }, { tier: null }, { tier: 4 }]);
  assert.strictEqual(code, "23-x10x4");
  assert.deepStrictEqual(C.decode(code), { n: 23, t: "x10x4", shelves: 14 });
  assert.strictEqual(C.decode("1-44444").shelves, 50);
  assert.strictEqual(C.decode("1-xxxxx").shelves, 0);
});

test("junk links are ignored", () => {
  for (const bad of [null, undefined, "", "23", "0-xxxxx", "23-5xxxx", "23-xxxx", "23-xxxxxx", "-1-xxxxx", "23-x10x4<b>", {}]) assert.strictEqual(C.decode(bad), null, String(bad));
});

test("friends are kept for the day, once each, and never include your own link", () => {
  let s = C.remember(null, "2026-12-23", "23-11111", null);
  assert.deepStrictEqual([s.list, s.added], [["23-11111"], true]);
  s = C.remember(s, "2026-12-23", "23-11111", null); // a reload
  assert.deepStrictEqual([s.list, s.added], [["23-11111"], false]);
  s = C.remember(s, "2026-12-23", "23-22222", "23-22222"); // tapping your own link
  assert.strictEqual(s.list.length, 1);
  s = C.remember(s, "2026-12-23", "22-33333", null); // a friend's result from yesterday still counts
  assert.deepStrictEqual(s.list, ["22-33333", "23-11111"]);
  s = C.remember(s, "2026-12-24", "23-11111", null); // the same link in an old tab, a day later
  assert.deepStrictEqual([s.list, s.added], [[], false]);
  s = C.remember(s, "2026-12-24", "23-11111", null); // and on the next reload
  assert.deepStrictEqual(s.list, []);
  assert.deepStrictEqual(C.remember({ list: "x" }, "2026-12-24", "bad", null).list, []);
  let many = null;
  for (let i = 0; i < 9; i++) many = C.remember(many, "2026-12-23", `${i + 1}-00000`, null);
  assert.strictEqual(many.list.length, 5);
});

test("the verdict says who went deeper", () => {
  const f = (...n) => n.map((shelves) => ({ shelves }));
  assert.strictEqual(C.verdict(12, f(8)), "You won by 4 shelves");
  assert.strictEqual(C.verdict(8, f(9)), "Your friend won by 1 shelf");
  assert.strictEqual(C.verdict(8, f(8)), "Dead even");
  assert.strictEqual(C.verdict(20, f(8, 15)), "You're the deepest by 5 shelves");
  assert.strictEqual(C.verdict(10, f(8, 15)), "The deepest friend beat you by 5 shelves");
});
