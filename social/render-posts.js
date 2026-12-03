// Renders Instagram post images and captions for Deep Shelf.
//
//   node social/render-posts.js <out-dir> starter [--queue]            profile picture + the 3-post intro grid
//   node social/render-posts.js <out-dir> week YYYY-MM-DD [--queue]     7 days of posts starting that date
//
// Each day gets two posts: a teaser for one of that day's prompts (morning) and the answers to
// yesterday's teaser prompt (evening). Sundays also get a passage card (midday). Images and a
// captions.md for reviewing them go to <out-dir>, outside the repo.
//
// --queue also schedules the posts for auto-posting: it writes each image as a JPEG to
// public/ig/ (Instagram fetches it from the live site) and adds the post to
// api/_lib/ig-queue.json. Whatever is in the queue on main is approved and gets posted by
// api/cron/ig-publish.js, so add posts on a branch and merge it once Pranav approves them.
// Needs Playwright.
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
async function shoot(page, data, file, type = "png") {
  const url = "file://" + path.join(__dirname, "template.html") + "?n=" + (++shots) + "#" + encodeURIComponent(JSON.stringify(data));
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  await page.waitForTimeout(150);
  const square = data.kind === "avatar";
  await page.screenshot({ path: file, type, ...(type === "jpeg" ? { quality: 90 } : {}), clip: { x: 0, y: 0, width: 1080, height: square ? 1080 : 1350 } });
}

// When each kind of post goes out (UTC). The publish cron runs at 13, 17 and 22 UTC
// (8 AM, noon and 5 PM in New York) and posts whatever is due. A post that is still
// unposted at its "until" time is skipped, so a late prompt teaser never goes up a day late.
const at = (iso, hh) => iso + "T" + String(hh).padStart(2, "0") + ":00:00Z";
const SLOTS = {
  prompt: (iso) => ({ at: at(iso, 13), until: at(iso, 23) }),
  passage: (iso) => ({ at: at(iso, 17), until: at(addDays(iso, 1), 12) }),
  answers: (iso) => ({ at: at(iso, 22), until: at(addDays(iso, 1), 12) }),
};
const QUEUE = path.join(ROOT, "api/_lib/ig-queue.json");
const IG_DIR = path.join(ROOT, "public/ig");

