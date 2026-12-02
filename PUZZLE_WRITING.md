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

- `q` is the prompt, starting with "Name a ..." or "Name one of ...". Keep it short enough to read in a couple of seconds.
- `src` is the author or source shown under the prompt.
- `people: true` only for prompts whose answers are people or characters. It lets a unique first or last name count (for example "Clerval" for Henry Clerval). If a surname is shared, typing it alone asks the player to be more specific, so add it as an extra spelling to the answer most people would mean (for example `"montag"` on Guy Montag).
- Each answer is `[tier, "Display name", "extra spelling", ...]`. Matching already ignores case, accents, punctuation, a leading "the/a/an" and small typos, so only add spellings that differ in words: nicknames, alternate titles, translations, common misspellings of whole words, numbers written as digits.

## What Deep Shelf asks about

Books in general, not just classics: children's books, YA, bestsellers, fantasy and sci-fi, mysteries, comics and graphic novels, poems, plays, myths and fairy tales. The game is a daily one that anyone should enjoy, so the prompts are broad and playful, not homework.

The fun is a choice made in 20 seconds: an answer comes to mind at once, and then you hunt for a rarer one that still fits. A good prompt makes that choice possible:

- **Anyone can answer it.** Every prompt needs several answers a casual reader knows (tier 0 and 1), so nobody is ever stuck. If you have to have read one particular book, it's too hard.
- **It has a long tail.** Aim for 25 to 80 answers, with plenty at tiers 3 and 4, so well-read players have somewhere to dig.
- **Its boundaries are clear.** Say what counts in the prompt itself, for example "from a book" or "in the title". A player and the answer list should never disagree about whether an answer fits.
- **It's creative.** Mix these kinds of prompts:
  - franchise prompts: *Name a Harry Potter character*, *Name a character in Narnia*
  - author prompts: *Name a book by Roald Dahl*, *Name a play by Shakespeare*
  - themed prompts: *Name a fictional dog from a book*, *Name a famous fictional detective*, *Name a book villain*
  - wordplay prompts: *Name a book with a number in its title*, *Name a book with a color in its title*

Open categories (like a color in the title) have the most possible answers, and a correct answer we don't list feels unfair. Only use one when you can list 50 or more answers you're sure of, and use at most one a day.

## Tiers

Validity and rarity are separate judgments. First decide whether an answer truly fits the prompt (only include it if you're sure). Then decide how likely a typical player is to think of it.

| Tier | Name | Means |
|---|---|---|
| 0 | Paperback | The answer most players say first |
| 1 | Library Copy | Well known to casual readers |
| 2 | Hardcover | Fans or regular readers know it |
| 3 | Signed Copy | A real deep cut |
| 4 | First Edition | Almost nobody says this |

Every prompt needs at least 5 answers, at least one tier 0 or 1 answer, and at least one tier 3 or 4 answer.

## Choosing prompts

- List every correct answer you can verify, including minor characters and lesser-known books. A missing correct answer feels unfair to the player who typed it.
- Add the other names people use for an answer: film names, nicknames, first names, a series name for its first book. The matcher handles case, accents, punctuation, a leading "the/a/an" and small typos on its own.
- Only include facts you are sure of. Leave out anything you can't confirm.
- Never reuse a prompt from the last 90 days (`npm run puzzles` lists them; the tests enforce it).
- Mix each day: about 2 easy prompts, 2 medium and 1 creative or open one. Don't use the same franchise or author twice in one day.
- Keep prompts suitable for school, and skip books whose main character names are slurs.

## Steps

1. `npm run puzzles` to see the last written date and recent prompts.
2. Write the new days as a JSON list of days (each day a list of 5 prompts) in a scratch file outside the repo.
3. `node scripts/add-days.js /path/to/scratch.json` dates them after the last day and formats the file.
4. `npm test`. Fix anything it reports, re-running only the failing test file while you fix.
5. Commit only `api/_lib/puzzles.json` with a message like "Add puzzles for Dec 22 - Dec 28" and push to `main`. Vercel runs the tests again before it deploys.

## Learning from missed guesses

`https://deepshelf-game.vercel.app/api/misses?date=YYYY-MM-DD` lists, for each prompt that day, the wrong guesses typed by at least two players, most common first. Before writing new days, check the last 7 days that have ended (from a cloud session, fetch it with the Vercel connector's `web_fetch_vercel_url`, since the network blocks vercel.app). For each guess:

- A correct answer we don't list: add it to that day's prompt with a fair tier.
- A correct answer typed another way (a nickname, a common misspelling, a translated title): add that spelling to the answer.
- Outside the prompt's boundary: leave it out. If many players made the same mistake, state the boundary more clearly in future prompts.
- Junk or rude text: ignore it.

Only change days that are at least two days old, never today's or a future day, and note any patterns (missing aliases, unclear wording) when writing new prompts.
