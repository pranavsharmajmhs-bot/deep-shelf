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
    a: "#b5643a", A: "#7a3f22", d: "#3a2216",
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
  const TALL_CANDLE = [".c.", ".c.", ".c.", ".cW", ".c.", ".c.", ".c.", ".c.", "YYY"];
  const MUG = ["rrrr..", "rrrrr.", "rrrr.r", "rrrrr.", "RrrR.."];
  const GLOBE = ["..bbb..", ".bnnbb.", "bbnbbnb", "bnnbbbb", ".bbbnb.", "..bbb..", "...Y...", ".YYYYY."];
  const SCROLL_LYING = ["cccccccccccc", "cWWWWWWWWWWc", "cccccccccccc"];
  const OIL_LAMP = ["...aaa...", ".aaaaaaaa", "aAAAAAAa.", ".AAAAA..."];
  const AMPHORA = ["..aaa..", "a.aaa.a", "a.aaa.a", ".aaaaa.", "aaaaaaa", "ddddddd", "aaaaaaA", "aaaaaaA", ".aaaaA.", "..aaA..", "...A..."];
  const JAR = [".aaaa.", "..aa..", ".aaaa.", "aaaaaa", "ddddda", "aaaaaA", ".aaaA.", "..AA.."];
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
    rowCache.clear();
    motes.length = 0;
    worm.x = -1; worm.queue = []; worm.pending = []; sparks.length = 0; // back to the ladder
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

  // ---------- eras ----------
  // The deeper you go, the older the stacks. A shelf belongs to the last era that starts
  // at or above it, so each era is a band of shelves with its own wall, cases and books.
  const ERAS = [
    { from: 0, name: "Today", note: "New arrivals" },
    { from: 5, name: "1800s", note: "Leather and gold" },
    { from: 12, name: "1500s", note: "Books on chains" },
    { from: 20, name: "1100s", note: "A monastery library" },
    { from: 30, name: "200 BC", note: "Scrolls of Alexandria" },
    { from: 40, name: "650 BC", note: "Clay tablets of Nineveh" },
  ];
  function eraAt(r) { let e = 0; while (e + 1 < ERAS.length && r >= ERAS[e + 1].from) e++; return e; }

  const PAPERBACKS = ["#b84a32", "#c98a2c", "#2a8276", "#1f7fa0", "#b8445f", "#c9a446", "#38a07c", "#1a6488", "#c4705a", "#6f4fa8", "#c45a28", "#3463b8", "#9aa3a8", "#2a4653"];
  const VELLUM = ["#e3d3ac", "#d6c290", "#cbb67f", "#bfa66e"];
  const CALF = ["#7a5634", "#6b4a2e", "#8a6038", "#5a3c24"];
  const CODEX = ["#5a1e1a", "#3f2a1c", "#6b3d1f", "#2e3b2a", "#4a2531", "#7a4a22", "#3a2e40"];
  const CLAY = ["#9a7a54", "#8a6a46", "#a8875c", "#7e6040"];

  // Each era paints the wall behind the books, the books in one bay, the plank and the posts.
  // Candles and lamps only note where their flame goes; the flame is drawn per frame.
  const STYLE = [
    { // today: bright paperbacks on plain wooden shelves
      wall: "#2a1a10", seam: "#311f13", plank: ["#8a5d3a", "#6b4428", "#2a180c"], post: ["#6b4428", "#8a5d3a", "#2a180c"],
      books(g, rand, x, x1, top0, inner, r) {
        while (x < x1 - 3) {
          if (rand() < 0.07) { x += 2 + Math.floor(rand() * 4); continue; }
          const w = 2 + Math.floor(rand() * 3);
          if (x + w > x1 - 1) break;
          const h = inner - 6 - Math.floor(rand() * 8);
          const col = PAPERBACKS[Math.floor(rand() * PAPERBACKS.length)];
          const top = top0 + inner - h;
          g.fillStyle = col; g.fillRect(x, top, w, h);
          g.fillStyle = shade(col, -0.3); g.fillRect(x + w - 1, top, 1, h);
          if (w >= 3 && rand() < 0.6) { g.fillStyle = rand() < 0.4 ? "#d8cfb8" : "#120e1f"; g.fillRect(x, top + 2, w - 1, 1 + Math.floor(rand() * 2)); }
          g.fillStyle = shade(col, 0.45); g.fillRect(x, top + h - 3, w - 1, 1); // publisher's mark
          x += w;
        }
      },
      deco(g, rand, x, base, r, flames) {
        const k = rand();
        if (k < 0.45) drawSprite(g, PLANT, x + 3, base - PLANT.length);
        else if (k < 0.7) drawSprite(g, MUG, x + 4, base - MUG.length);
        else flatStack(g, x, base, PAPERBACKS, r);
      },
    },
    { // the 1800s: matched sets in leather with gold bands
      wall: "#24140c", seam: "#2c1910", plank: ["#6b4428", "#4e301c", "#1a0e08"], post: ["#4e301c", "#6b4428", "#24140c"],
      books(g, rand, x, x1, top0, inner) {
        while (x < x1 - 3) {
          if (rand() < 0.05) { x += 3 + Math.floor(rand() * 3); continue; }
          // a run of matching volumes
          const col = BOOKS[Math.floor(rand() * BOOKS.length)], w = 3 + Math.floor(rand() * 3), h = inner - 2 - Math.floor(rand() * 6);
          for (let n = 1 + Math.floor(rand() * 5); n > 0 && x + w <= x1 - 1; n--) {
            const top = top0 + inner - h;
            g.fillStyle = col; g.fillRect(x, top, w, h);
            g.fillStyle = shade(col, 0.28); g.fillRect(x, top, 1, h);
            g.fillStyle = shade(col, -0.35); g.fillRect(x + w - 1, top, 1, h);
            g.fillStyle = "#c9a24a"; g.fillRect(x + 1, top + 2, w - 2, 1); g.fillRect(x + 1, top + h - 4, w - 2, 1);
            if (w >= 4) { g.fillStyle = shade(col, -0.5); g.fillRect(x + 1, top + 4, w - 2, 3); g.fillStyle = "#c9a24a"; g.fillRect(x + 2, top + 5, w - 4, 1); }
            x += w;
          }
        }
      },
      deco(g, rand, x, base, r, flames, bay) {
        const k = rand();
        if (r === 6 && bay === 0) drawSprite(g, CAT, x, base - CAT.length);
        else if (k < 0.5) candle(g, x + 5, base, flames, CANDLE);
        else if (k < 0.75) drawSprite(g, GLOBE, x + 3, base - GLOBE.length);
        else flatStack(g, x, base, BOOKS, r);
      },
    },
    { // the 1500s: vellum and calf, some shelved spine-in, chained to a rod
      wall: "#1e120a", seam: "#24160c", plank: ["#4e301c", "#3b2414", "#140a05"], post: ["#3b2414", "#55361f", "#140a05"],
      bay(g, x0, x1) { g.fillStyle = "#5a5560"; g.fillRect(x0, 1, x1 - x0, 1); }, // the chain rod
      books(g, rand, x, x1, top0, inner) {
        while (x < x1 - 4) {
          if (rand() < 0.05) { x += 3 + Math.floor(rand() * 3); continue; }
          const w = 4 + Math.floor(rand() * 4);
          if (x + w > x1 - 1) break;
          const h = inner - 4 - Math.floor(rand() * 7);
          const top = top0 + inner - h;
          const k = rand();
          if (k < 0.3) { // fore-edge out: page edges with the title inked on them
            g.fillStyle = "#e9dcc0"; g.fillRect(x, top, w, h);
            g.fillStyle = "#c8b896"; for (let j = top + 1; j < top + h; j += 2) g.fillRect(x, j, w, 1);
            g.fillStyle = "#3a2a1c"; g.fillRect(x + Math.floor(w / 2), top + 3, 1, Math.min(6, h - 5));
            g.fillStyle = "#6b4a2e"; g.fillRect(x, top, w, 1); g.fillRect(x, top + h - 1, w, 1);
          } else if (k < 0.65) { // limp vellum with ties
            const col = VELLUM[Math.floor(rand() * VELLUM.length)];
            g.fillStyle = col; g.fillRect(x, top, w, h);
            g.fillStyle = shade(col, -0.22); g.fillRect(x + w - 1, top, 1, h);
            g.fillStyle = "#4a3422"; g.fillRect(x + 1, top + 3, w - 3, 1); g.fillRect(x + 1, top + 5, w - 4, 1);
            g.fillStyle = "#7a3a2a"; g.fillRect(x + w - 1, top + Math.floor(h / 3), 1, 2); g.fillRect(x + w - 1, top + Math.floor(h * 2 / 3), 1, 2);
          } else { // calf with raised bands
            const col = CALF[Math.floor(rand() * CALF.length)];
            g.fillStyle = col; g.fillRect(x, top, w, h);
            g.fillStyle = shade(col, 0.25); g.fillRect(x, top, 1, h);
            g.fillStyle = shade(col, -0.4); for (let j = top + 3; j < top + h - 2; j += 4) g.fillRect(x, j, w, 1);
            g.fillStyle = shade(col, 0.4); for (let j = top + 2; j < top + h - 2; j += 4) g.fillRect(x + 1, j, w - 2, 1);
          }
          if (rand() < 0.55) { // its chain, hanging from the rod
            const cx = x + Math.floor(w / 2);
            for (let j = top0 + 2; j < top; j++) { g.fillStyle = (j & 1) ? "#8d8496" : "#5a5560"; g.fillRect(cx, j, 1, 1); }
            g.fillStyle = "#8d8496"; g.fillRect(cx - 1, top, 3, 1);
          }
          x += w;
        }
      },
      deco(g, rand, x, base, r, flames) {
        const k = rand();
        if (k < 0.4) candle(g, x + 5, base, flames, CANDLE);
        else if (k < 0.7) drawSprite(g, HOURGLASS, x + 3, base - HOURGLASS.length);
        else if (k < 0.85) drawSprite(g, SKULL, x + 4, base - SKULL.length);
        else flatStack(g, x, base, CALF, r);
      },
    },
    { // the 1100s: stone walls, arched niches, great codices with brass bosses
      wall: "#2b2632", seam: null, plank: ["#5a4a3a", "#3e2a1a", "#120a06"], post: ["#4a4452", "#5d5766", "#2a2530"],
      wallArt(g, rand, top0) {
        g.fillStyle = "#211d27";
        for (let j = 0; j < ROW - PLANK; j += 6) {
          g.fillRect(0, top0 + j, W, 1);
          for (let x = ((j / 6) & 1) * 6; x < W; x += 12) g.fillRect(x, top0 + j, 1, 6);
        }
        g.fillStyle = "#36303f";
        for (let n = 0; n < W / 6; n++) g.fillRect(Math.floor(rand() * W), top0 + 1 + Math.floor(rand() * 18), 1, 1);
      },
      bay(g, x0, x1) { // each niche has a stepped arch
        g.fillStyle = "#4a4452";
        for (let i = 0; i < 5; i++) { g.fillRect(x0, i, 5 - i, 1); g.fillRect(x1 - 5 + i, i, 5 - i, 1); }
      },
      books(g, rand, x, x1, top0, inner) {
        while (x < x1 - 6) {
          if (rand() < 0.1) { x += 4 + Math.floor(rand() * 4); continue; }
          const w = 6 + Math.floor(rand() * 4);
          if (x + w > x1 - 2) break;
          const col = CODEX[Math.floor(rand() * CODEX.length)];
          if (rand() < 0.25) { // a great book lying flat
            const hh = 4, top = top0 + inner - hh;
            g.fillStyle = col; g.fillRect(x, top, w + 3, hh);
            g.fillStyle = "#e9dcc0"; g.fillRect(x + 1, top + 1, w + 1, hh - 2);
            g.fillStyle = "#c9a24a"; g.fillRect(x, top, 1, 1); g.fillRect(x + w + 2, top, 1, 1);
            x += w + 4; continue;
          }
          const h = inner - 1 - Math.floor(rand() * 4), top = top0 + inner - h;
          g.fillStyle = col; g.fillRect(x, top, w, h);
          g.fillStyle = shade(col, 0.3); g.fillRect(x, top, 1, h);
          g.fillStyle = shade(col, -0.45); g.fillRect(x + w - 1, top, 1, h);
          g.fillStyle = "#c9a24a"; // bosses at the corners and the middle
          [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2], [Math.floor(w / 2), Math.floor(h / 2)]].forEach(([dx, dy]) => g.fillRect(x + dx, top + dy, 1, 1));
          g.fillStyle = "#8d8496"; g.fillRect(x + w - 2, top + Math.floor(h / 2) - 3, 2, 1); g.fillRect(x + w - 2, top + Math.floor(h / 2) + 3, 2, 1); // clasps
          x += w + (rand() < 0.3 ? 1 : 0);
        }
      },
      deco(g, rand, x, base, r, flames) {
        const k = rand();
        if (k < 0.45) candle(g, x + 5, base, flames, TALL_CANDLE);
        else if (k < 0.75) drawSprite(g, SKULL, x + 4, base - SKULL.length);
        else drawSprite(g, SCROLL_LYING, x + 1, base - SCROLL_LYING.length);
      },
    },
    { // 200 BC: sandstone pigeonholes full of papyrus rolls
      wall: "#4a3828", seam: null, plank: ["#9a8462", "#7a6446", "#3a2c1c"], post: ["#8a7454", "#a08a68", "#5e4c34"],
      wallArt(g, rand, top0) {
        for (let n = 0; n < W / 3; n++) { g.fillStyle = rand() < 0.5 ? "#55412e" : "#3f2f21"; g.fillRect(Math.floor(rand() * W), top0 + Math.floor(rand() * (ROW - PLANK)), 1, 1); }
      },
      books(g, rand, x, x1, top0, inner) {
        const cw = 11, ch = 10;
        for (let cy = top0 + 1; cy + ch <= top0 + inner; cy += ch + 1) {
          for (let cx = x; cx + cw <= x1 - 1; cx += cw + 1) {
            g.fillStyle = "#6b5236"; g.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
            g.fillStyle = "#1f150d"; g.fillRect(cx, cy, cw, ch);
            if (rand() < 0.12) continue; // an empty cubby
            // rolled scrolls seen end-on, piled from the bottom of the cubby
            const n = 1 + Math.floor(rand() * 3);
            for (let i = 0; i < n; i++) {
              const sx = cx + [1, 6, 4][i], sy = cy + ch - (i < 2 ? 5 : 9);
              g.fillStyle = "#c2a878"; g.fillRect(sx + 1, sy, 2, 1); g.fillRect(sx, sy + 1, 4, 2); g.fillRect(sx + 1, sy + 3, 2, 1);
              g.fillStyle = "#efe0b8"; g.fillRect(sx + 1, sy, 1, 1); g.fillRect(sx, sy + 1, 2, 1); g.fillRect(sx, sy + 2, 1, 1);
              g.fillStyle = "#6b4f2a"; g.fillRect(sx + 1, sy + 1, 1, 1); g.fillRect(sx + 2, sy + 2, 1, 1);
              if (rand() < 0.3) { g.fillStyle = rand() < 0.5 ? "#c8423b" : "#e08a2e"; g.fillRect(sx + 3, sy + 3, 1, 2); } // its label tag
            }
          }
        }
      },
      deco(g, rand, x, base, r, flames) {
        const k = rand();
        if (k < 0.5) { drawSprite(g, OIL_LAMP, x + 2, base - OIL_LAMP.length); flames.push([x + 9, base - OIL_LAMP.length - 2]); }
        else drawSprite(g, AMPHORA, x + 3, base - AMPHORA.length);
      },
    },
    { // 650 BC: mud brick and clay tablets
      wall: "#5a3e26", seam: null, plank: ["#8a6a48", "#7a5a3a", "#3a2614"], post: ["#6b4c30", "#7e5c3c", "#3e2a18"],
      wallArt(g, rand, top0) {
        g.fillStyle = "#4a321e";
        for (let j = 0; j < ROW - PLANK; j += 5) {
          g.fillRect(0, top0 + j, W, 1);
          for (let x = ((j / 5) & 1) * 5; x < W; x += 10) g.fillRect(x, top0 + j, 1, 5);
        }
      },
      books(g, rand, x, x1, top0, inner) {
        while (x < x1 - 5) {
          if (rand() < 0.08) { x += 3 + Math.floor(rand() * 3); continue; }
          const col = CLAY[Math.floor(rand() * CLAY.length)];
          if (rand() < 0.3) { // a stack of tablets lying flat
            const w = 7 + Math.floor(rand() * 3);
            if (x + w > x1 - 1) break;
            for (let i = 0; i < 3; i++) { g.fillStyle = CLAY[(i + Math.floor(rand() * 4)) % 4]; g.fillRect(x + (i & 1), top0 + inner - 3 * (i + 1), w - 1, 3); g.fillStyle = "#5e4630"; g.fillRect(x + (i & 1), top0 + inner - 3 * (i + 1) + 2, w - 1, 1); }
            x += w + 1; continue;
          }
          const w = 5 + Math.floor(rand() * 4), h = 8 + Math.floor(rand() * 7);
          if (x + w > x1 - 1) break;
          const top = top0 + inner - h;
          g.fillStyle = col; g.fillRect(x, top + 1, w, h - 1); g.fillRect(x + 1, top, w - 2, 1); // rounded corners
          g.fillStyle = shade(col, 0.2); g.fillRect(x, top + 1, 1, h - 2);
          g.fillStyle = "#5e4630"; // rows of wedge marks
          for (let j = top + 2; j < top + h - 1; j += 2) for (let i = x + 1; i < x + w - 1; i++) if (rand() < 0.55) g.fillRect(i, j, 1, 1);
          x += w + 1;
        }
      },
      deco(g, rand, x, base, r, flames) {
        if (rand() < 0.5) drawSprite(g, JAR, x + 4, base - JAR.length);
        else { drawSprite(g, OIL_LAMP, x + 2, base - OIL_LAMP.length); flames.push([x + 9, base - OIL_LAMP.length - 2]); }
      },
    },
  ];

  function candle(g, x, base, flames, sprite) {
    drawSprite(g, sprite, x, base - sprite.length);
    flames.push([x + Math.floor(sprite[0].length / 2) - 1, base - sprite.length - 3]);
  }
  function flatStack(g, x, base, pal, r) { // a few books lying flat
    for (let i = 0; i < 3; i++) {
      const c = pal[(r + i * 5) % pal.length];
      g.fillStyle = c; g.fillRect(x + 1 + i, base - 3 * (i + 1), 11 - i * 2, 3);
      g.fillStyle = "#efe6d2"; g.fillRect(x + 1 + i, base - 3 * (i + 1) + 1, 1, 1);
    }
  }

  // Paints one shelf row into its own small canvas. Rows are cached, so the whole wall is
  // only painted once per screen size; the flames are added on top each frame.
  const rowCache = new Map();
  function rowArt(r) {
    let art = rowCache.get(r);
    if (art) return art;
    const c = document.createElement("canvas");
    c.width = W; c.height = ROW;
    const g = c.getContext("2d");
    const flames = [];
    const st = STYLE[eraAt(r)];
    const rand = rng(r * 131 + 17);
    const inner = ROW - PLANK;
    g.fillStyle = st.wall; g.fillRect(0, 0, W, ROW);
    if (st.wallArt) st.wallArt(g, rand, 0);
    else { g.fillStyle = st.seam; for (let x = 6; x < W; x += 12) g.fillRect(x, 0, 1, inner); }
    for (let bay = 0; bay * BAY < W; bay++) {
      const x0 = bay * BAY + 4, x1 = Math.min(W, (bay + 1) * BAY);
      const decoX = rand() < 0.18 ? x0 + 6 + Math.floor(rand() * (BAY - 24)) : -1;
      const x = x0 + 1 + Math.floor(rand() * 2);
      if (st.bay) st.bay(g, x0, x1);
      if (decoX >= 0) {
        st.books(g, rand, x, decoX, 0, inner, r);
        st.books(g, rand, decoX + 14, x1, 0, inner, r);
        st.deco(g, rand, decoX, inner, r, flames, bay);
      } else st.books(g, rand, x, x1, 0, inner, r);
      // cobwebs in the old stacks
      if (r > 14 && r < 30 && rand() < 0.35) {
        g.fillStyle = "rgba(220,215,230,0.35)";
        for (let i = 0; i < 6; i++) { g.fillRect(x0 + i, i, 1, 1); g.fillRect(x0, i, 1, 1); g.fillRect(x0 + i, 0, 1, 1); }
      }
    }
    // shelf plank
    g.fillStyle = st.plank[0]; g.fillRect(0, inner, W, 1);
    g.fillStyle = st.plank[1]; g.fillRect(0, inner + 1, W, PLANK - 2);
    g.fillStyle = st.plank[2]; g.fillRect(0, inner + PLANK - 1, W, 1);
    // posts
    for (let bay = 0; bay * BAY < W; bay++) {
      const px = bay * BAY;
      g.fillStyle = st.post[0]; g.fillRect(px, 0, 4, ROW);
      g.fillStyle = st.post[1]; g.fillRect(px, 0, 1, ROW);
      g.fillStyle = st.post[2]; g.fillRect(px + 3, 0, 1, ROW);
    }
    // a little brass shelf number every 5 shelves
    if (r > 0 && r % 5 === 0) {
      g.fillStyle = "#c9a24a"; g.fillRect(6, inner + 1, 9, 2);
      g.fillStyle = "#7a5a1a"; g.fillRect(7, inner + 1, 7, 1);
    }
    art = { c, flames };
    rowCache.set(r, art);
    if (rowCache.size > 90) rowCache.delete(rowCache.keys().next().value);
    return art;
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
    for (let r = r0; r <= r1; r++) {
      const art = rowArt(r), sy = r * ROW - top;
      ctx.drawImage(art.c, 0, sy);
      for (const [x, y] of art.flames) drawSprite(ctx, FLAME[Math.floor(frame / 3 + r + x) % 3], x, sy + y);
    }
    drawLadder(top);
  }

  // ---------- the bookworm ----------
  // The worm lives on the shelves. It inches along the planks, climbs the ladder, stops to
  // read, looks around, naps when nobody is playing and reacts to every answer. Its motion
  // follows the classic animation rules: anticipation (a squash before each hop), squash
  // and stretch, arcs, slow in and out, follow-through when it lands, and small secondary
  // actions such as blinking and following your pointer with its eyes.
  // Positions are in art pixels: x is the sprite's left edge on screen, feet is a world y
  // (0 is the top of shelf 0), so a worm on a plank scrolls with the library.
  const EYES = { // rows 4 and 5 of the sprite: the glasses, with the pupils moved about
    fwd: ["..kwwkkkwwk.", "..kwkkgkwkk."],
    back: ["..kwwkkkwwk.", "..kkwkgkkwk."],
    up: ["..kwkkkkwkk.", "..kwwkgkwwk."],
    upb: ["..kkwkkkkwk.", "..kwwkgkwwk."],
    shut: ["..kkkkkkkkk.", "..kkkkgkkkk."],
  };
  const BODY = new Map();
  function body(eyes, shape) {
    const key = eyes + shape;
    let rows = BODY.get(key);
    if (rows) return rows;
    rows = WORM[0].slice();
    rows[4] = EYES[eyes][0]; rows[5] = EYES[eyes][1];
    if (shape === "low") rows.splice(9, 1);                                   // a breath out
    else if (shape === "tall") rows.splice(8, 0, rows[8]);                    // stretched up
    else if (shape === "squash") { rows.splice(8, 2); rows[8] = ".GgggggG...."; } // squashed wide
    BODY.set(key, rows);
    return rows;
  }
  const MINI_BOOK = [["rwWwr", "rwWwr", ".kkk."], ["rWwWr", "rwWwr", ".kkk."]];
  const HEART = [".p.p.", "ppppp", ".ppp.", "..p.."];
  const ZED = ["wwww", "..w.", ".w..", "wwww"];
  const QMARK = [".kkk.", "kwwwk", "kkkwk", ".kwwk", ".kwk.", ".kkk.", ".kwk.", ".kkk."];
  const worm = { x: -1, feet: 0, face: 1, act: { kind: "ride" }, queue: [], pending: [], blinkAt: 0,
    sweatUntil: 0, heartAt: -1e9, puzzledUntil: 0, nervous: false, lookAt: null, key: "" };
  const sparks = [];
  let pointer = null, lastInput = 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  const LX = () => W - 18; // where the worm stands on the ladder
  function rideFeet() { return Math.max(Math.round(H * 0.15), Math.round(-camY) + 2) + 13; } // on screen
  function plankTop(r) { return r * ROW + ROW - PLANK; }
  function shelfRows() { // planks on screen with room for the worm above them
    const out = [];
    for (let r = Math.max(0, Math.ceil((camY + 18 - (ROW - PLANK)) / ROW)); plankTop(r) - camY <= H - 3; r++) out.push(r);
    return out;
  }
  const camMoving = () => Math.abs(target - camY) > 0.5;

  function hop(h, opts) {
    return Object.assign({ kind: "hop", h, dx: 0, flip: false, burst: 0, react: true }, opts);
  }
  function start(step) {
    const w = worm, t = performance.now();
    w.act = Object.assign({}, step);
    const a = w.act;
    if (a.kind === "hop") Object.assign(a, { t: 0, pre: 0.12, air: 0.2 + a.h * 0.02, post: 0.14, x0: w.x, y: 0 });
    if (a.dur) a.until = t + a.dur;
  }
  function next() {
    const w = worm;
    if (w.pending.length && w.act.kind !== "ride") { w.queue = w.pending.concat(w.queue); w.pending = []; }
    if (w.queue.length) start(w.queue.shift());
    else start({ kind: "idle", dur: rand(1200, 4200) });
  }
  // what to do next when nothing is going on
  function think() {
    const w = worm, t = performance.now();
    if (t - lastInput > 40000) return start({ kind: "sleep" });
    const k = Math.random(), lo = 3, hi = W - 16;
    if (k < 0.36) {
      const to = Math.max(lo, Math.min(hi, w.x + (Math.random() < 0.5 ? -1 : 1) * rand(15, 90)));
      w.queue = [{ kind: "walk", to }];
    } else if (k < 0.56) { // take the ladder to another shelf
      const rows = shelfRows().filter((r) => plankTop(r) !== w.feet);
      if (!rows.length) return start({ kind: "idle", dur: 1500 });
      const r = rows[Math.floor(Math.random() * rows.length)];
      w.queue = [{ kind: "walk", to: LX() }, { kind: "climb", to: plankTop(r) }, { kind: "walk", to: Math.max(lo, LX() - rand(8, 60)) }];
    } else if (k < 0.7) w.queue = [{ kind: "read", dur: rand(2600, 4600) }];
    else if (k < 0.84) w.queue = [{ kind: "look", eyes: "back", dur: 700 }, { kind: "look", eyes: "up", dur: 600 }, { kind: "look", eyes: "fwd", dur: 300 }];
    else if (k < 0.92) w.queue = [hop(5, { react: false })];
    else w.queue = [{ kind: "look", eyes: "shut", shape: "tall", dur: 700 }]; // a big stretch
    next();
  }

  // moves the worm along for this frame; returns true when it needs redrawing
  function updateWorm(dt, ticked) {
    const w = worm, s = dt / 1000, t = performance.now();
    if (w.x < 0 || reduce) { w.x = LX(); w.feet = camY + rideFeet(); w.act = { kind: "ride" }; }
    if (!reduce) {
      if (camMoving() && w.act.kind !== "ride") {
        w.pending = w.pending.concat(w.queue.filter((q) => q.react));
        if (w.act.react && w.act.kind === "hop" && !w.act.landed) w.pending.unshift(Object.assign({}, w.act, { kind: "hop" }));
        w.queue = []; w.act = { kind: "ride" };
      }
      const a = w.act;
      if (a.kind === "ride") { // dash to the ladder, then ride it down with the camera
        const dx = LX() - w.x;
        if (Math.abs(dx) > 0.5) w.face = Math.sign(dx);
        w.x += Math.sign(dx) * Math.min(Math.abs(dx), 150 * s);
        w.feet = camY + rideFeet();
        if (!camMoving() && Math.abs(LX() - w.x) < 0.5) {
          w.x = LX();
          const rows = shelfRows();
          let r = rows.find((q) => plankTop(q) >= w.feet - 0.5);
          if (r == null) r = rows.length ? rows[rows.length - 1] : Math.max(0, Math.round((w.feet - ROW + PLANK) / ROW));
          w.act = { kind: "climb", to: plankTop(r) };
        }
      } else if (a.kind === "climb") {
        const d = a.to - w.feet;
        w.feet += Math.sign(d) * Math.min(Math.abs(d), 24 * s);
        if (Math.abs(a.to - w.feet) < 0.01) { w.feet = a.to; next(); }
      } else if (a.kind === "walk") { // inchworm gait: a burst on the stretch, a pause on the squash
        const d = a.to - w.x;
        if (Math.abs(d) > 0.01) w.face = Math.sign(d);
        const v = Math.floor(frame / 3) % 2 ? 18 : 3;
        w.x += Math.sign(d) * Math.min(Math.abs(d), v * s);
        if (Math.abs(a.to - w.x) < 0.01) { w.x = a.to; next(); }
      } else if (a.kind === "hop") {
        a.t += s;
        const p = (a.t - a.pre) / a.air;
        if (p > 0 && p < 1) {
          a.y = -a.h * 4 * p * (1 - p); w.x = a.x0 + a.dx * p;
          if (a.flip && !a.flipped && p > 0.5) { w.face *= -1; a.flipped = true; }
        } else a.y = 0;
        if (p >= 1 && !a.landed) { a.landed = true; w.x = a.x0 + a.dx; if (a.burst) burst(a.burst); }
        if (a.t >= a.pre + a.air + a.post) next();
      } else if (a.kind === "sleep") {
        if (lastInput > t - 300) { w.queue = [{ kind: "look", eyes: "up", dur: 400 }, hop(4, { react: false })]; next(); }
      } else if (a.until && t >= a.until) a.kind === "idle" ? think() : next();
    }
    if (ticked) for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.14;
      if (--p.life <= 0) sparks.splice(i, 1);
    }
    // what it looks like this frame
    const look = wormLook(t);
    const key = look.rows.length + "," + look.eyes + look.shape + "," + Math.round(w.x + look.jx) + "," + Math.round(w.feet - camY + look.y) +
      "," + w.face + "," + look.props + "," + sparks.length;
    if (key === w.key && !(ticked && sparks.length)) return false;
    w.key = key;
    return true;
  }

  function wormLook(t) {
    const w = worm, a = w.act;
    let eyes = "fwd", shape = "", y = 0, jx = 0, props = "";
    const moving = a.kind === "walk" || a.kind === "climb" || (a.kind === "ride" && (camMoving() || Math.abs(LX() - w.x) > 0.5));
    if (a.kind === "hop") {
      const p = (a.t - a.pre) / a.air;
      shape = p <= 0 || p >= 1 ? "squash" : p > 0.38 && p < 0.62 ? "" : "tall";
      eyes = "up"; y = a.y || 0;
    } else if (moving && !reduce) shape = Math.floor(frame / (a.kind === "walk" ? 3 : 2)) % 2 ? "tall" : "low";
    else if (a.kind === "sleep") { eyes = "shut"; shape = Math.floor(frame / 14) % 2 ? "low" : ""; props = "z" + (Math.floor(frame / 5) % 6); }
    else {
      shape = a.shape || (Math.floor(frame / 8) % 2 ? "low" : "");
      if (a.eyes) eyes = a.eyes;
      if (a.kind === "read") { props = "b" + (Math.floor(frame / 12) % 2); }
      if (a.kind === "droop") { eyes = "back"; shape = "low"; }
    }
    // the eyes follow your pointer, or the answer box while you type
    const target = w.lookAt && w.lookAt.until > t ? w.lookAt : pointer && t - pointer.t < 4000 ? pointer : null;
    if (target && !a.eyes && eyes === "fwd" && a.kind !== "read") {
      const cx = w.x + 6, ahead = (target.x > cx) === (w.face === 1);
      const above = target.y < w.feet - camY - 20;
      eyes = above ? (ahead ? "up" : "upb") : ahead ? "fwd" : "back";
    }
    if (eyes !== "shut" && a.kind !== "sleep") { // blink now and then
      if (t > w.blinkAt + 160) { if (t > w.blinkAt + 2600 && Math.random() < 0.01) w.blinkAt = t; }
      else eyes = "shut";
    }
    if (w.nervous && !moving && a.kind !== "hop") jx = frame % 2;
    if (t < w.sweatUntil) props += "s" + (Math.floor(frame / 3) % 3);
    if (t - w.heartAt < 1000) props += "h" + Math.floor((t - w.heartAt) / 70);
    if (t < w.puzzledUntil) props += "q" + (Math.floor(frame / 6) % 2);
    return { rows: body(eyes, reduce ? "" : shape), eyes, shape, y, jx, props };
  }

  function burst(n) {
    const w = worm, cx = w.x + 6, cy = w.feet - camY - 12;
    for (let i = 0; i < n; i++) {
      const ang = rand(-Math.PI * 0.95, -Math.PI * 0.05), v = rand(0.7, 1.8);
      sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - 0.4, life: Math.floor(rand(7, 14)), c: ["y", "f", "w", "y"][i % 4] });
    }
  }

  function drawWorm() {
    const w = worm, look = wormLook(performance.now());
    const rows = look.rows, feet = Math.round(w.feet - camY + look.y), x = Math.round(w.x + look.jx), top = feet - rows.length;
    drawSprite(fctx, rows, x, top, w.face === -1);
    const p = look.props;
    let m;
    if ((m = /b(\d)/.exec(p))) drawSprite(fctx, MINI_BOOK[+m[1]], w.face === 1 ? x + 7 : x, top + 7, false);
    if ((m = /s(\d)/.exec(p))) { // a bead of sweat sliding down behind its head
      const sx = w.face === 1 ? x : x + 10, sy = top + +m[1];
      fctx.fillStyle = PAL.b; fctx.fillRect(sx, sy + 1, 2, 2); fctx.fillRect(sx, sy, 1, 1);
      fctx.fillStyle = PAL.w; fctx.fillRect(sx, sy + 1, 1, 1);
    }
    if ((m = /z(\d)/.exec(p))) { const k = +m[1]; drawSprite(fctx, ZED, x + 9 + (k >> 1), top - 4 - k * 2, false); }
    if ((m = /h(\d+)/.exec(p))) drawSprite(fctx, HEART, x + 3, top - 6 - Math.min(8, +m[1]), false);
    if ((m = /q(\d)/.exec(p))) drawSprite(fctx, QMARK, w.face === 1 ? x + 8 : x - 1, top - 9 - +m[1], false);
    for (const s of sparks) {
      fctx.fillStyle = PAL[s.c];
      const sx = Math.round(s.x), sy = Math.round(s.y);
      fctx.fillRect(sx, sy, 1, 1);
      if (s.life > 9) { fctx.fillRect(sx - 1, sy, 3, 1); fctx.fillRect(sx, sy - 1, 1, 3); } // a little star while it's fresh
    }
  }

  function onPointer(e) {
    lastInput = performance.now();
    pointer = { x: e.clientX / PX, y: e.clientY / PX, t: lastInput };
  }
  // tapping the worm (where nothing else is in the way) makes it giggle
  function onTap(e) {
    onPointer(e);
    if (reduce || !e.target || (e.target.closest && e.target.closest("button,a,input,textarea,select,label,.box,.hud,.copies,.title,.tag,.meta,.sec,.end-btns,.play-box"))) return;
    const w = worm, px = e.clientX / PX, py = e.clientY / PX, feet = w.feet - camY;
    if (px < w.x - 3 || px > w.x + 15 || py < feet - 17 || py > feet + 3) return;
    w.heartAt = performance.now();
    if (w.act.kind !== "ride" && w.act.kind !== "hop") { w.queue = [hop(7, { flip: true, burst: 6 })]; next(); }
  }

  function drawFront() {
    fctx.clearRect(0, 0, W, H);
    // darkness grows with depth (but never hides the old stacks), with a dithered
    // lantern glow around the worm
    const depth = Math.max(0, camY / ROW);
    const a = Math.min(0.6, depth / 50 * 0.6);
    if (a > 0.02) {
      dctx.globalCompositeOperation = "source-over";
      dctx.clearRect(0, 0, W, H);
      dctx.fillStyle = "rgba(8,5,18," + a.toFixed(3) + ")"; dctx.fillRect(0, 0, W, H);
      dctx.globalCompositeOperation = "destination-out";
      dctx.drawImage(lantern, Math.round(worm.x + 6 - lantern.width / 2), Math.round(worm.feet - camY - 7 - lantern.height / 2));
      fctx.drawImage(dark, 0, 0);
    }
    drawWorm();
    // dust motes
    if (!reduce) for (const m of motes) {
      fctx.fillStyle = "rgba(255,235,190," + m.a + ")"; fctx.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
    }
  }

  // Runs every display frame so the camera and the worm glide, but the sprites only change
  // frame on each TICK, exactly as before. Nothing is redrawn when nothing has changed.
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
    const wormChanged = updateWorm(dt, ticked);
    if (!ticked && camY === before && drawnTop !== null && !wormChanged) return;

    const top = Math.floor(camY), frac = camY - top;
    if (ticked || top !== drawnTop) { drawWorld(top); drawnTop = top; }
    canvas.style.transform = frac ? "translate3d(0," + (-frac * PX).toFixed(2) + "px,0)" : "";
    drawFront();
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
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onTap, { passive: true });
      window.addEventListener("keydown", () => { lastInput = performance.now(); }, { passive: true });
      lastInput = performance.now();
      requestAnimationFrame(render);
    },
    // depth in shelves; -1 shows the ceiling and window
    setDepth(shelves) {
      target = shelves < 0 ? -CEIL : shelves * ROW - Math.round(H * 0.18);
    },
    // the worm reacts to the game: "hit" (with the tier), "miss", "think" (a did-you-mean),
    // "nervous" (on/off), "type" and "done"
    react(kind, arg) {
      const w = worm, t = performance.now();
      lastInput = t;
      if (reduce) return;
      if (kind === "hit") {
        const big = arg >= 3, steps = [hop(big ? 9 : 6, { burst: big ? 14 : 6, flip: arg === 4 })];
        if (big) steps.push(hop(5, { burst: arg === 4 ? 10 : 0 }));
        burst(big ? 8 : 4);
        if (w.act.kind === "ride" || camMoving()) w.pending = steps;
        else { w.queue = steps; next(); }
      } else if (kind === "miss") {
        w.sweatUntil = t + 1700;
        if (w.act.kind !== "ride" && w.act.kind !== "hop") { w.queue = [{ kind: "droop", dur: 900 }]; next(); }
      } else if (kind === "think") { // "did you mean...?": a question mark and a look up at the box
        w.puzzledUntil = t + 2200;
        if (w.act.kind !== "ride" && w.act.kind !== "hop") { w.queue = [{ kind: "look", eyes: "up", dur: 1400 }]; next(); }
      } else if (kind === "nervous") w.nervous = !!arg;
      else if (kind === "type") w.lookAt = { x: W / 2, y: H * 0.45, until: t + 1500 };
      else if (kind === "done") {
        const steps = [hop(8, { burst: 10 }), hop(6, { flip: true, burst: 6 }), hop(8, { burst: 12 })];
        if (w.act.kind === "ride" || camMoving()) w.pending = steps;
        else { w.queue = steps; next(); }
      }
    },
    // inline SVG markup for a tier's book (0-4, or "miss"), the bookworm, or the hourglass
    icon(key, cls) { return spriteSVG(ICONS[key], cls); },
    worm(cls, f) { return spriteSVG(WORM[f ? 1 : 0], cls); },
    hourglass(cls) { return spriteSVG(HOURGLASS, cls); },
    // which era of the stacks a depth (in shelves) is in: {name, note, index}
    era(shelves) { const i = eraAt(Math.max(0, shelves)); return { name: ERAS[i].name, note: ERAS[i].note, index: i }; },
  };
})();
