// Adds answers to prompts that already exist, without touching the answers already there.
// Usage: node scripts/add-answers.js more.json
// more.json maps a date to prompts (by their exact question) to new answer rows:
//   {"2026-12-03": {"Name a Harry Potter character": [[4, "Dirk Cresswell", "cresswell"]]}}
// A row the matcher already accepts (or that fits several answers) is skipped as a
// likely duplicate; start its name with "+" to add it anyway. Start it with "=" and the
// exact name of an existing answer to give that answer more spellings instead:
//   [0, "=Winnie-the-Pooh", "edward bear"]   (the tier is ignored)
// A row can end with {"from": "where it comes from"} to give it a source on the results page
// (themed prompts keep one for every answer):
//   [4, "Fat Freddy's Cat", {"from": "The Fabulous Furry Freak Brothers"}]
// Spellings that already belong to another answer are dropped. Run npm test afterwards.
const fs = require("fs");
const path = require("path");
const { format } = require("./format-puzzles");
const file = path.join(__dirname, "..", "api", "_lib", "puzzles.json");

const src = process.argv[2];
if (!src) { console.error("Usage: node scripts/add-answers.js more.json"); process.exit(2); }
const days = JSON.parse(fs.readFileSync(file, "utf8"));
const more = JSON.parse(fs.readFileSync(src, "utf8"));
const { match, norm, buildIndex } = require("../api/_lib/game");

let added = 0, skipped = 0, failed = false;
for (const [date, prompts] of Object.entries(more)) {
  const day = days.find((d) => d.date === date);
  if (!day) { console.error(`No day dated ${date}`); failed = true; continue; }
  for (const [q, rows] of Object.entries(prompts)) {
    const at = day.prompts.findIndex((x) => x.q === q);
    if (at < 0) { console.error(`${date}: no prompt "${q}"`); failed = true; continue; }
    for (const raw of rows) {
      const p = day.prompts[at];
      const last = raw[raw.length - 1];
      const src = last && typeof last === "object" && !Array.isArray(last) ? last.from : undefined;
      const row = src === undefined && !(last && typeof last === "object") ? raw : raw.slice(0, -1);
      if (src !== undefined && (typeof src !== "string" || !src.trim() || src.length > 60)) { console.error(`${date} "${q}": bad source in ${JSON.stringify(raw)}`); failed = true; continue; }
      const [tier, rawName, ...alts] = row;
      if (typeof rawName === "string" && rawName.startsWith("=")) {
        const ai = p.a.findIndex((x) => x[1] === rawName.slice(1));
        if (ai < 0) { console.error(`${date} "${q}": no answer named "${rawName.slice(1)}"`); failed = true; continue; }
        const idx = buildIndex(p);
        const more = alts.filter((s, n) => {
          const k = norm(s);
          if (!k || alts.findIndex((o) => norm(o) === k) !== n) return false;
          if (!idx.exact.has(k)) return true;
          if (idx.exact.get(k) !== ai) console.log(`drop  ${q}: spelling "${s}" already means "${p.a[idx.exact.get(k)][1]}"`);
          return false;
        });
        if (more.length) { day.prompts[at] = { ...p, a: p.a.map((x, j) => (j === ai ? [...x, ...more] : x)) }; added++; }
        continue;
      }
      const force = rawName.startsWith("+");
      const name = force ? rawName.slice(1) : rawName;
      if (!Number.isInteger(tier) || tier < 0 || tier > 4 || !name) { console.error(`${date} "${q}": bad row ${JSON.stringify(row)}`); failed = true; continue; }
      const r = match(p, name);
      if (!force && r !== -1) { console.log(`skip  ${q}: "${name}" (already ${r >= 0 ? `"${p.a[r][1]}"` : "ambiguous"})`); skipped++; continue; }
      const idx = buildIndex(p);
      const keep = [name, ...alts].filter((s, n, all) => {
        const k = norm(s);
        if (!k || all.findIndex((o) => norm(o) === k) !== n) return false;
        if (idx.exact.has(k)) { console.log(`drop  ${q}: spelling "${s}" already means "${p.a[idx.exact.get(k)][1]}"`); return false; }
        return true;
      });
      if (!keep.length || norm(keep[0]) !== norm(name)) { console.log(`skip  ${q}: "${name}" (its name is taken)`); skipped++; continue; }
      // a fresh object, so the matcher's cached index sees the new answer next time round
      day.prompts[at] = { ...p, a: [...p.a, [tier, ...keep]] };
      if (src !== undefined || p.from) {
        day.prompts[at].from = { ...(p.from || {}) };
        if (src !== undefined) day.prompts[at].from[name] = src.trim();
        else console.log(`note  ${q}: "${name}" has no source`);
      }
      added++;
    }
  }
}
if (failed) { console.error("Nothing written."); process.exit(1); }
fs.writeFileSync(file, format(days));
console.log(`Added ${added} answer(s) or spelling sets, skipped ${skipped}. Next: npm test`);
