// Deep Shelf scene: a pixel-art library drawn on a small canvas and scaled up with
// crisp pixels. The camera sinks one shelf for every 10 points you score.
(function () {
  "use strict";

  // ---------- sprites ----------
  // Each sprite is rows of characters; each character is a palette key ('.' is clear).
  const PAL = {
    k: "#120e1f", K: "#2a2238", w: "#fbf6e9", W: "#d8cfb8",
    g: "#6cc04a", G: "#2f7a35", p: "#f08aa0",
    o: "#e08a2e", O: "#9c5a1c", y: "#f2c14e", Y: "#b5832a",
    r: "#c8423b", b: "#3f6fb5", n: "#3f9a5b", s: "#cfc6b8", S: "#8d8496",
    f: "#ffd36b", F: "#ff8a3d", c: "#efe6d2",
    N: "#2a6b3f", B: "#2b4a80", R: "#8a2a25", q: "#3a2363", Q: "#24143f",
  };
  const WORM = [
    [
      "....GGGGG...",
      "...GgggggG..",
      "..Ggggggggg.",
      "..kkkkgkkkk.",
      "..kwwkkkwwk.",
      "..kwkkgkwkk.",
      "..Gkkggkkgg.",
      "..Ggggppgg..",
      "...GggggG...",
      "...GggggG...",
      "..GggggG....",
      "..GgggG.....",
      "...GGG......",
    ],
    [
      "............",
      "....GGGGG...",
      "...GgggggG..",
      "..Ggggggggg.",
      "..kkkkgkkkk.",
      "..kwwkkkwwk.",
      "..kwkkgkwkk.",
      "..Gkkggkkgg.",
      "..Ggggppgg..",
      "...GggggG...",
      "....GggggG..",
      "....GgggggG.",
      ".....GGGG...",
    ],
  ];
  const CAT = [
    "..k.k.......",
    ".kokok......",
    ".koookkkkkk.",
    ".kokoooooook",
    "..kooooooook",
    "...kkkkkkkk.",
  ];
  const SKULL = [".sss.", "sksks", "sssss", ".sSs.", ".s.s."];
  const PLANT = ["..n.n.", ".nnnn.", "n.nn.n", "..nn..", ".OOOO.", ".OooO.", "..OO.."];
  const CANDLE = ["c", "c", "c", "c", "c", "W"];
  const FLAME = [[".f.", "fFf", ".F."], [".f.", ".Ff", ".F."], ["..f", "fF.", ".F."]];

  function drawSprite(ctx, rows, x, y, flip) {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      for (let i = 0; i < row.length; i++) {
        const ch = row[flip ? row.length - 1 - i : i];
        if (ch === ".") continue;
        ctx.fillStyle = PAL[ch];
        ctx.fillRect(x + i, y + j, 1, 1);
      }
    }
  }

  // Turns a sprite into inline SVG (one rect per run of same-coloured pixels), so the
  // page needs no image files and the icons stay crisp at any size.
  function spriteSVG(rows, cls) {
    const h = rows.length, w = rows[0].length;
    let out = "";
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w;) {
        const ch = row[x];
        if (ch === ".") { x++; continue; }
        let e = x + 1;
        while (e < w && row[e] === ch) e++;
        out += '<rect x="' + x + '" y="' + y + '" width="' + (e - x) + '" height="1" fill="' + PAL[ch] + '"/>';
        x = e;
      }
    }
    return '<svg class="' + (cls || "px") + '" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h +
      '" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' + out + "</svg>";
  }
  const HOURGLASS = [
    "YYYYYYY",
    ".kyyyk.",
    ".kyyyk.",
    "..kyk..",
    "...k...",
    "..k.k..",
    ".k.y.k.",
    ".kyyyk.",
    "YYYYYYY",
  ];

  // Book icons, one per rarity tier, plus an empty dashed slot for a miss. Each is
  // drawn on a 12x14 grid: a page block behind, the cover in front, then its trim.
  function bookIcon(cover, spine, pagesOff, trim) {
    const g = Array.from({ length: 14 }, () => Array(12).fill("."));
    const rect = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = c; };
    const dot = (pts, c) => pts.forEach(([x, y]) => (g[y][x] = c));
    const o = pagesOff;
    rect(o, o, 10, 12, "k"); rect(o + 1, o + 1, 8, 10, "c");
    for (let j = o + 2; j < o + 11; j += 2) g[j][o + 8] = "W";
    rect(0, 0, 10, 12, "k"); rect(1, 1, 8, 10, cover); rect(1, 1, 1, 10, spine);
    trim(rect, dot);
    return g.map((r) => r.join(""));
  }
  const ICONS = {
    // Paperback: thin and plain, with a printed title block
    0: bookIcon("o", "O", 1, (rect) => { rect(3, 3, 5, 1, "w"); rect(3, 5, 3, 1, "w"); }),
    // Library Copy: a call-number sticker
    1: bookIcon("n", "N", 2, (rect) => { rect(3, 2, 5, 1, "y"); rect(3, 7, 5, 3, "w"); rect(4, 8, 3, 1, "k"); }),
    // Hardcover: gold bands and a stamped title
    2: bookIcon("b", "B", 2, (rect) => { rect(2, 2, 7, 1, "y"); rect(2, 9, 7, 1, "y"); rect(4, 4, 3, 3, "y"); rect(5, 5, 1, 1, "b"); }),
    // Signed Copy: gold bands and a signature scrawled across the cover
    3: bookIcon("r", "R", 2, (rect, dot) => { rect(2, 2, 7, 1, "y"); rect(2, 9, 7, 1, "y"); dot([[2, 6], [3, 5], [4, 6], [4, 7], [5, 5], [6, 6], [7, 5], [8, 4]], "w"); }),
    // First Edition: dark cloth, a gold frame and a jewel
    4: bookIcon("q", "Q", 2, (rect, dot) => {
      rect(2, 1, 7, 1, "y"); rect(2, 10, 7, 1, "y"); rect(2, 1, 1, 10, "y"); rect(8, 1, 1, 10, "y");
      dot([[5, 3], [4, 4], [5, 4], [6, 4], [3, 5], [4, 5], [6, 5], [7, 5], [4, 6], [5, 6], [6, 6], [5, 7]], "y");
      dot([[5, 5]], "f"); dot([[4, 5], [6, 5]], "Y");
    }),
    miss: [
      "kk.kk.kk.k..", "............", "k........k..", "k........k..", "............",
      "k........k..", "k........k..", "............", "k........k..", "k........k..",
      "............", "kk.kk.kk.k..", "............", "............",
    ],
  };

  // ---------- world ----------
  const ROW = 26;           // art pixels per shelf row
  const PLANK = 4;
  const BAY = 58;           // distance between bookcase posts
  const CEIL = 84;          // height of the ceiling area above shelf 0
  const BOOKS = ["#7a2e2a", "#2f5d4a", "#2b3f6b", "#8a6a2a", "#5b2f5e", "#a0522d", "#3d6b6b", "#6b2f2f", "#4a5a2a", "#33335a", "#9a7b4f", "#704214", "#b04a3a", "#2e6e8e"];

  function rng(seed) {
    let s = (seed * 2654435761) % 2147483647; if (s <= 0) s += 2147483646;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v * (1 + amt))));
    return "rgb(" + f(n >> 16) + "," + f((n >> 8) & 255) + "," + f(n & 255) + ")";
  }

  // Two layers: the library itself (canvas), which scrolls smoothly by sub-pixel amounts,
  // and a front layer (fg) for the darkness, the bookworm and the dust, which stays put.
  // WH is one row taller than the screen so the scrolled layer never shows a gap.
  let canvas, ctx, fg, fctx, dark, dctx, lantern, W = 0, H = 0, WH = 0, PX = 4;
  let camY = -CEIL, target = -CEIL, frame = 0, lastT = 0, acc = 0, drawnTop = null, reduce = false;
  const TICK = 66; // sprite frames (worm, flames, stars, dust) advance about 15 times a second
  const motes = [];

  function resize() {
    PX = window.innerWidth < 520 ? 3 : 4;
    W = Math.ceil(window.innerWidth / PX); H = Math.ceil(window.innerHeight / PX); WH = H + 1;
    canvas.width = W; canvas.height = WH;
    canvas.style.width = W * PX + "px"; canvas.style.height = WH * PX + "px";
    fg.width = W; fg.height = H;
    fg.style.width = W * PX + "px"; fg.style.height = H * PX + "px";
    dark.width = W; dark.height = H;
    ctx.imageSmoothingEnabled = false; fctx.imageSmoothingEnabled = false;
    drawnTop = null;
    motes.length = 0;
    const r = rng(7);
    for (let i = 0; i < 26; i++) motes.push({ x: r() * W, y: r() * H, v: 0.08 + r() * 0.18, a: 0.2 + r() * 0.5 });
    buildLantern();
  }

  // Precomputed, dithered circle of light around the bookworm.
  function buildLantern() {
    const R = Math.max(34, Math.min(W, H) * 0.42);
    lantern = document.createElement("canvas");
    const size = Math.ceil(R * 2.2);
    lantern.width = lantern.height = size;
    const l = lantern.getContext("2d");
    l.fillStyle = "#000";
    const c = size / 2;
    const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / R;
      const keep = d < 0.55 ? 1 : d < 1 ? 1 - (d - 0.55) / 0.45 : 0;
      if (keep > bayer[y & 3][x & 3] / 16) l.fillRect(x, y, 1, 1);
    }
  }

  function drawCeiling(sy) {
    // wall
    ctx.fillStyle = "#1c1430"; ctx.fillRect(0, sy, W, CEIL);
    // arched window with a night sky
    const ww = Math.min(44, Math.floor(W * 0.36)), wx = Math.floor(W / 2 - ww / 2), wy = sy + 10, wh = CEIL - 26;
    ctx.fillStyle = "#3b2417"; ctx.fillRect(wx - 3, wy - 1, ww + 6, wh + 4);
    ctx.fillStyle = "#16234a"; ctx.fillRect(wx, wy + 2, ww, wh);
    ctx.fillStyle = "#1f3266"; ctx.fillRect(wx, wy + 2 + Math.floor(wh * 0.6), ww, Math.ceil(wh * 0.4));
    // arch top: step the corners
    ctx.fillStyle = "#3b2417";
    for (let i = 0; i < 6; i++) { ctx.fillRect(wx, wy + 2 + i, 6 - i, 1); ctx.fillRect(wx + ww - 6 + i, wy + 2 + i, 6 - i, 1); }
    // moon
    ctx.fillStyle = "#fbf1c7";
    const mx = wx + ww - 13, my = wy + 9;
    [[1, 0, 4], [0, 1, 6], [0, 2, 6], [0, 3, 6], [0, 4, 6], [1, 5, 4]].forEach(([dx, dy, w]) => ctx.fillRect(mx + dx, my + dy, w, 1));
    ctx.fillStyle = "#16234a"; ctx.fillRect(mx + 3, my + 1, 3, 4);
    // stars
    const r = rng(3);
    for (let i = 0; i < 12; i++) {
      const x = wx + 2 + Math.floor(r() * (ww - 4)), y = wy + 4 + Math.floor(r() * (wh - 8));
      const on = (Math.floor(frame / 6) + i) % 5 !== 0;
      ctx.fillStyle = on ? "#fbf6e9" : "#5a6aa0"; ctx.fillRect(x, y, 1, 1);
    }
    // window bars
    ctx.fillStyle = "#3b2417";
    ctx.fillRect(wx + Math.floor(ww / 2), wy + 2, 2, wh); ctx.fillRect(wx, wy + 2 + Math.floor(wh / 2), ww, 2);
    // sill
    ctx.fillStyle = "#5a3822"; ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 3);
    // crown molding at the top of the cases
    ctx.fillStyle = "#5a3822"; ctx.fillRect(0, sy + CEIL - 6, W, 3);
    ctx.fillStyle = "#24140c"; ctx.fillRect(0, sy + CEIL - 3, W, 3);
  }

  function drawRow(r, sy) {
    // back wall of the bookcase
    ctx.fillStyle = "#24140c"; ctx.fillRect(0, sy, W, ROW);
    ctx.fillStyle = "#2c1910";
    for (let x = 6; x < W; x += 12) ctx.fillRect(x, sy, 1, ROW - PLANK);
    const rand = rng(r * 131 + 17);
    const inner = ROW - PLANK;
    for (let bay = 0; bay * BAY < W; bay++) {
      const x0 = bay * BAY + 4, x1 = Math.min(W, (bay + 1) * BAY);
      let x = x0 + Math.floor(rand() * 2);
      // occasional decoration in this bay
      const deco = rand();
      let decoX = -1;
      if (deco < 0.16) decoX = x0 + 6 + Math.floor(rand() * (BAY - 24));
      while (x < x1 - 3) {
        if (decoX >= 0 && x >= decoX && x < decoX + 14) { x = decoX + 14; continue; }
        if (rand() < 0.06) { x += 3 + Math.floor(rand() * 4); continue; } // a gap
        const w = 3 + Math.floor(rand() * 4);
        if (x + w > x1 - 1) break;
        const h = inner - 2 - Math.floor(rand() * 8);
        const col = BOOKS[Math.floor(rand() * BOOKS.length)];
        const top = sy + inner - h;
        const lean = rand() < 0.07 && x + w + 3 < x1;
        if (lean) {
          for (let i = 0; i < h; i++) { ctx.fillStyle = i === 0 ? shade(col, 0.25) : col; ctx.fillRect(x + Math.floor((h - i) / 6), top + i, w, 1); }
          x += w + 3; continue;
        }
        ctx.fillStyle = col; ctx.fillRect(x, top, w, h);
        ctx.fillStyle = shade(col, 0.28); ctx.fillRect(x, top, 1, h);          // lit edge
        ctx.fillStyle = shade(col, -0.35); ctx.fillRect(x + w - 1, top, 1, h); // shadow edge
        if (rand() < 0.55) { ctx.fillStyle = "#c9a24a"; ctx.fillRect(x + 1, top + 2, w - 2, 1); ctx.fillRect(x + 1, top + h - 4, w - 2, 1); }
        if (w >= 5 && rand() < 0.4) { ctx.fillStyle = shade(col, 0.5); ctx.fillRect(x + 2, top + Math.floor(h / 2) - 1, 1, 3); }
        x += w;
      }
      if (decoX >= 0) {
        const kind = rand();
        const baseY = sy + inner;
        if (r === 6 && bay === 0) drawSprite(ctx, CAT, decoX, baseY - CAT.length);
        else if (r > 24 && kind < 0.35) drawSprite(ctx, SKULL, decoX + 3, baseY - SKULL.length);
        else if (kind < 0.55) { drawSprite(ctx, CANDLE, decoX + 5, baseY - CANDLE.length); drawSprite(ctx, FLAME[Math.floor(frame / 3 + r) % 3], decoX + 4, baseY - CANDLE.length - 3); }
        else if (kind < 0.8) drawSprite(ctx, PLANT, decoX + 3, baseY - PLANT.length);
        else { // a small stack of books lying flat
          for (let i = 0; i < 3; i++) { const c = BOOKS[(r + i * 5) % BOOKS.length]; ctx.fillStyle = c; ctx.fillRect(decoX + 1 + i, baseY - 3 * (i + 1), 11 - i * 2, 3); ctx.fillStyle = "#efe6d2"; ctx.fillRect(decoX + 1 + i, baseY - 3 * (i + 1) + 1, 1, 1); }
        }
      }
      // cobwebs in the deep stacks
      if (r > 16 && rand() < 0.35) {
        ctx.fillStyle = "rgba(220,215,230,0.35)";
        for (let i = 0; i < 6; i++) { ctx.fillRect(x0 + i, sy + i, 1, 1); ctx.fillRect(x0, sy + i, 1, 1); ctx.fillRect(x0 + i, sy, 1, 1); }
      }
    }
    // shelf plank
    ctx.fillStyle = "#6b4428"; ctx.fillRect(0, sy + inner, W, 1);
    ctx.fillStyle = "#4e301c"; ctx.fillRect(0, sy + inner + 1, W, PLANK - 2);
    ctx.fillStyle = "#1a0e08"; ctx.fillRect(0, sy + inner + PLANK - 1, W, 1);
    // bookcase posts
    for (let bay = 0; bay * BAY < W; bay++) {
      const px = bay * BAY;
      ctx.fillStyle = "#4e301c"; ctx.fillRect(px, sy, 4, ROW);
      ctx.fillStyle = "#6b4428"; ctx.fillRect(px, sy, 1, ROW);
      ctx.fillStyle = "#24140c"; ctx.fillRect(px + 3, sy, 1, ROW);
    }
    // little brass shelf number every 5 shelves
    if (r > 0 && r % 5 === 0) {
      ctx.fillStyle = "#c9a24a"; ctx.fillRect(6, sy + inner + 1, 9, 2);
      ctx.fillStyle = "#7a5a1a"; ctx.fillRect(7, sy + inner + 1, 7, 1);
    }
  }

  function drawLadder(top) {
    const lx = W - 16;
    ctx.fillStyle = "#8a5a32";
    ctx.fillRect(lx, 0, 2, WH); ctx.fillRect(lx + 8, 0, 2, WH);
    ctx.fillStyle = "#b07a46";
    ctx.fillRect(lx, 0, 1, WH); ctx.fillRect(lx + 8, 0, 1, WH);
    ctx.fillStyle = "#6b4428";
    const off = ((-top % 6) + 6) % 6;
    for (let y = off; y < WH; y += 6) ctx.fillRect(lx + 2, y, 6, 1);
    if (top < 0) { ctx.fillStyle = "#1c1430"; ctx.fillRect(lx - 1, 0, 12, Math.max(0, Math.min(WH, -top - 6))); }
  }

  function drawWorld(top) {
    ctx.fillStyle = "#120e1f"; ctx.fillRect(0, 0, W, WH);
    if (top < 0) drawCeiling(-CEIL - top);
    const r0 = Math.max(0, Math.floor(top / ROW)), r1 = Math.floor((top + WH) / ROW);
    for (let r = r0; r <= r1; r++) drawRow(r, r * ROW - top);
    drawLadder(top);
  }

  function drawFront(moving) {
    fctx.clearRect(0, 0, W, H);
    // the bookworm, riding the ladder
    const wy = Math.max(Math.round(H * 0.15), Math.round(-camY) + 2);
    const climbing = moving && !reduce;
    const wf = climbing ? Math.floor(frame / 2) % 2 : Math.floor(frame / 8) % 2;
    // darkness grows with depth, with a dithered lantern glow around the worm
    const depth = Math.max(0, camY / ROW);
    const a = Math.min(0.82, depth / 50 * 0.82);
    if (a > 0.02) {
      dctx.globalCompositeOperation = "source-over";
      dctx.clearRect(0, 0, W, H);
      dctx.fillStyle = "rgba(8,5,18," + a.toFixed(3) + ")"; dctx.fillRect(0, 0, W, H);
      dctx.globalCompositeOperation = "destination-out";
      dctx.drawImage(lantern, Math.round(W - 12 - lantern.width / 2), Math.round(wy + 6 - lantern.height / 2));
      fctx.drawImage(dark, 0, 0);
    }
    drawSprite(fctx, WORM[wf], W - 18, wy, false);
    // dust motes
    if (!reduce) for (const m of motes) {
      fctx.fillStyle = "rgba(255,235,190," + m.a + ")"; fctx.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
    }
  }

  // Runs every display frame so the camera glides, but the sprites only change frame on
  // each TICK, exactly as before. Nothing is redrawn when nothing has changed.
  function render(t) {
    if (!canvas) return;
    requestAnimationFrame(render);
    const dt = lastT ? Math.min(100, t - lastT) : TICK;
    lastT = t;
    acc += dt;
    let ticked = false;
    while (acc >= TICK) {
      acc -= TICK; frame++; ticked = true;
      if (!reduce) for (const m of motes) {
        m.y -= m.v; m.x += Math.sin((frame + m.y) / 20) * 0.08;
        if (m.y < 0) { m.y = H; m.x = Math.random() * W; }
      }
    }
    const before = camY;
    if (reduce) camY = target;
    else {
      camY += (target - camY) * (1 - Math.pow(0.84, dt / TICK));
      if (Math.abs(target - camY) < 0.02) camY = target;
    }
    const moving = Math.abs(target - camY) > 0.5;
    if (!ticked && camY === before && drawnTop !== null) return;

    const top = Math.floor(camY), frac = camY - top;
    if (ticked || top !== drawnTop) { drawWorld(top); drawnTop = top; }
    canvas.style.transform = frac ? "translate3d(0," + (-frac * PX).toFixed(2) + "px,0)" : "";
    drawFront(moving);
  }

  window.Scene = {
    init(el) {
      canvas = el; ctx = canvas.getContext("2d");
      fg = document.createElement("canvas"); fg.className = "scene-fg"; fg.setAttribute("aria-hidden", "true");
      canvas.after(fg); fctx = fg.getContext("2d");
      dark = document.createElement("canvas"); dctx = dark.getContext("2d");
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      resize();
      window.addEventListener("resize", resize);
      requestAnimationFrame(render);
    },
    // depth in shelves; -1 shows the ceiling and window
    setDepth(shelves) {
      target = shelves < 0 ? -CEIL : shelves * ROW - Math.round(H * 0.18);
    },
    // inline SVG markup for a tier's book (0-4, or "miss"), the bookworm, or the hourglass
    icon(key, cls) { return spriteSVG(ICONS[key], cls); },
    worm(cls, f) { return spriteSVG(WORM[f ? 1 : 0], cls); },
    hourglass(cls) { return spriteSVG(HOURGLASS, cls); },
  };
})();
