# Instagram posts

`render-posts.js` turns the puzzles in `api/_lib/puzzles.json` into Instagram Reels in the game's pixel look, plus a `captions.md` with each caption and its music for review. Nothing in `social/` is deployed: Vercel only serves `public/` and `api/`.

```
node social/render-posts.js <out-dir> week 2026-12-07    # 7 days of Reels from that date
node social/render-posts.js <out-dir> starter            # profile picture + the 3 intro picture posts
```

Each day gets:

- **prompt** (morning): a 15-second play-along for one of that day's five prompts. A 10-second countdown ticks down, then "Everyone says Odin. Can you find a First Edition?" The slot rotates so every kind of prompt gets a turn.
- **answers** (evening): yesterday's teaser prompt, with the tier ladder revealed one tier at a time from Paperback to First Edition. It only ever shows a day that is already over.
- **passage** (Sundays, midday): that day's "From the stacks" passage, typed out.

## How a Reel is made

`reel.html` draws one Reel (1080 x 1920) as a function of time: `REEL.seek(t)` puts every element where it belongs at `t` seconds, and `REEL.sfx` lists the sound cues (ticks, chimes, whooshes). The script opens it in headless Chromium (Playwright), screenshots each of the 30 frames per second, synthesizes the sound effects with `sfx.js`, and joins them with ffmpeg into an MP4 that meets Instagram's Reels spec (H.264, AAC 48 kHz, moov atom first). The cover is the last frame. It reuses the game's book and bookworm sprites from `public/scene.js` and the same Google Fonts, so it needs network access to fonts.googleapis.com. A week takes about 10 minutes.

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
