# Deep Shelf

A daily literature game. Every day there are five prompts, like *Name a fictional detective*, with 20 seconds each. Any correct answer counts, but the rarer your answer, the better the copy you earn and the deeper you sink into a pixel-art library. Finish the day to unlock a passage from a classic book.

| Tier | Points |
|---|---|
| Paperback (the answer everyone gives) | 10 |
| Library Copy | 25 |
| Hardcover | 50 |
| Signed Copy | 75 |
| First Edition (almost nobody says this) | 100 |

Your score is shown as *shelves deep* (10 points per shelf), with a shareable emoji result.

## How it's built

- `public/` is the whole front end: plain HTML, CSS and JavaScript with no framework and no image files (apart from the link preview and home-screen icons). The library scene is drawn on a small canvas and scaled up with crisp pixels, and the book icons are pixel sprites turned into inline SVG (`scene.js`). The stacks get older as you sink: today's paperbacks, then 1800s leather, chained 1500s books, a 1100s monastery, scrolls from 200 BC and clay tablets from 650 BC (`ERAS` in `scene.js`). The bookworm mascot lives on those shelves: it inches along the planks, climbs the ladder, reads, naps when nobody's playing, follows your pointer with its eyes and reacts to every answer (`updateWorm` in `scene.js`). Game flow is in `app.js`.
- Friend challenges (`challenge.js`): the shared link is `/?vs=23-x10x2`, the shelf number and one character per prompt (tier 0-4, or `x`), with no name, id or answers in it and nothing stored on the server. The friend sees the score to beat, how each prompt went, and a side-by-side on the results page. Up to five friends' links opened on one day line up together.
- The results page also shows the streak, the last seven days, one topic from tomorrow (`next` in `/api/today`) and a daily calendar reminder (`reminder.ics`, or Google Calendar on Android). When time runs out, whatever is in the answer box is checked, and a single "did you mean" is accepted.
- `api/` holds small serverless functions on Vercel:
  - `GET /api/today?date=YYYY-MM-DD` returns that day's prompts, without answers.
  - `POST /api/guess` checks one answer and returns its rarity tier. A guess that only looks like a right answer (a typo, a number in words, swapped word order, part of a title) comes back as a "did you mean" suggestion with no tier; the player presses Go again to send the real name. A guess that fits a few answers comes back as a short list to pick from. When no spelling fits, the game reads what the player meant (all from the puzzle data, no AI call per guess): the answer with words around it ("Matilda by Roald Dahl", "Hedwig from Harry Potter", "I think it's the BFG"), the book instead of its character ("Wild Robot" for Roz) or a character instead of its book on a books day ("Willy Wonka"), a description from the prompt's `about` words ("the pig" for Wilbur, "god of thunder" for Thor), initials ("LOTR"), nicknames ("Nev Longbottom") and half-typed long names ("Scheheraz"). These only ever come back as a suggestion the player confirms.
  - `GET /api/reveal` shows a few of the rarest and most common answers after a prompt ends.
  - `GET /api/answers?date=YYYY-MM-DD` lists every answer and its tier for the results page (display names only, never the other accepted spellings).
  - `POST /api/finish` counts a finished game (the server re-checks every answer) and `GET /api/stats` returns the day's player count, how deep everyone went, and how many picked each answer. These use an Upstash for Redis store connected in Vercel (the `KV_REST_API_URL` and `KV_REST_API_TOKEN` variables); without it they answer 503 and the page hides the counts.
  - `GET /api/misses?date=YYYY-MM-DD` lists each prompt's most common wrong guesses (only ones typed at least twice), so correct answers missing from a list can be added. Guesses are stored as cleaned-up text only, with nothing about who typed them, and kept 120 days.
  - `POST /api/stats` counts page loads, visitors (new or returning), where they came from (referrer, `utm_source` or `?src=`), mobile or desktop, country, which app's browser they used, game starts, share clicks and whether each one worked, and friend challenges opened and finished; `/api/guess` also counts hits and misses. Only counts are kept, using the same random browser id as `/api/finish`; no cookies or third-party trackers. See `api/_lib/analytics.js`.
  - `GET /api/cron/daily-stats` (Vercel Cron, 11:10 UTC) saves yesterday's numbers, site plus Instagram followers and each post's likes and comments (and TikTok and YouTube counts when their public pages show them), as a snapshot kept about a year. `GET /api/cron/daily-stats?days=7` (no secret needed) returns the recent snapshots, today so far, and how many first-time visitors came back 1, 3, 7 and 30 days later; a daily scheduled task reads it for Pranav's morning rundown.
