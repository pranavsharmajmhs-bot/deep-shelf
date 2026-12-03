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

Write the output somewhere outside the repo. The images are not committed.
