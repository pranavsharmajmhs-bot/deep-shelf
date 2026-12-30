# Instagram posts

`render-posts.js` turns the puzzles in `api/_lib/puzzles.json` into Instagram Reels in the game's pixel look, plus a `captions.md` with each caption and its music for review. Nothing in `social/` is deployed: Vercel only serves `public/` and `api/`.

```
node social/render-posts.js <out-dir> week 2026-12-07 [--queue | --dry]   # 7 days of Reels from that date (--dry: just print the plan)
node social/render-posts.js <out-dir> starter                             # profile picture + the 3 intro picture posts
```

Each day gets two Reels, morning and evening. (With `perDay: 3` in `formats.json` there is a noon one too, and the Sunday passage runs only if its weight is above 0.)

- **morning** (13 UTC, about 8 AM New York): teases today's prompt (only its Paperback answer is shown).
- **noon** (17 UTC): reveals yesterday's most-answered prompt other than the teaser, now that its day is over.
- **evening** (22 UTC): reveals yesterday's teaser prompt, so the morning's question gets its answers a day later.
- **passage** (Sundays, noon): that day's "From the stacks" passage, typed out.

### What the numbers say (Dec 23, 2026)

From the first 60 Reels (Dec 4 to 22):

- **People talking beats type on a background.** The skits never flopped (6 of 6 over 600 views, 10.5 to 12 s average watch). Most others sat near 150 views and 4 to 8 s. A new format should have characters and a situation on the very first frame.
- **The prompt matters as much as the format.** All 7 "a book with X in its title" Reels passed 530 views; "a book by <author>" had a median of 154. `slotFor` now teases the title prompt every other day and leans to broad prompts in between (`TOPIC_WEIGHT`). Small sample, so the weekly script logs views by prompt kind.
- **Don't make viewers wait.** Pages with their first answer at 6 s lost the average viewer before or just after it. `LEAD` in `render-posts.js` cuts the front so it comes at about 2 to 3.5 s.
- **Two a day** since Dec 24 (`perDay` in `formats.json`), as a test: the morning Reel teases a prompt and the next evening's answers it, so the skits can promise "the rarest answer drops tomorrow".

Retired formats (weight 0) keep their pages, so any of them can come back.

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
| `appraisal` | noon/evening | `appraisal.html` | a pixel shopkeeper with a jeweller's loupe prices each answer slammed on the counter: the Paperback gets store credit and a dead stare, each rarer one a better price; then the First Edition is "priceless." or stays under a cloth ("name one.") |
| `skit-today` | morning | `skit.html` | a short pixel skit (mom in the kitchen, a teacher's question, your own brain) where someone gives today's obvious answer and gets roasted |
| `skit` | noon/evening | `skit.html` | a pixel skit with speech bubbles and camera punches (class, 3 AM brain, friend group, job interview): yesterday's obvious answer gets clowned, then someone drops a rare one |
| `huss` | noon/evening | `huss.html` | the "in this town, everybody goes out partying... except me" trend: a matte-toy Roblox-look night street (rounded R6 blocky people, three.js), the party next door, a kid bouncing a basketball in his driveway "playing Deep Shelf"; the ball hits the ground on each huss, a steady camera; each "huss!" drops a rarer answer to yesterday's prompt, a guest asks how he got a First Edition, "while you were out partying." Voiced (see Voice below) |
| `platform` | morning | `platform.html` | PS1-style low-poly: a dog waits on a station platform named after today's obvious answer; a train comes and goes, time passes (snow, autumn leaves or night) and he's still waiting for someone to say anything else |
| `build` | noon/evening | `build.html` | 3D blocky build: a cottage builds itself on a grassy hill, one part per answer (foundation = Paperback, then walls, roof, chimney), and a gold block slams onto the chimney as the First Edition and turns the lights on |
| `planets` | noon/evening | `planets.html` | flat space explainer: yesterday's answers as planets sized by how many people said them, from a gas giant (Paperback) down to a tiny glowing gold one (First Edition); ends zoomed on the gold one, or on the card |
| `town` | noon/evening | `town.html` | the "In This Town..." story series (Vhoo Roblox 3D Video skill, Archetype A, no Huss clip): "in this town, every rare answer launches your house into the sky"; Jake's Hardcover answer lifts his house one floor, Mia's Signed Copy three, the mayor's First Edition out through the clouds, and the narrator, who said the obvious Paperback answer, stays on the ground ("nothing happened. cheap rent, though."). Roblox-look three.js, voiced with Kokoro TTS (see Voice), weight 2. A 28 s render takes about 3 minutes |
| `speedrun` | noon/evening | `speedrun.html` | a speedrunner's split timer: each of yesterday's answers is a split, the Paperback "everyone's route" +0:41 behind; odd looks end on a gold First Edition split and a world record, even looks die on a "???" split and ask for the skip |
| `shift` | morning | `shift.html` | character bit, "pov: you're [today's obvious answer]": a tired pixel book clocks in behind a counter, speech bubbles from mom, the group chat, your teacher all say him, a "said today" counter runs into the thousands, empty mugs pile up, "please." then "say literally anything else." |
| `texts` | noon/evening | `texts.html` | a group chat on a phone: everyone texts the obvious answer, then the member who never texts (grandma, the kid from the group project, apartment 4b, the quiet friend) starts typing, stops, and drops the First Edition; ends on a lock screen where the answer is a notification |
| `npc` | noon/evening | `npc.html` | an old RPG's dialogue menu with a villager everybody skips (old man, gate guard, cat, swamp witch): the obvious answer costs a heart ("he will remember that."), a decent one warms them up, then the "???" row flips into the First Edition and they break character |
| `drivethru` | noon/evening | `drivethru.html` | a drive-thru that takes answers instead of orders: the first car asks for the obvious one (sold out), the next gets a nod from the worker on the speaker, then something that isn't a car (a horse, a shopping cart, a ufo, a toddler) orders the First Edition and the worker needs a manager |

**Animation-skill formats.** Pranav (Dec 7, 2026): "make some reels using https://github.com/artemnovitckii/claude-animation-skills.git this skill and see if they do better, and if they do keep going." `platform`, `build` and `planets` are adapted from that repo's `low-poly`, `minecraft` and `kurzgesagt` skills (MIT License, (c) 2026 Artem Novitckii; the credit is in each page's header). They started at weight 2.5 so they get several slots each; the weekly task compares them as a group with the older formats and, if they win, raises them and adds more formats in those styles (the repo also has `low-poly`, `map-route`, `breakdown`, `graph`, `dan-koe` and `minimalistic-graphics` looks). `build` and `platform` draw with three.js (`vendor/three.module.min.js`, r170, MIT, `vendor/three.LICENSE`) in WebGL, so `render-posts.js` renders them in a second Chromium started with SwiftShader and file access for the module import (`GL_PAGES`); every other page keeps the plain browser. WebGL frames take about 0.7 s each (a 20 s `build` takes about 7 minutes). A full 3D picture changes every frame, so these pages set `REEL.crf` (27 for `build`, 24 for `platform`) to keep the file near 10 MB; that override is the only place the CRF goes above 15.

