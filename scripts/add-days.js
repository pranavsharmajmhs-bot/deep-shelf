// Appends new days to api/_lib/puzzles.json, dated right after the last written day,
// then reformats the file. Run npm test afterwards.
// Usage: node scripts/add-days.js new-days.json
// new-days.json is a list of days. Each day is a list of 5 prompts (or {date, prompts}).
const fs = require("fs");
const path = require("path");
const { format } = require("./format-puzzles");
const file = path.join(__dirname, "..", "api", "_lib", "puzzles.json");
const DAY = 86400000;

const src = process.argv[2];
if (!src) { console.error("Usage: node scripts/add-days.js new-days.json"); process.exit(2); }
const days = JSON.parse(fs.readFileSync(file, "utf8"));
const add = JSON.parse(fs.readFileSync(src, "utf8"));
if (!Array.isArray(add) || !add.length) { console.error("Expected a non-empty list of days"); process.exit(2); }

let t = Date.parse(days[days.length - 1].date);
for (const d of add) {
  t += DAY;
  const date = new Date(t).toISOString().slice(0, 10);
  const prompts = Array.isArray(d) ? d : d.prompts;
  if (!Array.isArray(d) && d.date && d.date !== date) { console.error(`Day dated ${d.date} should be ${date}`); process.exit(1); }
  if (!Array.isArray(prompts) || prompts.length !== 5) { console.error(`${date}: need exactly 5 prompts`); process.exit(1); }
  days.push({ date, prompts });
}
fs.writeFileSync(file, format(days));
console.log(`Added ${add.length} day(s). Puzzles now run through ${days[days.length - 1].date}. Next: npm test`);
