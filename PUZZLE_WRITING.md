# Writing Deep Shelf puzzles

This is the checklist for adding days to `api/_lib/puzzles.json`, whether by hand or by the weekly scheduled task.

## What a day looks like

Each day has exactly 5 prompts. Each prompt is:

```json
{"q": "Name a fictional pig from a book or comic", "src": "Books and comics", "rule": "Any pig from a book or comic, cartoon pigs included.", "a": [
  [0, "Wilbur"],
  [1, "Olivia"],
  [4, "Hen Wen"]
], "from": {
  "Wilbur": "Charlotte's Web",
  "Hen Wen": "The Chronicles of Prydain"
}, "no": [
  ["Templeton", "the rat in Charlotte's Web, not a pig"]
]}
```

- `q` is the prompt, starting with "Name a ..." or "Name one of ...". Keep it short enough to read in a couple of seconds.
- `src` is the author or source shown above the prompt.
- `rule` (required) is one line, up to 120 characters, shown under the prompt while people play. It states the category conditions: what counts and the nearest thing that doesn't ("Gods and goddesses of Norse myth. Giants, monsters and heroes don't count."). Players and the answer list must never disagree about what fits, so anything you'd have to explain afterwards goes here.
- `people: true` only for prompts whose answers are people or characters. It lets a unique first or last name count (for example "Clerval" for Henry Clerval). If a surname is shared, typing it alone asks the player to be more specific, so add it as an extra spelling to the answer most people would mean (for example `"montag"` on Guy Montag).
- Each answer is `[tier, "Display name", "extra spelling", ...]`. The display name is the canonical entity: one real character, book or person, named the way most readers know it. Extra spellings are the other accepted names for that same entity. Matching already ignores case, accents, punctuation, a leading "the/a/an" and leading titles like "Professor", and it forgives typos in proportion to length (swapped, missing or doubled letters, a wrong vowel, a key next to the right one in long words, spelling by sound, missing spaces). It also accepts part of a title ("Chocolate Factory") and a fuller name ("Hermione Jean Granger"), and it reads numbers in words ("Catch Twenty-Two", "Henry the Fourth"), swapped word order and "Mister" for "Mr". Anything beyond a different way of writing the same name (a typo, a partial title, a number in words) is shown to the player as "did you mean ...?" and only counts once they confirm it. So only add spellings that differ in words: nicknames, alternate titles, translations.
- `from` (optional) is the supporting reference: where each answer comes from, shown next to it on the results page. Use it whenever the prompt is a themed list (dogs, villains, dragons, places) so a player who didn't know an answer can see why it counts. Keys must be display names.
- `about` (for prompts about characters, creatures, gods and other figures) says what each well-known answer is, in a few plain words a player might type instead of the name: `"Wilbur": "pig runt"`, `"Kanga": "kangaroo mother mom"`, `"Thor": "thunder hammer"`. Names of other characters the answer goes with come after a `|`: `"Fawkes": "phoenix | dumbledore"`. They help a guess like "Dumbledore's phoenix" but never count alone, so a wrong guess like "Snoopy" on a birds day doesn't hand out Woodstock. Cover every tier 0 and 1 answer. Keys must be display names. Players never see it: it only lets the game read "the pig" as Wilbur and offer it back as a "did you mean".
- `known` says, in up to 120 characters, how a 14-year-old who never read the book would know an answer anyway: a film, a show, a game, a school classic, everyday life (`"known": "Dumbledore, Snape, Miss Honey and Ms. Frizzle"`). Every prompt needs it except one stretch prompt a day. Players never see it. See "Can a teenager land it?" below.
- `no` (optional) lists near-misses: answers players are likely to try that fail one of the conditions, as `["Name", "short reason", "other spelling", ...]`. A player who types one sees "Not on this shelf: <reason>" instead of a bare miss. Write reasons kindly and in a few words. The tests check that no near-miss matches a real answer.

## What Deep Shelf asks about

Books in general, not just classics: children's books, YA, bestsellers, fantasy and sci-fi, mysteries, comics and graphic novels, poems, plays, myths and fairy tales. The game is a daily one that anyone should enjoy, so the prompts are broad and playful, not homework.

