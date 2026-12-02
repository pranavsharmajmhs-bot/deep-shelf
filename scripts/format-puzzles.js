// Rewrites api/_lib/puzzles.json in the house style: one answer per line, so diffs stay
// readable and a new day can be appended by hand or by the scheduled puzzle task.
// Usage: node scripts/format-puzzles.js
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "api", "_lib", "puzzles.json");

function format(days) {
  const j = JSON.stringify;
  const out = days.map((d) => {
    const prompts = d.prompts.map((p) => {
      const head = `{"q": ${j(p.q)}, "src": ${j(p.src)}` + (p.people ? `, "people": true` : "");
      const answers = p.a.map((e) => "        [" + e.map((x) => j(x)).join(", ") + "]").join(",\n");
      return `      ${head}, "a": [\n${answers}\n      ]}`;
    }).join(",\n");
    return `  {"date": ${j(d.date)}, "prompts": [\n${prompts}\n  ]}`;
  }).join(",\n");
  return "[\n" + out + "\n]\n";
}

if (require.main === module) {
  const days = JSON.parse(fs.readFileSync(file, "utf8"));
  days.sort((a, b) => (a.date < b.date ? -1 : 1));
  fs.writeFileSync(file, format(days));
  console.log(`Formatted ${days.length} days, ${days[0].date} to ${days[days.length - 1].date}`);
}
module.exports = { format };
