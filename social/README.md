# Instagram posts

`render-posts.js` turns the puzzles in `api/_lib/puzzles.json` into ready-to-post Instagram images (1080 x 1350) in the game's pixel look, plus a `captions.md` with a caption for each one. Nothing here is deployed: Vercel only serves `public/`.

```
node social/render-posts.js <out-dir> starter            # profile picture + 3 intro posts
node social/render-posts.js <out-dir> week 2026-12-07    # 7 days of posts from that date
```

Each day gets:

- **prompt**: one of that day's five prompts as a teaser ("Everyone says Odin. Can you find a First Edition?"). The slot rotates so every kind of prompt gets a turn.
- **answers**: the full tier ladder for yesterday's teaser prompt, from Paperback to First Edition. It only ever shows a day that is already over.
- **passage** (Sundays): that day's "From the stacks" passage as a quote card.

`template.html` draws one post; the script opens it in headless Chromium (Playwright) with the post's data in the URL and takes a screenshot. It reuses the game's own book and bookworm sprites from `public/scene.js` and the same Google Fonts, so it needs network access to fonts.googleapis.com.

Write the output somewhere outside the repo; those PNGs are for review only.

## Auto-posting

Add `--queue` to also schedule the posts: each image is written as a JPEG to `public/ig/` (Instagram fetches it from the live site) and the post is added to `api/_lib/ig-queue.json` with its time window. **Whatever is in the queue on `main` counts as approved**, so new posts go on a branch, and the branch is merged once Pranav approves them.

`api/cron/ig-publish.js` runs from Vercel Cron at 13, 17 and 22 UTC (about 8 AM, noon and 5 PM in New York; Hobby crons fire somewhere within that hour). Each run posts whatever is due, at most 4 posts, through the Instagram API with Unified Login (graph.facebook.com). A post still unposted at its `until` time is skipped, so a day's teaser never goes up late. Redis remembers what went up, so nothing posts twice.

| Post | Goes up | Skipped if not up by |
|---|---|---|
| Prompt teaser for day D | D, morning run | D 23:00 UTC |
| Passage (Sundays) | D, midday run | D+1 12:00 UTC |
| Answers to D-1's teaser | D, evening run | D+1 12:00 UTC |
| Starter posts | first run after merging | never |

Settings (Vercel, Production): `IG_ACCESS_TOKEN` and `CRON_SECRET` (Vercel sends it with each cron call). The token is a system-user token that never expires, made in the Meta app "Deep Shelf Poster" (business portfolio "Deep Shelf"): Use cases > Instagram API > Customize > API setup with Unified login > 2. Generate access tokens > Generate token next to playdeepshelf. To swap it, paste the new one into `IG_ACCESS_TOKEN` and redeploy. `GET /api/ig-status` shows what's waiting, posted, missed or failed.
