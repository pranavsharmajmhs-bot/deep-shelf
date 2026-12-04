// Sound effects for the Instagram Reels: ticks for the countdown, chimes for the answer ladder, a
// few whooshes and pops, and a hardstyle kit (kick, reverse bass, clap, hat, snare roll, riser,
// impact) for the edit-style Dive reels. Everything is synthesized here, so the sound is original.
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
  // ---- the hardstyle kit for the edit-style "Dive" reels (social/dive.html) ----
  // A hardstyle kick: a click, a fast pitch drop, then a distorted tail tuned to A1.
  // n = 1 muffles it (the build before the drop).
  kick(buf, at, n) {
    const len = Math.floor(RATE * 0.36), rnd = noise(at + 3);
    let ph = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / RATE, f = 55 + 520 * Math.exp(-x * 38);
      ph += TAU * f / RATE;
      const tail = Math.tanh(Math.sin(ph) * (2.5 + 5 * Math.min(1, x * 30)));
      const env = Math.min(1, x * 2000) * (x < 0.3 ? 1 : Math.max(0, 1 - (x - 0.3) / 0.06)) * (0.75 + 0.25 * Math.exp(-x * 9));
      let v = tail * env * 0.8 + rnd() * Math.exp(-x * 350) * 0.6;
      if (n) { lp += (v - lp) * 0.06; v = lp * 0.55; }
      buf[at + i] += v;
    }
  },
  // the reverse bass between kicks: the kick's tail swelling up, then cut
  rbass(buf, at) {
    const len = Math.floor(RATE * 0.17);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const x = i / RATE; ph += TAU * 55 / RATE;
      buf[at + i] += Math.tanh(Math.sin(ph) * 5) * Math.pow(x / 0.17, 2) * 0.45;
    }
  },
  // a layered clap: three quick noise bursts, then a short room tail
  clap(buf, at) {
    const len = Math.floor(RATE * 0.16), rnd = noise(at + 11);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / RATE, burst = x < 0.03 ? Math.exp(-((x % 0.01) * 400)) : Math.exp(-(x - 0.03) * 28);
      const w = rnd(); lp += (w - lp) * 0.25;
      buf[at + i] += (w - lp) * burst * 0.8;
    }
  },
  hat(buf, at) {
    const len = Math.floor(RATE * 0.04), rnd = noise(at + 5);
    let lp = 0;
    for (let i = 0; i < len; i++) { const w = rnd(); lp += (w - lp) * 0.5; buf[at + i] += (w - lp) * Math.exp(-i / RATE * 110) * 0.35; }
  },
  // one hit of the snare roll that climbs into the drop
  snare(buf, at, n) {
    const len = Math.floor(RATE * 0.09), rnd = noise(at + 17);
    for (let i = 0; i < len; i++) {
      const x = i / RATE;
      buf[at + i] += (rnd() * 0.7 + Math.sin(TAU * 190 * x) * 0.3) * Math.exp(-x * 40) * (0.18 + 0.3 * (n || 0));
    }
  },
  // a riser over n seconds: noise opening up plus a tone sweeping up
  riser(buf, at, n) {
    const secs = n || 2, len = Math.floor(RATE * secs), rnd = noise(at + 23);
    let lp = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len, cut = 0.01 + 0.5 * x * x;
      lp += (rnd() - lp) * cut; ph += TAU * (220 * Math.pow(8, x)) / RATE;
      buf[at + i] += (lp * 0.8 + Math.sin(ph) * 0.12) * x * x * 0.7;
    }
  },
  // a huge low boom for the hook and the end
  impact(buf, at) {
    const len = Math.floor(RATE * 1.6), rnd = noise(at + 29);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const x = i / RATE, f = 32 + 90 * Math.exp(-x * 14);
      ph += TAU * f / RATE;
      buf[at + i] += (Math.tanh(Math.sin(ph) * 3) * Math.exp(-x * 2.2) + rnd() * Math.exp(-x * 18) * 0.5) * 0.95;
    }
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

function synth(cues, seconds, top = 0.708) {
  const n = Math.ceil(RATE * seconds) + RATE * 2; // room for the last bell to ring out, trimmed below
  const buf = new Float32Array(n);
  for (const c of cues) {
    const at = Math.floor(c.t * RATE);
    if (c.kind === "tick" || c.kind === "tickHi") VOICES.tick(buf, at, c.n, c.kind === "tickHi");
    else if (VOICES[c.kind]) VOICES[c.kind](buf, at, c.n);
  }
  const out = buf.subarray(0, Math.ceil(RATE * seconds));
  // gentle limiter, then peak at `top` (-3 dBFS unless a page asks for less), then a short fade at the very end
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] = Math.tanh(out[i] * 1.2); peak = Math.max(peak, Math.abs(out[i])); }
  const g = peak ? top / peak : 1, fade = Math.floor(RATE * 0.25);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, (out.length - i) / fade);
  return out;
}

// 16-bit stereo WAV (the same signal on both channels; the music is stereo anyway).
function writeWav(file, cues, seconds, top) {
  const s = synth(cues, seconds, top), frames = s.length;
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