The fun is a choice made in 20 seconds: an answer comes to mind at once, and then you hunt for a rarer one that still fits. A good prompt makes that choice possible:

- **Anyone can answer it.** Every prompt needs several answers a casual reader knows (tier 0 and 1), so nobody is ever stuck. If you have to have read one particular book, it's too hard.
- **It has a long tail.** Go as deep as the category allows, so a reader who names something super niche is rewarded instead of told it isn't on the shelf. Pranav's standing rule (Dec 4, 2026): every prompt gets as many real answers as possible, about 1,000 when the category truly has that many (children's authors, book series, "girl" or "night" in the title, villains, places). A closed set (one book's characters, one author's books, the twelve Olympians) can't reach that, so make it complete instead: minor characters, lesser-known books, short stories and unfinished works included. Most of a long list sits at tiers 3 and 4.
- **It accepts the world's names.** Players type foreign and original-language names in English letters, and those count. Add, as extra spellings on the same answer: the original title (Danish for Andersen, Swedish for Lindgren), common translated titles (Spanish, French, Italian, German, Portuguese), romanized names from non-Latin scripts (Japanese, Russian, Chinese, Greek, Hindi), and Roman names for Greek gods and Titans. Write them without accents; the matcher ignores accents anyway. Reach beyond English-language books too: manga, Russian, Scandinavian, Latin American, African and Asian children's books and authors all belong when they fit the prompt.
- **Its boundaries are clear.** Say what counts in the prompt itself, for example "from a book" or "in the title". A player and the answer list should never disagree about whether an answer fits.
- **It's creative.** Mix these kinds of prompts:
  - franchise prompts: *Name a Harry Potter character*, *Name a character in Narnia*
  - author prompts: *Name a book by Roald Dahl*, *Name a play by Shakespeare*
  - themed prompts: *Name a fictional dog from a book*, *Name a famous fictional detective*, *Name a book villain*
  - wordplay prompts: *Name a book with a number in its title*, *Name a book with a color in its title*

Open categories (like a color in the title) have the most possible answers, and a correct answer we don't list feels unfair. Only use one when you can list several hundred answers you're sure of (aim for about 1,000), and use one a day.

## Can a teenager land it?

Most players are teenagers who read a little. The measure is the landed share: of the players who finished a day, how many got any answer accepted on that prompt. From Dec 2 to 22, 2026 it was about 80% on good days and 40 to 55% on the worst ones, and one hard prompt is enough to make someone feel stupid and not come back. A long answer list doesn't fix that, because it rewards deep readers but doesn't help someone who can't think of a first answer.

Ask one question of every prompt: **could a 14-year-old who never read the book name two answers from a film, a show, a game, school or daily life?** If yes, write how in `known`. If you can't fill in `known` honestly, the prompt is a stretch.

- **At most one stretch prompt a day.** The other four need `known` and at least 6 answers in tiers 0 and 1. The tests enforce this from Dec 25, 2026 on.
- **What lands (75% or more of players):** superheroes and comics, Disney-size fairy tales, Greek and Roman gods, Harry Potter and other filmed franchises, Shakespeare's best-known plays, creatures and animals with cartoon stars, "name an author".
- **What doesn't (under half):** one older author's bibliography (H. G. Wells 12%, Neil Gaiman 22%, Agatha Christie 23%, Jules Verne 30%), the cast of one unread classic (The Wind in the Willows 8%), mythologies not taught in US schools, and narrow title words (food 21%, body parts 37%). Turn these around so the obscure answers still count inside a broad prompt: "a mythical creature" welcomes the Aswang and the Vetala, and "a famous novelist" welcomes Machado de Assis.
- **At most one "book by <author>" prompt a day**, and only for an author with several titles teenagers know from films or school (Roald Dahl, Dr. Seuss, J. R. R. Tolkien).
- **Exactly one prompt about a book's title every day** ("with X in its title", "with a one-word title"). The daily Reels are built on it, and it did about nine times better there than author prompts. Prefer broad ones (a name, a color, one word) to a narrow word.
- The usual mix still holds. "Easy" means you expect 80% to land it, "medium" about 65%, and the creative or open one may be the stretch.
- Every prompt has answers in all five tiers, so the deep end stays worth hunting for.

## Does an answer qualify?

An answer has to satisfy the exact prompt, not just sound plausible. Check every condition in the prompt and rule: a dog that is only in a film fails "from a book or comic", a goddess who isn't one of the twelve fails "Olympian". Validity and rarity are separate judgments, so settle this first.

An answer you (or a model) think of is only a candidate until the fact behind it is checked: which book it's from, that the book is real, that the character really is a pig. If you have a web search tool, use it for anything you aren't certain of. If you can't confirm it, leave it out. For themed prompts, the `from` entry is the record of that check.

## How rare is it? (tiers)

| Tier | Name | Means | Rough share of players who'd give it |
|---|---|---|---|
| 0 | Paperback | The answer most players say first | 20% or more |
| 1 | Library Copy | Well known to casual readers | 8 to 20% |
| 2 | Hardcover | Fans or regular readers know it | 3 to 8% |
| 3 | Signed Copy | A real deep cut | 1 to 3% |
| 4 | First Edition | Almost nobody says this | under 1% |

Every prompt needs at least 5 answers, at least one tier 0 or 1 answer, and at least one tier 3 or 4 answer.

A tier is a guess about recall under a 20-second clock, so weigh the evidence for what it is:

- **What our players actually picked** is the best evidence, because it is the real audience. `npm run review` turns a finished day's picks into suggested tiers, and `content/LESSONS.md` keeps what those comparisons taught us. Read it before setting tiers. Below about 30 players a day, treat pick shares as weak evidence.
- **How often a name shows up** (in books, search, Wikipedia) says how often people meet it, not whether a teenager recalls it in 20 seconds. It misleads when a name is famous only among specialists, when a name has several meanings (Python, Atlas), when a region's books are underrepresented, and when a film or show has just made something newly famous.
- **Your own judgment, or a model's**, is a guess. Say so in your head and let real picks overrule it.

Don't change the tiers of a day that has started: people were scored on them. Fix the lesson for future prompts instead.

## What a model does here

Models (including the scheduled tasks that write and review puzzles) help, but each job is spelled out so the result can be checked:

- **Propose candidates**: list possible answers and aliases. Every candidate still has to pass the qualify check above.
- **Classify a wrong guess** with exactly one verdict: `correct-missing`, `other-spelling`, `outside-rule`, `wrong`, `junk` or `unsure`, plus a one-line reason and the evidence (book and author, or a source found by search).
- **Flag uncertainty**: anything it can't confirm is `unsure` and goes to Pranav, not into the list.

A model never just outputs a confident rarity score with no task behind it. Its suggestions are judgments, not measurements of what players do.

## Editorial check before a day ships

A defensible list can still make a frustrating game. Before adding a day, read each prompt as a player would:

- Could a 14-year-old who hasn't read it name something within 5 seconds? Is that what `known` says?
- Type the bare words a player would try first ("wolf", "queen", "ring"). Do they reach the famous answer and not a deep cut?
- Is the boundary clear from the prompt and rule alone? If a common guess would be rejected, either accept it or say why in `rule` or `no`.
- Are the deep answers satisfying discoveries (a reader thinks "oh, of course!") rather than trivia nobody could know?
- When someone misses, will the results page (the full list with sources) show them why?

## Choosing prompts

- List every correct answer you can verify, including minor characters and lesser-known books. A missing correct answer feels unfair to the player who typed it.
- Add the other names people use for an answer: film names, nicknames, first names, a series name for its first book, original-language and translated titles, and romanized spellings. The matcher handles case, accents, punctuation, a leading "the/a/an" and small typos on its own.
- Size is never a reason to invent. A long list is built only from answers you can verify. Pad nothing, and leave out anything you aren't sure exists or fits.
- Work in batches of about 150 rows per prompt with `scripts/add-answers.js`, read every skip it prints, and force-add (`+`) the skips that are real, different answers.
- Only include facts you are sure of. Leave out anything you can't confirm.
- Never reuse a prompt from the last 90 days (`npm run puzzles` lists them; the tests enforce it).
- Mix each day: about 2 easy prompts, 2 medium and 1 creative or open one. Don't use the same franchise or author twice in one day.
- Keep prompts suitable for school, and skip books whose main character names are slurs.

## Adding answers to days already written

`node scripts/add-answers.js more.json` adds rows to existing prompts without touching what's there. `more.json` maps a date to prompts (by their exact question) to rows: `{"2026-12-03": {"Name a Harry Potter character": [[4, "Dirk Cresswell"]]}}`.

- A row the matcher already accepts is skipped and printed, since it's usually a duplicate. Read each skip: if it's a different answer that happens to look alike ("Lady Deathstrike" next to "Deathstroke"), add it again with a `+` before the name and both will match exactly.
- `[0, "=Existing name", "spelling", ...]` adds spellings to an answer that's already there.
- Themed prompts need a `from` entry for every new answer, too.
- Run `npm test` afterwards.

Because matching is forgiving, a near-miss in `no` also blocks guesses that are a typo away from it, so a wrong answer can't sneak in as a misspelling of a right one.

## Steps

1. Read `content/LESSONS.md`, then run `npm run puzzles` to see the last written date and recent prompts.
2. Write the new days as a JSON list of days (each day a list of 5 prompts) in a scratch file outside the repo.
3. `node scripts/add-days.js /path/to/scratch.json` dates them after the last day and formats the file.
4. `npm test`. Fix anything it reports, re-running only the failing test file while you fix.
5. Do the editorial check above for each new day.
6. Commit only `api/_lib/puzzles.json` with a message like "Add puzzles for Dec 22 - Dec 28" and push to `main`. Vercel runs the tests again before it deploys.

## Daily answer review

A scheduled task runs every day and reviews the day that has just ended everywhere (yesterday, by UTC date). It follows these steps. A person can do the same by hand.

1. Fetch `https://deepshelf-game.vercel.app/api/stats?date=D` and `https://deepshelf-game.vercel.app/api/misses?date=D` and save each response body to a JSON file outside the repo. From a cloud session, use the Vercel connector's `web_fetch_vercel_url`, since the network blocks vercel.app. `misses` lists wrong guesses typed by at least two players. Nothing about who typed them is stored.
2. If no one played and there are no wrong guesses, stop: there's nothing to review.
3. `npm run review -- D stats.json misses.json > content/reviews/D.md`. It shows our tiers against real picks and lists each wrong guess with a hint (a known near-miss, or the closest accepted answer).
4. Fill in a verdict, reason, evidence and action for every wrong guess, using the verdicts in "What a model does here". Verify every `correct-missing` before acting on it. The repo is public, so for a `junk` row that is rude or personal, replace the guess text with "(hidden)".
   Also read the "Landed an answer" line of each prompt. That share, not the guess hit rate, says whether a prompt was too hard: a few players typing the same filler names ("james", "bob") on every prompt drag the hit rate down on their own. If a known prompt lands under 50% with 10 or more players, add a line to `content/LESSONS.md` naming the kind of prompt, and swap out upcoming ones like it that haven't started.
5. Apply the decisions to day D:
   - `correct-missing`: add the answer with a fair tier and a `from` entry (`scripts/add-answers.js`).
   - `other-spelling`: add the spelling to that answer (an `=` row in `scripts/add-answers.js`). A translated, original-language or romanized name for an answer counts as `other-spelling`. A guess that describes the answer instead of naming it ("mom" for Kanga, "the butler" for Alfred) goes in that answer's `about` words instead.
   - `outside-rule` typed by 3 or more players: add it to `no` with a short, kind reason.
   - `wrong` and `junk`: leave them.
   - `unsure`: leave it, and list it under "Needs Pranav".
   Never change existing tiers on a day that has started.
6. If the review shows a pattern (players often type film characters, a boundary confused people, our tiers ran too rare for some kind of answer), add one line to `content/LESSONS.md`. Then apply it to upcoming days that haven't started anywhere yet (dated at least 2 days after today's UTC date): add the missing answers, spellings, `no` entries or clearer rules there too.
7. `npm test`, then commit `api/_lib/puzzles.json`, `content/reviews/D.md` and `content/LESSONS.md` and push to `main`.

The review files are the audit trail: every change to an answer list made from player data should be traceable to a line in one of them.
