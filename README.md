# Deep Shelf

A daily classic literature game. Every day there are five prompts, like *Name a character in Hamlet*. Any correct answer counts, but the rarer your answer, the more it's worth, and the deeper you sink into a pixel-art library. Finish the day to unlock a passage from a classic book.

| Tier | Points |
|---|---|
| Paperback (the answer everyone gives) | 10 |
| Library Copy | 25 |
| Hardcover | 50 |
| Signed Copy | 75 |
| First Edition (almost nobody says this) | 100 |

Your score is shown as *shelves deep* (10 points per shelf), with a shareable emoji result.

## How it's built

- `public/` is the whole front end: plain HTML, CSS and JavaScript with no framework. The library scene is drawn on a small canvas and scaled up with crisp pixels (`scene.js`). Game flow is in `app.js`.
- `api/` holds three small serverless functions on Vercel:
  - `GET /api/today?date=YYYY-MM-DD` returns that day's prompts, without answers.
  - `POST /api/guess` checks one answer and returns its rarity tier.
  - `GET /api/reveal` shows a few of the rarest and most common answers after a prompt ends.
- `api/_lib/puzzles.js` holds the puzzles and answer lists. Files under `api/_lib` are never served to browsers.

## Safety

- Answer lists stay on the server, so they can't be read from the page source.
- Tomorrow's prompts can't be fetched early: the API only accepts dates from launch day up to the current day in the earliest time zone.
- Every input is checked: dates must be real calendar dates, prompt numbers must be in range, guesses are capped at 80 characters, and request bodies are capped at 2 KB.
- Guesses are rate limited per address.
- There is no database, no login and no secret keys, so there's nothing to leak.
- `vercel.json` sends strict security headers: a Content Security Policy that only allows the site's own scripts, no framing, no MIME sniffing, HSTS, and a locked-down permissions policy.
- The page never inserts player text as HTML; everything is escaped.

## Run it locally

```
npm run dev     # http://localhost:3000
npm test        # checks every accepted spelling, date rules and input limits
```

Needs Node 20 or newer. No packages to install.

## Adding puzzles

Add a day to `api/_lib/puzzles.js`: five prompts, each with answers as `[tier, "Display name", "other accepted spellings"...]`, where tier 0 is the most common answer and 4 the rarest. Run `npm test` before pushing.

## Credits

Passages are quoted from the free texts at [Project Gutenberg](https://www.gutenberg.org). Fonts: Pixelify Sans and Jersey 10 (Google Fonts).