- `api/_lib/puzzles.json` holds the puzzles and answer lists, one entry per date. Files under `api/_lib` are never served to browsers.
  Each prompt also has a `rule` shown to players (what counts), and can have `from` (where each answer comes from, shown on the results page) and `no` (near-misses with the reason a player sees). [PUZZLE_WRITING.md](PUZZLE_WRITING.md) explains them.
- `content/` holds the daily answer reviews (`content/reviews/`, one per finished day) and `content/LESSONS.md`, what those reviews taught us. `npm run review -- DATE stats.json misses.json` starts a review.

## Safety

- Answer lists stay on the server, so they can't be read from the page source.
- Tomorrow's prompts can't be fetched early: the API only accepts dates from launch day up to the current day in the earliest time zone.
- Every input is checked: dates must be real calendar dates, prompt numbers must be in range, guesses are capped at 80 characters, and request bodies are capped at 2 KB.
- Guesses are rate limited per address.
- There are no accounts or logins. The Redis store holds counts, wrong-guess text and a random browser id, nothing that names a player.
- Secrets (the Redis token, `CRON_SECRET`, `IG_ACCESS_TOKEN`, `BUFFER_API_KEY`) are Vercel environment variables, never in the repo or the page.
- `vercel.json` sends strict security headers: a Content Security Policy that only allows the site's own scripts, no framing, no MIME sniffing, HSTS, and a locked-down permissions policy.
- The page never inserts player text as HTML; everything is escaped.

## Run it locally

```
npm run dev     # http://localhost:3000
npm test        # checks every puzzle and spelling, date rules and input limits
npm run puzzles # how many days of puzzles are written, and which prompts were used recently
```

Needs Node 20 or newer. No packages to install.

## Adding puzzles

Puzzles are written ahead, one day per date, in `api/_lib/puzzles.json`. A scheduled task tops them up every week so there's always about two weeks ready; [PUZZLE_WRITING.md](PUZZLE_WRITING.md) has the rules it follows, and they work just as well by hand:

1. `npm run puzzles` to see the last written date and the recent prompts.
2. Write the new days in a scratch JSON file and run `node scripts/add-days.js that-file.json`. It dates them and formats the file.
3. To add answers to days already written, run `node scripts/add-answers.js more.json` (the guide explains the format). Every prompt should have as many verified answers as its category allows (about 1,000 for open categories), including foreign and original-language names typed in English letters.
4. `npm test`, then push to `main`.

Vercel runs `npm test` as the build step, so a broken puzzle file can't go live: the deploy fails and yesterday's version keeps serving. If the written puzzles ever run out, the game reuses an older day rather than going dark.

## Credits

Passages are quoted from the free texts at [Project Gutenberg](https://www.gutenberg.org). Fonts: Pixelify Sans and Jersey 10 (Google Fonts).

## Deep Shelf Unlimited

The results page offers a one-time $5 USD unlock when all four server environment variables are configured. Create a Stripe Payment Link for one $5 item with fixed quantity, instant card payment, and no discounts or added charges. Set its after-payment redirect to the following URL, replacing the example domain and keeping the literal placeholder.

```
https://example.com/?unlimited#purchase={CHECKOUT_SESSION_ID}
```

- `STRIPE_PAYMENT_URL` is the hosted https://buy.stripe.com/ link.
- `STRIPE_PAYMENT_LINK_ID` is its plink_ identifier.
- `STRIPE_SECRET_KEY` needs read access to Checkout Sessions, PaymentIntents and Charges in the same Stripe mode.
- `ROUND_SECRET` is a random server-only signing key of at least 32 characters.

Test in Stripe test mode first. Complete checkout, save the private code, play another round, and restore in a fresh browser from daily results. The Checkout Session ID acts as a bearer pass. Anyone with the code can use it. The browser saves it locally. A player who loses it needs the merchant to recover the session ID from Stripe. Each round rechecks payment and refund status. Switching to live mode requires matching live credentials and a live link.
