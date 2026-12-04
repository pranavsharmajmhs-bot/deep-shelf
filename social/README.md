# Instagram posts

`render-posts.js` turns the puzzles in `api/_lib/puzzles.json` into Instagram Reels in the game's pixel look, plus a `captions.md` with each caption and its music for review. Nothing in `social/` is deployed: Vercel only serves `public/` and `api/`.

```
node social/render-posts.js <out-dir> week 2026-12-07 [--queue | --dry]   # 7 days of Reels from that date (--dry: just print the plan)
node social/render-posts.js <out-dir> starter                             # profile picture + the 3 intro picture posts
```

Each day gets three Reels, and Sundays a fourth:

- **morning** (13 UTC, about 8 AM New York): teases today's prompt (only its Paperback answer is shown).
- **noon** (17 UTC): reveals yesterday's most-answered prompt other than the teaser, now that its day is over.
- **evening** (22 UTC): reveals yesterday's teaser prompt, so the morning's question gets its answers a day later.
- **passage** (Sundays, noon): that day's "From the stacks" passage, typed out.

### Formats rotate

Pranav asked (Dec 3, 2026) for every Reel to be a new idea rather than the same thing over and over, and for more of a style when it does well. Later that evening he added: no two Reels should look the same or feel copy-pasted, and more of them should be entertainment rather than ads. So each slot draws a **format** from a pool (`FORMATS` in `render-posts.js`), and every Reel gets its own **look** within its format:

| format | slot | page | what it is |
| --- | --- | --- | --- |
| `countdown` | morning | `reel.html` | 10-second play-along countdown, then "Everyone says X" |
| `bold-today` | morning | `bold.html` | kinetic type: "everyone says X. boring." then the five editions to beat it |
| `chat` | morning | `chat.html` | a live stream's chat spams the obvious (Paperback) answer until it floods, then "chat. please." |
| `ladder` | noon/evening | `reel.html` | the tier ladder, Paperback to First Edition |
| `loot` | noon/evening | `loot.html` | answers burst out of spinning 3D pixel books, First Edition hidden |
| `tierlist` | noon/evening | `tierlist.html` | rarity tier list on a tilted pixel board, S tier hidden |
| `bold` | noon/evening | `bold.html` | kinetic type: "everyone said X ... almost nobody said Y" |
| `boss` | noon/evening | `boss.html` | boss fight: a pixel book monster with an HP bar; a Paperback does 1 damage, and either it's left on 1 HP ("finish it.") or a First Edition crits it |
| `rarer` | noon/evening | `rarer.html` | "which is rarer?": three rounds of two answers on a split screen, then the stamp; viewers keep score |

The formats used in the last few picks of a slot sit out (half the slot's pool, and never twice in a day), then a repeatable weighted draw picks among the rest, leaning toward the ones that have waited longest and scaled by each format's weight in `formats.json` (above 1 comes back more often, below 1 less, 0 retires it). The draw keeps the week from falling into a fixed pattern.

**Looks.** Each Reel's look number is one more than the last Reel of its format (it's stored in the queue entry). Pages pick their colours, backdrop, wording and ending with `Kit.pick(list, look, salt)`, and the caption picks its wording the same way, so the next Reel of a format differs from the last in every choice. Two in three edit-style Reels end on their punchline with only `@playdeepshelf` under it, like a clip; every third ends on the Deep Shelf card (`Kit.outro`). A new format should give every visible choice at least three options. The weekly task reads each post's numbers from `/api/ig/insights` (views, reach, likes, comments, shares, saves, by format), raises the weights of formats that do well, lowers flops, and adds a new format each week. Countdown, ladder and passage Reels get a track from Instagram's library; the edit-style ones (`loot`, `tierlist`, `bold`, `bold-today`, `chat`, `boss`, `rarer`) carry our own 150 BPM hardstyle beat in the file (shared pieces in `kit.js`). Keep every format teen-friendly and not corny, and stay away from diving or depth imagery: it reads like Krillion, another rare-answer game.

To add a format: a page in `social/` that exposes `REEL = {duration, sfx, seek(t), cover?, peak?}` and reads `D.look` for its looks, its kind in `PAGES`, an entry in `FORMATS` (slot, which prompts it can use, data and caption, each taking the look), and a weight in `formats.json`. Check it with `node social/render-posts.js <out> sample <format> <date> --look=N` for a few values of N.