The two skit formats share their settings, so `render-posts.js` gives each skit the setting that has gone longest without one (`SKIT_SCENES`, stored as `scene` in the queue entry) and two skits close together never play in the same room.

The formats used in the last few picks of a slot sit out (half the slot's pool, and never twice in a day), then a repeatable weighted draw picks among the rest, leaning toward the ones that have waited longest and scaled by each format's weight in `formats.json` (above 1 comes back more often, below 1 less, 0 retires it). The draw keeps the week from falling into a fixed pattern.

**Looks.** Each Reel's look number is one more than the last Reel of its format (it's stored in the queue entry). Pages pick their colours, backdrop, wording and ending with `Kit.pick(list, look, salt)`, and the caption picks its wording the same way, so the next Reel of a format differs from the last in every choice. Two in three edit-style Reels end on their punchline with only `@playdeepshelf` under it, like a clip; every third ends on the Deep Shelf card (`Kit.outro`). A new format should give every visible choice at least three options. The weekly task reads each post's numbers from `/api/ig/insights` (views, reach, likes, comments, shares, saves, by format), raises the weights of formats that do well, lowers flops, and adds a new format each week. Every Reel gets its own track from Instagram's library (see Music). The edit-style pages (`loot`, `tierlist`, `bold`, `boss`, `rarer`, `chat`, `skit`) share their timing grid and sound pieces in `kit.js`; when the data says `beat: false` (always, for queued Reels) they leave out our own kick and bass loop so the library track carries the music, and the picture punches only on the hits. Keep every format teen-friendly and not corny, and stay away from diving or depth imagery: it reads like Krillion, another rare-answer game.

To add a format: a page in `social/` that exposes `REEL = {duration, sfx, seek(t), cover?, peak?}` and reads `D.look` for its looks, its kind in `PAGES`, an entry in `FORMATS` (slot, which prompts it can use, data and caption, each taking the look), and a weight in `formats.json`. Check it with `node social/render-posts.js <out> sample <format> <date> --look=N` for a few values of N.

### Pacing and quality