async function main() {
  const args = process.argv.slice(2);
  const queue = args.includes("--queue");
  const [out, mode, from] = args.filter((a) => a !== "--queue");
  if (!out || !["starter", "week"].includes(mode) || (mode === "week" && !/^\d{4}-\d{2}-\d{2}$/.test(from || ""))) {
    console.error("usage: node social/render-posts.js <out-dir> starter | week YYYY-MM-DD [--queue]");
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  const posts = []; // {id, title, data, caption, at?, until?}
  const md = [];

  if (mode === "starter") {
    const ex = BY_DATE.get("2026-12-03").prompts[3]; // "Name a monster from Greek myth", a day that is already over
    await shoot(page, { kind: "avatar", seed: 3 }, path.join(out, "profile-picture.png"));
    md.push(`# Deep Shelf: starter posts`, ``, `profile-picture.png is the profile picture. The posts go up in the order 3, 2, 1, so the intro ends up first on the grid.`, ``);
    // Posted in this order, one after another in the next publish run.
    posts.push({ id: "starter-3-play", title: "3-play (goes up first)", data: { kind: "cta", seed: 13 }, caption: [
      `A new shelf of prompts every day. Play in your browser: ${SITE}`, ``, `Share your result and tag ${HANDLE}.`, ``, TAGS] });
    posts.push({ id: "starter-2-how-it-works", title: "2-how-it-works", data: { kind: "how", seed: 12, q: ex.q, tiers: tiersOf(ex, 2) }, caption: [
      `Everyone says Medusa. Who says Empusa?`, ``,
      `Every correct answer counts in Deep Shelf, but common answers get you a Paperback and the deep cuts get you a First Edition. Your score is how many shelves deep you sink.`, ``,
      `What is the rarest Greek monster you can name? Comments are open.`, ``, TAGS] });
    posts.push({ id: "starter-1-intro", title: "1-intro (goes up last)", data: { kind: "intro", seed: 11 }, caption: [
      `Meet Deep Shelf: a daily game for people who read.`, ``,
      `Every day there are 5 prompts, like "Name a monster from Greek myth." You get 20 seconds each. Any right answer counts, but the rarer it is, the better the copy you earn, from Paperback all the way to First Edition.`, ``,
      `Free, no app, no sign-up. Link in bio.`, ``, TAGS] });
  } else {
    md.push(`# Deep Shelf posts: week of ${weekday(from)}`, ``,
      `Each day: the **prompt** goes up in the morning (about 8 AM New York time) and the **answers** in the evening (about 5 PM). Sundays add a **passage** around noon.`, ``);
    for (let i = 0; i < 7; i++) {
      const iso = addDays(from, i), d = BY_DATE.get(iso), y = BY_DATE.get(addDays(iso, -1));
      if (!d) { md.push(`## ${weekday(iso)}`, ``, `No puzzle written for this day yet, so no posts.`, ``); continue; }
      const s = slotFor(iso), p = d.prompts[s], common = p.a.find((e) => e[0] === 0)[1];
      posts.push({ id: `${iso}-1-prompt`, title: `${weekday(iso)}, morning: prompt`, ...SLOTS.prompt(iso),
        data: { kind: "prompt", seed: numberOf(iso), number: numberOf(iso), slot: s + 1, q: p.q, common }, caption: [
        `Today's shelf, prompt ${s + 1}: ${p.q}.`, ``,
        `20 seconds. Everyone says ${common}. What's your deep cut? Play at ${SITE} (link in bio) and drop your answer in the comments after you've played.`, ``, TAGS] });
      if (new Date(iso + "T00:00:00Z").getUTCDay() === 0) {
        const ps = PASSAGES[(numberOf(iso) - 1) % PASSAGES.length];
        posts.push({ id: `${iso}-3-passage`, title: `${weekday(iso)}, midday: passage`, ...SLOTS.passage(iso),
          data: { kind: "passage", seed: numberOf(iso) + 90, text: tidy(ps.text), author: ps.author, book: ps.book, year: ps.year }, caption: [
          `From the stacks: ${ps.author}, ${ps.book} (${ps.year}).`, ``, ps.note, ``,
          `Every day, finishing the shelf unlocks a passage from a classic book.`, ``, TAGS] });
      }
      if (y && y.prompts[slotFor(addDays(iso, -1))]) {
        const yp = y.prompts[slotFor(addDays(iso, -1))];
        posts.push({ id: `${iso}-2-answers`, title: `${weekday(iso)}, evening: yesterday's answers`, ...SLOTS.answers(iso),
          data: { kind: "reveal", seed: numberOf(iso) + 50, number: numberOf(iso) - 1, q: yp.q, tiers: tiersOf(yp) }, caption: [
          `Yesterday's answers: ${yp.q}.`, ``,
          `From Paperback (everyone said it) to First Edition (almost nobody did). Did you go deep? There are ${yp.a.length} accepted answers in all.`, ``,
          `New shelf every day: ${SITE}`, ``, TAGS] });
      }
    }
  }

  for (const p of posts) {
    p.caption = p.caption.join("\n");
    await shoot(page, p.data, path.join(out, p.id + ".png"));
    md.push(`## ${p.id}.png`, p.title, "```", p.caption, "```", ``);
    if (queue) {
      fs.mkdirSync(IG_DIR, { recursive: true });
      await shoot(page, p.data, path.join(IG_DIR, p.id + ".jpg"), "jpeg");
    }
  }
  fs.writeFileSync(path.join(out, "captions.md"), md.join("\n"));
  await browser.close();

  if (queue) {
    const q = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
    const now = new Date().toISOString();
    for (const p of posts) {
      const item = { id: p.id, image: `ig/${p.id}.jpg`, caption: p.caption, at: p.at || now, until: p.until || null };
      const i = q.findIndex((e) => e.id === p.id);
      if (i >= 0) q[i] = item; else q.push(item);
    }
    q.sort((a, b) => a.at.localeCompare(b.at));
    fs.writeFileSync(QUEUE, JSON.stringify(q, null, 1) + "\n");
    console.log("queued", posts.length, "posts; the queue now holds", q.length);
  }
  console.log("wrote", fs.readdirSync(out).length, "files to", out);
}
main().catch((e) => { console.error(e); process.exit(1); });
