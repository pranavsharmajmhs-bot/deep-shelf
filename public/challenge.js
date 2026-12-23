// Friend challenges. A shared link carries the sender's result and nothing else:
//   /?vs=23-x10x2   shelf No. 23, one character per prompt (a tier 0-4, or x for a miss)
// No name, id or answer is in the link, and nothing is stored on the server. Loaded before
// app.js in the browser and by the tests in Node.
(function (root) {
  "use strict";
  const PTS = [10, 25, 50, 75, 100];
  const LINK = /^([1-9]\d{0,4})-([0-4x]{5})$/;
  const MAX = 5; // friends kept per day, newest first

  const shelvesOf = (tiers) => Math.round([...tiers].reduce((s, c) => s + (PTS[c] || 0), 0) / 10);
  const encode = (number, results) => number + "-" + results.map((r) => (r && r.tier != null ? r.tier : "x")).join("");
  // Returns {n, t, shelves}, or null for anything that isn't one of our links.
  function decode(text) {
    const m = LINK.exec(String(text || ""));
    return m ? { n: Number(m[1]), t: m[2], shelves: shelvesOf(m[2]) } : null;
  }

  // Adds an opened challenge to today's list. `saved` is {date, list} from the browser; lists from
  // other days are dropped, so an old link kept in a tab or bookmark stops nagging. `seen` holds
  // recent codes from earlier days for the same reason. Returns {date, list, seen, added}.
  function remember(saved, date, code, mine) {
    const ok = saved && typeof saved === "object" && Array.isArray(saved.list);
    const old = ok ? saved.list.filter((c) => decode(c)) : [];
    const past = ok && Array.isArray(saved.seen) ? saved.seen.filter((c) => decode(c)) : [];
    const sameDay = ok && saved.date === date;
    const list = sameDay ? old : [];
    const seen = (sameDay ? past : old.concat(past)).slice(0, 30);
    const added = !!decode(code) && code !== mine && !list.includes(code) && !seen.includes(code);
    return { date, list: (added ? [code] : []).concat(list).slice(0, MAX), seen, added };
  }

  // One line on how you did against today's friends.
  function verdict(mine, friends) {
    const best = Math.max(...friends.map((f) => f.shelves)), many = friends.length > 1, gap = Math.abs(mine - best);
    const shelves = gap + (gap === 1 ? " shelf" : " shelves");
    if (gap === 0) return many ? "Tied for the deepest" : "Dead even";
    if (mine > best) return many ? `You're the deepest by ${shelves}` : `You won by ${shelves}`;
    return many ? `The deepest friend beat you by ${shelves}` : `Your friend won by ${shelves}`;
  }

  const api = { encode, decode, remember, verdict, shelvesOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Challenge = api;
})(typeof window !== "undefined" ? window : globalThis);