Pranav (Dec 5, 2026): the Reels were too fast to follow and looked low quality. So the grid is 100 BPM (`Kit.B` = 0.6 s a beat, it was 150 BPM), the drop lands at 6 s, and each answer or tier stays on screen for about 2 s (three beats) before the next one comes in. Countdown, ladder and passage Reels hold each line about as long. New formats should keep to this: at least about 2 s per thing a viewer has to read, and use `Kit.B` and `Kit.grid` rather than their own clock.

Every Reel is encoded in HD: 1080 x 1920 at 30 fps, H.264 high profile with `-preset slow -crf 15 -tune animation` (capped at 20 Mbps), AAC 192 kbps. Flat pixel art stays small at that quality (1 to 5 MB for most formats; `loot` and `tierlist`, with their moving 3D books and backgrounds, run 7 to 10 MB), and Instagram re-encodes from a clean source instead of a blocky one. `X264_CRF` overrides the quality for quick test renders.

## How a Reel is made

`reel.html` (and each format page) draws one Reel (1080 x 1920) as a function of time: `REEL.seek(t)` puts every element where it belongs at `t` seconds, and `REEL.sfx` lists the sound cues (ticks, chimes, whooshes). The script opens it in headless Chromium (Playwright), screenshots each of the 30 frames per second, synthesizes the sound effects with `sfx.js`, and joins them with ffmpeg into an MP4 that meets Instagram's Reels spec (H.264, AAC 48 kHz, moov atom first). The cover is the last frame unless the page names a better moment (`REEL.cover`). It reuses the game's book and bookworm sprites from `public/scene.js` and the same Google Fonts, so it needs network access to fonts.googleapis.com. A week takes about 15 minutes.

Write the output somewhere outside the repo; those files are for review.

## Loot drop (posted by hand)

```
node social/render-posts.js <out-dir> loot 2026-12-04 [--beat | --queue]
```

`loot.html` is an edit-style short for Instagram, TikTok and YouTube: yesterday's most-answered prompt (never the one in that day's answers Reel), with one answer per tier bursting out of a spinning 3D pixel book on each beat, from a Paperback up to a First Edition whose answer stays hidden ("name one."). The copies Pranav posts by hand get a trending sound in each app, so they're silent. `--queue` renders one with our own beat and queues it for Instagram at 17 UTC (noon in New York); the first went up Dec 4. The cuts sit on the shared 100 BPM grid (it was 150 BPM, hardstyle's tempo, until Pranav asked for slower Reels on Dec 5), with the drop at 0:06. `--beat` puts our own synthesized hardstyle beat (`sfx.js`) in the file without queueing it. Stay away from diving or depth imagery: it reads like Krillion, another rare-answer game.

## Voice

Pranav (Dec 8, 2026): skits should use trending audio and trending scripts. Voiced formats (`huss`) list their lines in `data.voice` as `[voice, speed, text]`; `render-posts.js` speaks them with Kokoro TTS (`social/tts.py`; open weights, Apache-2.0, needs `pip install kokoro-onnx soundfile`, and fetches its ~350 MB model from the kokoro-onnx GitHub release into `$KOKORO_DIR`, default `/tmp/kokoro`), pitches each line up 10% like the sped-up narrator edits of the trend, and hands the page the line lengths as `data.vo`. The page times its shots and captions from them and returns `REEL.voice` (`[{t, line}]`); the lines are mixed over our sound effects into the file. The narrator is `am_michael`, a flat deadpan male voice close to the trend's calm narrator; the original creator never named their voice, and we use no clip of it. The queue entry's `mix: {music, video}` makes Instagram keep the library track low (30) under the voice.

## Music

The sound effects are ours and are baked into the video. The music is a track from **Instagram's own music library**, attached when the Reel is posted (`audio_configuration` on the Reel container), so it is licensed by Instagram and never in the file. The publisher mixes it at 85 and our own sound at 75.

Pranav (Dec 5, 2026): never reuse a track between Reels, and make them catchy. `music.json` holds a pool of tracks, each tagged with moods (`trending`, `hype`, `pop`, `groove`, `game`, `funny`, `epic`, `chill`), and a `used` record of which post took each track. Each format asks for moods in order (a skit wants `funny` then `trending`, a boss fight `epic` then `hype`), and `render-posts.js` draws an unused track from the first mood that has one. With `--queue` it writes the new picks into `used`, and a day that gets re-rendered hands its tracks back first, so no track ever goes on two Reels. It stops with an error rather than reuse one when the pool runs dry.

