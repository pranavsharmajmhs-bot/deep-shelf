// Renders Instagram post images and captions for Deep Shelf.
//
//   node social/render-posts.js <out-dir> starter            profile picture + the 3-post intro grid
//   node social/render-posts.js <out-dir> week YYYY-MM-DD     7 days of posts starting that date
//
// Each day gets two images: a teaser for one of that day's prompts (post it in the morning,
// to the feed or a story) and the answers to yesterday's teaser prompt (feed). Sundays also
// get a passage card. Write the output outside the repo; the images are not committed. Captions go in captions.md next to the images. Needs Playwright.
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const PUZZLES = JSON.parse(fs.readFileSync(path.join(ROOT, "api/_lib/puzzles.json"), "utf8"));
const BY_DATE = new Map(PUZZLES.map((d) => [d.date, d]));
const PASSAGES = (() => {
  const src = fs.readFileSync(path.join(ROOT, "public/passages.js"), "utf8");
  return JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1));
})();
const START = Date.UTC(2026, 11, 1);
const DAY = 86400000;
const SITE = "deepshelf-game.vercel.app";
const HANDLE = "@playdeepshelf";
const TAGS = "#deepshelf #bookstagram #booklover #bookgame #dailygame #trivia #readersofinstagram #booknerd";

const numberOf = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - START) / DAY) + 1;
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const weekday = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
// The teaser rotates through the five slots so every kind of prompt gets a turn.
const slotFor = (iso) => (numberOf(iso) * 2) % 5;
const tidy = (s) => s.replace(/--/g, "—").replace(/\.\.\.\.?/g, "…").replace(/_([^_]+)_/g, "$1");

function tiersOf(prompt, per = 3) {
  return [0, 1, 2, 3, 4].map((t) => {
    const names = prompt.a.filter((e) => e[0] === t).map((e) => e[1]);
    return names.length ? names.slice(0, per) : ["(nobody yet)"];
  });
}

let shots = 0;
async function shoot(page, data, file) {
  const url = "file://" + path.join(__dirname, "template.html") + "?n=" + (++shots) + "#" + encodeURIComponent(JSON.stringify(data));
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  await page.waitForTimeout(150);
  const square = data.kind === "avatar";
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1080, height: square ? 1080 : 1350 } });
}

async function main() {
  const [out, mode, from] = process.argv.slice(2);
  if (!out || !["starter", "week"].includes(mode) || (mode === "week" && !/^\d{4}-\d{2}-\d{2}$/.test(from || ""))) {
    console.error("usage: node social/render-posts.js <out-dir> starter | week YYYY-MM-DD");
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  const md = [];

  if (mode === "starter") {
    const ex = BY_DATE.get("2026-12-03").prompts[3]; // "Name a monster from Greek myth", a day that is already over
    await shoot(page, { kind: "avatar", seed: 3 }, path.join(out, "profile-picture.png"));
    await shoot(page, { kind: "intro", seed: 11 }, path.join(out, "1-intro.png"));
    await shoot(page, { kind: "how", seed: 12, q: ex.q, tiers: tiersOf(ex, 2) }, path.join(out, "2-how-it-works.png"));
    await shoot(page, { kind: "cta", seed: 13 }, path.join(out, "3-play.png"));
    md.push(`# Deep Shelf: starter posts`, ``,
      `Post these three as separate posts, in this order (3, then 2, then 1 last), so the intro sits top-left of your grid. Or post them together as one carousel in order 1, 2, 3.`, ``,
      `## profile-picture.png`, `Your profile picture.`, ``,
      `## 1-intro.png (post last)`, "```", `Meet Deep Shelf: a daily game for people who read.`, ``,
      `Every day there are 5 prompts, like "Name a monster from Greek myth." You get 20 seconds each. Any right answer counts, but the rarer it is, the better the copy you earn, from Paperback all the way to First Edition.`, ``,
      `Free, no app, no sign-up. Link in bio.`, ``, TAGS, "```", ``,
      `## 2-how-it-works.png`, "```", `Everyone says Medusa. Who says Empusa?`, ``,
      `Every correct answer counts in Deep Shelf, but common answers get you a Paperback and the deep cuts get you a First Edition. Your score is how many shelves deep you sink.`, ``,
      `What is the rarest Greek monster you can name? Comments are open.`, ``, TAGS, "```", ``,
      `## 3-play.png (post first)`, "```", `A new shelf of prompts every day. Play in your browser: ${SITE}`, ``,
      `Share your result and tag ${HANDLE}.`, ``, TAGS, "```", ``);
  } else {
    md.push(`# Deep Shelf posts: week of ${weekday(from)}`, ``,
      `Each day: post the **prompt** in the morning (feed or story) and the **answers** in the evening. Times are suggestions.`, ``);
    for (let i = 0; i < 7; i++) {
      const iso = addDays(from, i), d = BY_DATE.get(iso), y = BY_DATE.get(addDays(iso, -1));
      md.push(`## ${weekday(iso)} (No. ${numberOf(iso)})`, ``);
      if (!d) { md.push(`No puzzle written for this day yet, so no posts.`, ``); continue; }
      const s = slotFor(iso), p = d.prompts[s];
      const pf = `${iso}-1-prompt.png`;
      await shoot(page, { kind: "prompt", seed: numberOf(iso), number: numberOf(iso), slot: s + 1, q: p.q, common: p.a.find((e) => e[0] === 0)[1] }, path.join(out, pf));
      md.push(`**Morning: ${pf}**`, "```", `Today's shelf, prompt ${s + 1}: ${p.q}.`, ``,
        `20 seconds. Everyone says ${p.a.find((e) => e[0] === 0)[1]}. What's your deep cut? Play at ${SITE} (link in bio) and drop your answer in the comments after you've played.`, ``, TAGS, "```", ``);
      if (y && y.prompts[slotFor(addDays(iso, -1))]) {
        const yp = y.prompts[slotFor(addDays(iso, -1))];
        const rf = `${iso}-2-answers.png`;
        await shoot(page, { kind: "reveal", seed: numberOf(iso) + 50, number: numberOf(iso) - 1, q: yp.q, tiers: tiersOf(yp) }, path.join(out, rf));
        md.push(`**Evening: ${rf}**`, "```", `Yesterday's answers: ${yp.q}.`, ``,
          `From Paperback (everyone said it) to First Edition (almost nobody did). Did you go deep? There are ${yp.a.length} accepted answers in all.`, ``,
          `New shelf every day: ${SITE}`, ``, TAGS, "```", ``);
      }
      if (new Date(iso + "T00:00:00Z").getUTCDay() === 0) {
        const ps = PASSAGES[(numberOf(iso) - 1) % PASSAGES.length];
        const qf = `${iso}-3-passage.png`;
        await shoot(page, { kind: "passage", seed: numberOf(iso) + 90, text: tidy(ps.text), author: ps.author, book: ps.book, year: ps.year }, path.join(out, qf));
        md.push(`**Sunday extra: ${qf}**`, "```", `From the stacks: ${ps.author}, ${ps.book} (${ps.year}).`, ``, ps.note, ``,
          `Every day, finishing the shelf unlocks a passage from a classic book.`, ``, TAGS, "```", ``);
      }
    }
  }
  fs.writeFileSync(path.join(out, "captions.md"), md.join("\n"));
  await browser.close();
  console.log("wrote", fs.readdirSync(out).length, "files to", out);
}
main().catch((e) => { console.error(e); process.exit(1); });
