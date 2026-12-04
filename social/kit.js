// Shared pieces for the edit-style Reels (tierlist.html, bold.html): the 150 BPM beat grid, our
// own hardstyle beat as sound cues, and the "slam" that brings words in on a beat.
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

  window.Kit = { clamp, outCubic, outBack, esc, B, makeHash, grid, slam };
})();
