// Shared pieces for the edit-style Reels (loot, tierlist, bold, boss, rarer, chat): the 150 BPM beat
// grid, our own hardstyle beat as sound cues, the "slam" that brings words in on a beat, and the
// looks that keep two Reels of one format from matching.
// Like every Reel page, nothing moves on its own: render-posts.js calls REEL.seek(t) per frame.
(function () {
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const outCubic = (x) => 1 - Math.pow(1 - x, 3);
  const outBack = (x) => { const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const BPM = 150, B = 60 / BPM; // one beat = 0.4 s, hardstyle's tempo

  function makeHash(seed) {
    const S = (seed || 7) * 97;
    return (a, b, c) => {
      let x = (a * 374761393 + b * 668265263 + c * 2147483647 + S * 1442695041) | 0;
      x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16;
      return (x >>> 0) / 4294967296;
    };
  }

  // A beat grid with a muffled build, a snare roll into the drop, then kick / bass / hat / clap
  // until `last`, and impacts on the given beats. Used only when a Reel carries our own beat.
  function grid(drop, last, hits = []) {
    const at = (beat) => beat * B, sfx = [];
    const cue = (beat, kind, n = 0) => sfx.push({ t: +at(beat).toFixed(3), kind, n });
    cue(0, "impact");
    for (let b = 2; b < drop; b++) cue(b, "kick", 1);
    cue(drop - 4, "riser", +(4 * B).toFixed(2));
    for (let i = 0; i < 8; i++) cue(drop - 2 + i * 0.25, "snare", i / 8);
    for (let b = drop; b < last; b++) { cue(b, "kick"); cue(b + 0.5, "rbass"); cue(b + 0.5, "hat"); if ((b - drop) % 2 === 1) cue(b, "clap"); }
    [drop, ...hits, last].forEach((b) => cue(b, "impact"));
    const kickPhase = (t) => { const b = t / B; return b < 2 ? 9 : (b - Math.floor(b)) * B; };
    const inDrop = (t) => t >= at(drop) && t < at(last) + 0.2;
    const punch = (t) => (inDrop(t) ? Math.exp(-kickPhase(t) * 12) : 0);
    return { at, sfx, kickPhase, inDrop, punch };
  }

  // A word that slams in at beat `from` (big, tilted, with a red/cyan split) and holds until `until`.
  function slam(el, t, g, from, until, big = 2) {
    const a = g.at(from), b = g.at(until);
    if (t < a || t >= b) { el.style.opacity = 0; return false; }
    const x = clamp((t - a) / 0.13), out = clamp((t - (b - 0.06)) / 0.06), wob = g.punch(t);
    el.style.opacity = 1 - out;
    el.style.transform = `scale(${(big - (big - 1) * outBack(x) + wob * 0.05).toFixed(3)}) rotate(${((1 - x) * -5).toFixed(2)}deg)`;
    const sp = Math.round((1 - x) * 16 + wob * 8);
    el.style.filter = sp ? `drop-shadow(${sp}px 0 0 rgba(224,82,63,.8)) drop-shadow(${-sp}px 0 0 rgba(79,214,224,.8))` : "none";
    return true;
  }

  // ---------- looks ----------
  // Pranav (Dec 3): no two Reels should look the same or feel copy-pasted. render-posts.js gives
  // every Reel a look number that goes up by one each time its format is used, and a page picks
  // each of its choices (colours, backdrop, wording, ending) with pick(). Lists of different
  // lengths make the combinations run a long time before one comes back, and the next Reel of a
  // format always differs from the last in every choice.
  const pick = (list, look, salt = 0) => list[((((look | 0) + salt) % list.length) + list.length) % list.length];
  const PALETTES = [
    { name: "grape", ink: "#120e1f", field: "#3a2363", hi: "#b98cff" },
    { name: "teal", ink: "#061a1a", field: "#0f5a54", hi: "#5fe0c8" },
    { name: "cherry", ink: "#1c0710", field: "#77203a", hi: "#ff7aa2" },
    { name: "cobalt", ink: "#0a1230", field: "#21408f", hi: "#7fb0ff" },
    { name: "moss", ink: "#0e180a", field: "#2f5d22", hi: "#a6e06a" },
    { name: "ember", ink: "#1d0e05", field: "#8a3b12", hi: "#ffa24a" },
    { name: "graphite", ink: "#111216", field: "#3b3f48", hi: "#d7dbe3" },
  ];
  // How a Reel ends: most end on their punchline with just the handle, so they play like a clip
  // rather than an ad; every third one ends on the Deep Shelf card.
  const outro = (look) => ((look | 0) % 3 === 0 ? "card" : "punch");
  // The Deep Shelf card (the "card" ending) and the handle (the "punch" ending), as HTML.
  const card = (line, ink = "#120e1f") => `
    <div style="font-size:150px;color:#f2c14e;text-shadow:8px 8px 0 ${ink},16px 16px 0 rgba(0,0,0,.5)">Deep Shelf</div>
    <div style="font-family:'Jersey 10',monospace;font-weight:400;font-size:66px;color:#f3e7c9;margin:40px 0 60px;text-shadow:4px 4px 0 ${ink}">${line}</div>
    <div style="display:inline-block;background:#f3e7c9;color:${ink};padding:22px 40px;font-size:96px;text-shadow:none;box-shadow:0 0 0 8px ${ink},14px 18px 0 0 rgba(0,0,0,.55)">deepshelf.io</div>
    <div style="font-family:'Jersey 10',monospace;font-weight:400;font-size:66px;color:#f3e7c9;margin-top:56px;text-shadow:4px 4px 0 ${ink}">free. no app. no sign-up.</div>`;
  const handle = (ink = "#120e1f") => `<div style="position:absolute;left:0;right:0;top:1470px;text-align:center;font-family:'Jersey 10',monospace;font-size:52px;color:#fbf6e9;opacity:.85;text-shadow:4px 4px 0 ${ink}">@playdeepshelf</div>`;

  window.Kit = { clamp, outCubic, outBack, esc, B, makeHash, grid, slam, pick, PALETTES, outro, card, handle };
})();