## How a Reel is made

`reel.html` (and each format page) draws one Reel (1080 x 1920) as a function of time: `REEL.seek(t)` puts every element where it belongs at `t` seconds, and `REEL.sfx` lists the sound cues (ticks, chimes, whooshes). The script opens it in headless Chromium (Playwright), screenshots each of the 30 frames per second, synthesizes the sound effects with `sfx.js`, and joins them with ffmpeg into an MP4 that meets Instagram's Reels spec (H.264, AAC 48 kHz, moov atom first). The cover is the last frame unless the page names a better moment (`REEL.cover`). It reuses the game's book and bookworm sprites from `public/scene.js` and the same Google Fonts, so it needs network access to fonts.googleapis.com. A week takes about 10 minutes.

Write the output somewhere outside the repo; those files are for review.

## Loot drop (posted by hand)

```
node social/render-posts.js <out-dir> loot 2026-12-04 [--beat | --queue]
```

`loot.html` is an edit-style short for Instagram, TikTok and YouTube: yesterday's most-answered prompt (never the one in that day's answers Reel), with one answer per tier bursting out of a spinning 3D pixel book on each beat, from a Paperback up to a First Edition whose answer stays hidden ("name one."). The copies Pranav posts by hand get a trending sound in each app, so they're silent. `--queue` renders one with our own beat and queues it for Instagram at 17 UTC (noon in New York); the first went up Dec 4. The cuts sit on a 150 BPM grid, hardstyle's tempo, with the drop at 0:04. `--beat` puts our own synthesized hardstyle beat (`sfx.js`) in the file without queueing it. Stay away from diving or depth imagery: it reads like Krillion, another rare-answer game.

## Music

The sound effects are ours and are baked into the video. The music is a track from **Instagram's own music library**, attached when the Reel is posted (`audio_configuration` on the Reel container), so it is licensed by Instagram and never in the file. `music.json` lists the tracks we picked for each kind of Reel; a Reel takes the next one in the list by day number, so the music changes from day to day.

To find more tracks, search the library through the live site: `GET /api/ig-music?q=lofi` returns `[{id, title, artist, seconds, preview}]`. Add the ones you like to `music.json`.

If Instagram can't process a Reel with its track (or refuses the track), the publisher tries once more without it, so a music problem never costs a post. `/api/ig-status` then shows `musicDropped: true` for that post.

## Auto-posting

Add `--queue` to also schedule the posts: each video and cover goes to `public/ig/` (Instagram fetches them from the live site) and the post is added to `api/_lib/ig-queue.json` with its time window and track. **Whatever is in the queue on `main` goes up.** Since Dec 3, 2026 Pranav has asked for the account to run on its own: the weekly scheduled task renders next week's Reels on a branch, checks them, runs the tests and merges its own pull request, and only asks him when something is actually broken. Queue entries whose window ended more than 4 days ago are dropped, and media files nothing in the queue uses are deleted, so `public/ig/` stays small.

`api/cron/ig-publish.js` runs from Vercel Cron at 13, 17 and 22 UTC (about 8 AM, noon and 5 PM in New York; Hobby crons fire somewhere within that hour). Each run creates the containers for whatever is due (at most 4), waits for Instagram to process them for up to about 3 minutes, and publishes the ones that are ready. A Reel still processing is left for the next run, which publishes it without creating it again. A post still unposted at its `until` time is skipped, so a day's teaser never goes up late. Redis remembers what went up, so nothing posts twice.

| Post | Goes up | Skipped if not up by |
|---|---|---|
| Prompt Reel for day D | D, morning run | D 23:00 UTC |
| Passage Reel (Sundays) | D, midday run | D+1 12:00 UTC |
| Answers Reel for D-1's prompt | D, evening run | D+1 12:00 UTC |
| Starter posts | first run after merging | never |

Settings (Vercel, Production): `IG_ACCESS_TOKEN` and `CRON_SECRET` (Vercel sends it with each cron call). The token is a system-user token that never expires, made in the Meta app "Deep Shelf Poster" (business portfolio "Deep Shelf"): Use cases > Instagram API > Customize > API setup with Unified login > 2. Generate access tokens > Generate token next to playdeepshelf. To swap it, paste the new one into `IG_ACCESS_TOKEN` and redeploy. `GET /api/ig-status` shows what's waiting, posted, missed or failed, and which track each Reel has.
