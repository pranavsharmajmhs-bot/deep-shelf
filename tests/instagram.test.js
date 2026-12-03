const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { plan, QUEUE, MAX_PER_RUN } = require("../api/_lib/instagram");

// JPEG width/height from its first SOF marker.
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

test("every queued Instagram post is valid", () => {
  const ids = new Set();
  for (const p of QUEUE) {
    assert.ok(/^[a-z0-9-]+$/.test(p.id), "id " + p.id);
    assert.ok(!ids.has(p.id), "duplicate id " + p.id);
    ids.add(p.id);
    assert.ok(!Number.isNaN(Date.parse(p.at)), p.id + " at");
    if (p.until !== null) assert.ok(Date.parse(p.until) > Date.parse(p.at), p.id + " until must be after at");
    assert.ok(/^ig\/[a-z0-9-]+\.jpg$/.test(p.image), p.id + " image path");
    const file = path.join(__dirname, "..", "public", p.image);
    assert.ok(fs.existsSync(file), p.id + " image is missing");
    const buf = fs.readFileSync(file);
    assert.ok(buf.length < 8 * 1024 * 1024, p.id + " image over 8 MB");
    const size = jpegSize(buf);
    assert.ok(size, p.id + " image is not a JPEG");
    const ratio = size.w / size.h;
    assert.ok(ratio >= 0.8 - 1e-9 && ratio <= 1.91, p.id + " aspect ratio outside 4:5 to 1.91:1");
    assert.ok(size.w >= 320 && size.w <= 1440, p.id + " width");
    assert.ok(typeof p.caption === "string" && p.caption.length > 0 && p.caption.length <= 2200, p.id + " caption length");
    assert.ok((p.caption.match(/#\w+/g) || []).length <= 30, p.id + " too many hashtags");
  }
});

test("publish plan: due posts in time order, late ones skipped, posted ones left alone", () => {
  const q = [
    { id: "b", at: "2026-12-04T13:00:00Z", until: "2026-12-04T23:00:00Z" },
    { id: "a", at: "2026-12-03T22:00:00Z", until: "2026-12-04T12:00:00Z" },
    { id: "c", at: "2026-12-04T22:00:00Z", until: null },
    { id: "s", at: "2026-12-01T00:00:00Z", until: null },
    { id: "done", at: "2026-12-04T13:00:00Z", until: null },
  ];
  const r = plan(q, new Date("2026-12-04T13:20:00Z"), new Set(["done"]));
  assert.deepStrictEqual(r.due.map((p) => p.id), ["s", "b"]);
  assert.deepStrictEqual(r.missed.map((p) => p.id), ["a"]);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: "x" + i, at: "2026-12-01T00:00:00Z", until: null }));
  assert.strictEqual(plan(many, new Date("2026-12-02T00:00:00Z"), new Set()).due.length, MAX_PER_RUN);
});
