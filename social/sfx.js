// Sound effects for the Instagram Reels: ticks for the countdown, chimes for the answer ladder, and
// a few whooshes and pops. Everything is synthesized here, so the reel's own sound is original.
// The music comes from Instagram's library and is attached when the reel is posted
// (see api/_lib/instagram.js), so it is never baked into the video file.
//
//   writeWav(file, cues, seconds)   cues: [{t, kind, n}] from social/reel.html
"use strict";
const fs = require("fs");

const RATE = 48000;
const TAU = Math.PI * 2;
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

// A tiny seeded noise source, so the same reel always renders the same sound.
function noise(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

// Each voice adds into the buffer at sample offset `at`.
const VOICES = {
  // a dry wooden tick (the clock)
  tick(buf, at, n, hi) {
    const f = hi ? 2350 : 1750, len = Math.floor(RATE * 0.06), rnd = noise(at);
    for (let i = 0; i < len; i++) {
      const x = i / RATE, env = Math.exp(-x * 90);
      buf[at + i] += (Math.sin(TAU * f * x) * 0.5 + Math.sin(TAU * f * 1.5 * x) * 0.2 + rnd() * 0.35 * Math.exp(-x * 400)) * env * (hi ? 0.75 : 0.55);
    }
  },
  // time's up: two bright bell notes
  time(buf, at) { VOICES.bell(buf, at, midi(79), 0.55); VOICES.bell(buf, at + Math.floor(RATE * 0.16), midi(84), 0.6); },
  // a bell partial stack with a long decay
  bell(buf, at, f, amp = 0.5, decay = 2.2) {
    const len = Math.floor(RATE * 1.6), parts = [[1, 1], [2.0, 0.45], [3.01, 0.22], [4.17, 0.12]];
    for (let i = 0; i < len; i++) {
      const x = i / RATE, env = Math.min(1, x * 400) * Math.exp(-x * decay);
      let v = 0;
      for (const [m, a] of parts) v += Math.sin(TAU * f * m * x) * a * Math.exp(-x * (m - 1) * 1.5);
      buf[at + i] += v * env * amp;
    }
  },
  // the answer ladder climbs a C major arpeggio, Paperback to First Edition
  chime(buf, at, n) { VOICES.bell(buf, at, midi([72, 76, 79, 84, 88][n] || 72), 0.42 + n * 0.04); },
  // a soft low knock when the common answer lands
  thud(buf, at) {
    const len = Math.floor(RATE * 0.35);
    for (let i = 0; i < len; i++) {
      const x = i / RATE, f = 140 * Math.exp(-x * 6) + 55;
      buf[at + i] += Math.sin(TAU * f * x) * Math.exp(-x * 11) * 0.9;
    }
  },
  // a quick rising sparkle of high notes for the First Edition
  sparkle(buf, at) {
    [84, 88, 91, 96, 100, 103].forEach((m, k) => {
      const start = at + Math.floor(RATE * 0.045 * k), f = midi(m), len = Math.floor(RATE * 0.5);
      for (let i = 0; i < len; i++) { const x = i / RATE; buf[start + i] += Math.sin(TAU * f * x) * Math.exp(-x * 9) * 0.16; }
    });
  },
  // a short pop for the call to action
  pop(buf, at) {
    const len = Math.floor(RATE * 0.09);
    for (let i = 0; i < len; i++) { const x = i / RATE, f = 600 + 900 * (x / 0.09); buf[at + i] += Math.sin(TAU * f * x) * Math.exp(-x * 40) * 0.45; }
  },
  // filtered noise swelling and fading, like a page turning
  whoosh(buf, at) {
    const len = Math.floor(RATE * 0.45), rnd = noise(at + 7);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len, cut = 0.02 + 0.25 * Math.sin(Math.PI * x);
      lp += (rnd() - lp) * cut;
      buf[at + i] += lp * Math.sin(Math.PI * x) * 0.9;
    }
  },
};

function synth(cues, seconds) {
  const n = Math.ceil(RATE * seconds) + RATE * 2; // room for the last bell to ring out, trimmed below
  const buf = new Float32Array(n);
  for (const c of cues) {
    const at = Math.floor(c.t * RATE);
    if (c.kind === "tick" || c.kind === "tickHi") VOICES.tick(buf, at, c.n, c.kind === "tickHi");
    else if (VOICES[c.kind]) VOICES[c.kind](buf, at, c.n);
  }
  const out = buf.subarray(0, Math.ceil(RATE * seconds));
  // gentle limiter, then peak at -3 dBFS, then a short fade at the very end
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] = Math.tanh(out[i] * 1.2); peak = Math.max(peak, Math.abs(out[i])); }
  const g = peak ? 0.708 / peak : 1, fade = Math.floor(RATE * 0.25);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, (out.length - i) / fade);
  return out;
}

// 16-bit stereo WAV (the same signal on both channels; the music is stereo anyway).
function writeWav(file, cues, seconds) {
  const s = synth(cues, seconds), frames = s.length;
  const b = Buffer.alloc(44 + frames * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + frames * 4, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const v = Math.max(-32768, Math.min(32767, Math.round(s[i] * 32767)));
    b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4);
  }
  fs.writeFileSync(file, b);
}

module.exports = { writeWav, RATE };
