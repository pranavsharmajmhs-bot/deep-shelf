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
      const head = `{"q": ${j(p.q)}, "src": ${j(p.src)}` + (p.rule ? `, "rule": ${j(p.rule)}` : "") + (p.people ? `, "people": true` : "") + (p.known ? `, "known": ${j(p.known)}` : "");
      const row = (e) => "        [" + e.map((x) => j(x)).join(", ") + "]";
      let out = `      ${head}, "a": [\n${p.a.map(row).join(",\n")}\n      ]`;
      if (p.from && Object.keys(p.from).length)
        out += `, "from": {\n${Object.entries(p.from).map(([k, v]) => `        ${j(k)}: ${j(v)}`).join(",\n")}\n      }`;
      if (p.no && p.no.length) out += `, "no": [\n${p.no.map(row).join(",\n")}\n      ]`;
      if (p.about && Object.keys(p.about).length)
        out += `, "about": {\n${Object.entries(p.about).map(([k, v]) => `        ${j(k)}: ${j(v)}`).join(",\n")}\n      }`;
      return out + "}";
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
