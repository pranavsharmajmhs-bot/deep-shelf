// Shows how far ahead the puzzles are written and lists recent prompts, so whoever writes
// the next batch (a person or the scheduled puzzle task) knows which dates to fill and
// which prompts not to repeat.
// Usage: node scripts/puzzle-status.js [daysAheadWanted=14]
// Exits with code 1 when fewer than daysAheadWanted days are written past today (UTC).
const { DAYS } = require("../api/_lib/game");
const want = Number(process.argv[2] || 14);
const DAY = 86400000;
const today = new Date().toISOString().slice(0, 10);
const last = DAYS[DAYS.length - 1].date;
const ahead = Math.round((Date.parse(last) - Date.parse(today)) / DAY);

console.log(`Today (UTC): ${today}`);
console.log(`Puzzles written: ${DAYS.length} days, ${DAYS[0].date} to ${last} (${ahead} days past today)`);

const recent = DAYS.slice(-90).flatMap((d) => d.prompts.map((p) => `${d.date}  ${p.q}`));
console.log(`\nPrompts from the last ${Math.min(90, DAYS.length)} written days (don't repeat these):`);
console.log(recent.join("\n"));

if (ahead < want) {
  const need = [];
  for (let t = Date.parse(last) + DAY; need.length < want - ahead; t += DAY) need.push(new Date(t).toISOString().slice(0, 10));
  console.log(`\nBehind: write ${need.length} more day(s): ${need.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`\nOK: at least ${want} days are ready.`);
}