**Trending only.** Pranav (Dec 7, 2026): "make sure to only use tranding audios." So `trackFor` draws from tracks tagged `trending` (songs from Instagram's popular list) first, by the format's moods, and only falls back to the rest of the pool when no trending track is free; `--dry` marks those fallbacks "(not trending yet)". Instagram's popular list holds about 25 songs and changes every few days, so every publish run also notes what is on it in Redis (`ig:pop`, see `notePopular` in `api/_lib/instagram.js`), and `GET /api/ig-music?seen=1` lists every track seen there with the first and last day it was seen. The weekly task reads that list, adds the new ones that fit (tagged `trending` plus a mood), and gives them to queued Reels that still carry a fallback (edit the `music` of their entries in `api/_lib/ig-queue.json` and `used` in `music.json`; the video doesn't change, since Instagram adds the track when it posts). `deny` in `music.json` lists popular tracks never to use (explicit lyrics, slow or sad), with the reason; `trackFor` skips them. Holiday songs are fine in December and out of season after it.

To find tracks: `GET /api/ig-music` with no query returns what's popular on Instagram right now (real songs, the catchiest picks), and `GET /api/ig-music?q=phonk` searches the library (searches only return Instagram's Sound Collection, which are licensed for business accounts). Both return `[{id, title, artist, seconds, preview}]` (plus `explicit` when Instagram flags it). The weekly task adds new tracks every week so at least 40 stay unused. A used track never comes back, so a track Instagram refused (`musicDropped` in `/api/ig-status`) needs no clean-up; but if Reels with popular tracks keep coming back with `musicDropped`, Instagram is refusing commercial songs for this business account, and the weekly task then takes the unused popular tracks out and sticks to the library searches.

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

## The weekly job (no AI)

Pranav (Dec 17, 2026): every recurring job should run as a script that uses no Claude usage. So the weekly Reels batch runs on GitHub Actions (`.github/workflows/weekly-reels.yml`, Sundays 14:47 UTC, free because the repo is public) through `scripts/weekly-reels.js`:

- `plan`: the batch starts the day after the last queued Reel; with 8+ days queued it does nothing.
- `prepare`: saves every Reel's latest numbers to `insights-log.json` (the queue forgets posts a few days after they go up), reweights `formats.json` by a fixed rule (1.6x the typical views (geometric mean) or better: +0.5, max 6; half or worse over 3+ posts: -0.3, min 0.3; a fifth or worse over 6+ posts: retired), adds trending songs only when Instagram marks them not explicit or they are by an artist already in the pool (a script can't hear lyrics, and the popular list is full of explicit rap), and tops the pool up with Sound Collection tracks so at least 60 stay unused.
- `render-posts.js week <start> --queue` renders the 7 days in HD, as before.
- `finish`: checks every queued future Reel (file there, 1080x1920, 5-90 s, has sound, under 14 MB, cover, caption) and leaves broken ones out, then gives queued Reels a free trending track where one is available.
- `npm test`, then a commit straight to main, which Vercel deploys.

What the script doesn't do that the old Claude task did: invent a new format each week, judge new songs by ear, and look at the frames. New formats now come from a Claude thread when Pranav asks. A push to a `claude/` branch that changes the workflow or the script runs a test instead: three sample Reels, frames pushed to the `claude/reels-test-output` branch, nothing queued.

## TikTok and YouTube Shorts

`api/_lib/crosspost.js` sends every queued Reel to TikTok and YouTube too, through [Buffer](https://buffer.com) (TikTok keeps posts from unapproved apps private and doesn't approve apps made for your own account; Buffer is approved, and its free plan includes the API). It runs in the same cron as Instagram, hands Buffer whatever is due in the next 18 hours with its exact time, and the next run checks that it went up. No extra step for new Reels: anything in `ig-queue.json` goes everywhere.

- Same video, with "link in bio" and Instagram-only hashtags swapped out, and a YouTube title taken from the prompt. The Instagram library track isn't in the file and Buffer can't add sounds, so these copies only have the Reel's own sound effects and voices.
- `/api/ig-status` lists every copy under `crosspost`, and the morning rundown says when one failed. A copy stuck on `sending` means Buffer never answered: check Buffer before doing anything, since it may have gone up.
- YouTube copies always go up at 13:00 UTC, even when that day's pick is the evening Reel: Buffer refused a morning post that came less than 24 hours after an evening one (Dec 24, 2026).
- Setting (Vercel, Production): `BUFFER_API_KEY`, from publish.buffer.com/settings/api. It lasts at most a year. Redeploy after changing it. Removing it switches cross-posting off.
- **YouTube is stopped since Dec 29, 2026**: Buffer now refuses automatic YouTube posts on its free plan ("not available on the Free plan right now"). Every run still tries, so it starts again by itself if Buffer brings it back or the plan is upgraded. TikTok isn't affected.
- Accounts: @usedeepshelf on both. Buffer's free plan allowed 1 YouTube post a day, so TikTok gets every Reel and YouTube gets one: that day's skit, or its first Reel if there is no skit.
