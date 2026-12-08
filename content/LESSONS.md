# Lessons for writing Deep Shelf puzzles

What reviews of real games (and of the lists themselves) have taught us. Read this before writing or reviewing puzzles, and add one line when a review shows a new pattern. Each line says what to do, then why.

- Be generous about where a famous animal character comes from. For dog, cat, pig, bear and mouse prompts, accept cartoon characters who also appear in comics or books (Scooby-Doo, Pluto, Simba), or say plainly in the prompt that they don't count. Players type them first, and rejecting them feels unfair. (2026-12-03, list check)
- A near-miss must not match a real answer. "Piggy" counts as Miss Piggy, so it can't also be listed as "the boy from Lord of the Flies". The tests catch this. (2026-12-03, list check)
- Put the boundary in `rule`, not just in your head. "Characters only from this book" or "Giants don't count" stops the most common arguments before they start. (2026-12-03, list check)
- Make lists deep enough that niche answers count: complete closed sets, and 100 to 300 answers for open prompts. A reader who names a real but obscure answer and hears "not on this shelf" feels cheated, and the rare answers are the whole point of the game. (2026-12-03, Pranav)
- When two different answers look alike (Deathstroke and Lady Deathstrike, Supergirl and Stargirl), list both. The typo matcher would otherwise send one to the other. `scripts/add-answers.js` flags these as skips. (2026-12-03, list check)
- Check what a bare generic word (the prompt's own animal or title word: "lion", "wolf") matches, and point it at the famous answer with an explicit spelling. On people prompts every single name word is a match key, so "lion" scored The Stone Lion (First Edition) for 12 of 33 players instead of Aslan. Explicit spellings beat word keys, but `add-answers.js` drops them as taken, so edit puzzles.json directly. (2026-12-06, review)
- When a cast's animals are named by or known as their species (Kanga the kangaroo, Rabbit, Bagheera the panther), add the species word and its everyday synonyms as spellings of the best-known one. Players typed "kangaroo" and "bunny" on the Pooh prompt and got nothing. (2026-12-07, review)
