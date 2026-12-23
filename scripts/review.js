// Builds the daily answer review for one finished day: how our rarity tiers compare with
// what players actually picked, and which wrong guesses need a decision.
// Usage: node scripts/review.js YYYY-MM-DD stats.json misses.json > content/reviews/YYYY-MM-DD.md
//   stats.json  = the body of GET /api/stats?date=YYYY-MM-DD
//   misses.json = the body of GET /api/misses?date=YYYY-MM-DD
// The script only measures and lays things out. The verdict on each wrong guess is a
// judgment, filled in afterwards by whoever runs the review (see PUZZLE_WRITING.md).
const fs = require("fs");
const { DAYS, TIERS, norm, judge, buildIndex, whyNot } = require("../api/_lib/game");

// Share of players who gave an answer -> the tier that share suggests. A rough guide that
// only means something once enough people have played (see MIN_PLAYERS).
const BANDS = [[0.2, 0], [0.08, 1], [0.03, 2], [0.01, 3], [0, 4]];
const MIN_PLAYERS = 30;
const tierFor = (share) => BANDS.find(([min]) => share >= min)[1];

function lev(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}
// The closest accepted spelling, as a hint that a wrong guess may be a misspelling.
function nearest(p, text) {
  let best = null;
  buildIndex(p).exact.forEach((i, k) => {
    const d = lev(text, k);
    if (d <= Math.max(2, Math.floor(k.length / 4)) && (!best || d < best.d)) best = { d, name: p.a[i][1] };
  });
  return best;
}

function build(date, stats, misses) {
  const day = DAYS.find((d) => d.date === date);
  if (!day) throw new Error("No puzzle written for " + date);
  const players = Number(stats && stats.players) || 0;
  const out = [`# Answer review for ${date}`, "", `Players who finished: ${players}.` +
    (players < MIN_PLAYERS ? ` That's under ${MIN_PLAYERS}, so treat the pick shares as weak evidence and don't draw tier lessons from them yet.` : ""), ""];
  day.prompts.forEach((p, i) => {
    out.push(`## ${i + 1}. ${p.q}`, "");
    if (p.rule) out.push(`Rule: ${p.rule}`, "");
    // what players picked, against the tier we gave each answer
    const picks = (stats && stats.picks && stats.picks[i]) || {};
    const rows = p.a.map((e) => ({ name: e[1], tier: e[0], n: picks[e[1]] || 0 }))
      .filter((r) => r.n > 0 || r.tier === 0).sort((a, b) => b.n - a.n || a.tier - b.tier);
    if (players) {
      // the share of finishers who got any answer in: the measure of whether a prompt was fair
      const landed = Math.min(players, Object.values(picks).reduce((sum, n) => sum + (Number(n) || 0), 0));
      out.push(`Landed an answer: ${landed} of ${players} players (${Math.round((landed / players) * 100)}%).`, "");
      out.push("### Our tiers against real picks", "", "| Answer | Our tier | Picked by | Picks suggest | Gap |", "|---|---|---|---|---|");
      rows.forEach((r) => {
        const share = r.n / players, s = tierFor(share), gap = r.tier - s;
        out.push(`| ${r.name} | ${TIERS[r.tier].name} | ${r.n} (${Math.round(share * 100)}%) | ${TIERS[s].name} | ${gap === 0 ? "" : (gap > 0 ? "we rated it rarer by " : "we rated it more common by ") + Math.abs(gap)} |`);
      });
      out.push("");
    }
    // wrong guesses, with hints; the verdict columns are left for the reviewer
    const list = (misses && misses.prompts && misses.prompts[i] && misses.prompts[i].misses) || [];
    out.push("### Wrong guesses typed by 2 or more players", "");
    if (!list.length) { out.push("None.", ""); return; }
    out.push("| Guess | Times | Hint | Verdict | Reason | Evidence | Action |", "|---|---|---|---|---|---|---|");
    list.forEach(([text, n]) => {
      const now = judge(p, text), known = whyNot(p, text), near = nearest(p, norm(text));
      const hint = now.kind === "hit" ? `already accepted now as "${p.a[now.i][1]}"`
        : now.kind === "suggest" ? `the game now offers "${p.a[now.i][1]}" for the player to confirm`
        : now.kind === "choose" && now.list.length ? `the game now lets the player pick: ${now.list.map((n) => `"${p.a[n][1]}"`).join(", ")}`
        : known ? `known near-miss: ${known}` : near ? `close to "${near.name}"` : "";
      out.push(`| ${text} | ${n} | ${hint} |  |  |  |  |`);
    });
    out.push("");
  });
  out.push("## Verdicts", "", "Use exactly one per guess: correct-missing, other-spelling, outside-rule, wrong, junk, unsure.", "",
    "## Lessons", "", "- (patterns worth remembering for future prompts, or \"none\")", "", "## Needs Pranav", "", "- (anything marked unsure, or \"nothing\")", "");
  return out.join("\n");
}

if (require.main === module) {
  const [date, statsFile, missesFile] = process.argv.slice(2);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !statsFile || !missesFile) {
    console.error("Usage: node scripts/review.js YYYY-MM-DD stats.json misses.json");
    process.exit(2);
  }
  const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  process.stdout.write(build(date, read(statsFile), read(missesFile)));
}
module.exports = { build, tierFor };
