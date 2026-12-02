# Writing Deep Shelf puzzles

This is the checklist for adding days to `api/_lib/puzzles.json`, whether by hand or by the weekly scheduled task.

## What a day looks like

Each day has exactly 5 prompts. Each prompt is:

```json
{"q": "Name a character in The Tempest", "src": "William Shakespeare", "people": true, "a": [
  [0, "Prospero"],
  [1, "Miranda"],
  [4, "Sycorax"]
]}
```

- `q` is the prompt, starting with "Name a ..." or "Name one of ...".
- `src` is the author or source shown under the prompt.
- `people: true` only for prompts whose answers are people or characters. It lets a unique first or last name count (for example "Clerval" for Henry Clerval). If a surname is shared, typing it alone asks the player to be more specific, so add it as an extra spelling to the answer most people would mean (for example `"montag"` on Guy Montag).
- Each answer is `[tier, "Display name", "extra spelling", ...]`. Matching already ignores case, accents, punctuation, a leading "the/a/an" and small typos, so only add spellings that differ in words: nicknames, alternate titles, translations, common misspellings of whole words, numbers written as digits.

## Tiers

| Tier | Name | Means |
|---|---|---|
| 0 | Paperback | The answer most players say first |
| 1 | Library Copy | Well known |
| 2 | Hardcover | You've read the book |
| 3 | Signed Copy | A real deep cut |
| 4 | First Edition | Almost nobody says this |

Every prompt needs at least 5 answers, at least one tier 0 or 1 answer, and at least one tier 3 or 4 answer. The best prompts have 10 to 40 answers, so deep readers have somewhere to go.

## Choosing prompts

- Classic literature: novels, plays, poems, myths and epics from before about 1960 that are widely taught.
- Closed answer sets only. "Name a character in Emma" works; "Name a sad book" does not.
- List every correct answer you can verify, including minor and offstage characters. A missing correct answer feels unfair to the player who typed it.
- Only include facts you are sure of. Leave out anything you can't confirm.
- Never reuse a prompt from the last 90 days (`npm run puzzles` lists them; the tests enforce it).
- Never use a prompt from `api/_lib/unlimited.json`. Those are the bonus prompts for unlimited mode, and players may already have seen them (the tests enforce this too).
- Mix each day: about 2 easy prompts, 2 medium and 1 hard. Don't use the same author twice in one day.
- Skip books whose main character names are slurs, and keep prompts suitable for school.

## Steps

1. `npm run puzzles` to see the last written date and recent prompts.
2. Write the new days as a JSON list of days (each day a list of 5 prompts) in a scratch file outside the repo.
3. `node scripts/add-days.js /path/to/scratch.json` dates them after the last day and formats the file.
4. `npm test`. Fix anything it reports, re-running only the failing test file while you fix.
5. Commit only `api/_lib/puzzles.json` with a message like "Add puzzles for Dec 22 - Dec 28" and push to `main`. Vercel runs the tests again before it deploys.
