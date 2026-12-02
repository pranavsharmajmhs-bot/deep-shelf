// Deep Shelf game logic. Prompts come from /api/today and every guess is checked by
// /api/guess, so the answer lists never ship to the browser.
(function () {
  "use strict";
  const NAME = "Deep Shelf";
  const SECONDS = 20;
  const TIERS = [
    { name: "Paperback", pts: 10, blurb: "The answer everyone gives", emoji: "\u{1F4D9}" },
    { name: "Library Copy", pts: 25, blurb: "Well known", emoji: "\u{1F4D7}" },
    { name: "Hardcover", pts: 50, blurb: "You've done the reading", emoji: "\u{1F4D8}" },
    { name: "Signed Copy", pts: 75, blurb: "A real deep cut", emoji: "\u{1F4D5}" },
    { name: "First Edition", pts: 100, blurb: "Almost nobody says this", emoji: "\u{1F3C6}" },
  ];
  const MISS = { name: "Missed", pts: 0, emoji: "⬜" };
  const $ = (id) => document.getElementById(id);
  const DAY = 86400000;

  // ---------- helpers ----------
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = iso(new Date());
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const tierOf = (r) => (r && r.tier != null ? TIERS[r.tier] : MISS);
  const iconKey = (r) => (r && r.tier != null ? r.tier : "miss");
  const ICON = {};
  function icon(key) { return ICON[key] || (ICON[key] = Scene.icon(key)); }
  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === id));
    document.body.classList.toggle("playing", id !== "s-intro" && id !== "s-error");
    document.body.classList.toggle("on-intro", id === "s-intro");
    document.body.classList.toggle("on-done", id === "s-done");
  }
  // restarts a CSS animation by removing and re-adding its class
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  let toastT;
  function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }
  function pop(text) { const p = $("pop"); p.textContent = text; p.classList.remove("go"); void p.offsetWidth; p.classList.add("go"); }
  function shakeScreen() { const w = $("wrap"); w.classList.remove("wrap-shake"); void w.offsetWidth; w.classList.add("wrap-shake"); }

  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, opts));
    if (!res.ok) throw new Error("http " + res.status);
    return res.json();
  }

  // ---------- state ----------
  let day = null; // {date, number, prompts}
  let state = store.get("ds-" + today, null) || { results: [], done: false };
  const save = () => store.set("ds-" + today, state);
  const points = () => state.results.reduce((s, r) => s + tierOf(r).pts, 0);
  const shelves = () => Math.round(points() / 10);

  let shown = 0;
  function setDepth(n, animate) {
    Scene.setDepth(n);
    const el = $("depth-n"), box = $("depth");
    const to = Math.max(0, n);
    if (!animate) { shown = to; el.textContent = to; return; }
    box.classList.add("sinking");
    const step = () => {
      if (shown < to) { shown++; el.textContent = shown; replay(el, "bump"); setTimeout(step, 70); }
      else box.classList.remove("sinking");
    };
    step();
  }

  // ---------- intro ----------
  $("books").innerHTML = TIERS.map((_, i) => `<span class="bk">${icon(i)}</span>`).join("");
  $("glass").innerHTML = Scene.hourglass();

  function streakNow() {
    const s = store.get("ds-streak", { last: null, n: 0 });
    const y = iso(new Date(Date.now() - DAY));
    return s.last === today || s.last === y ? s.n : 0;
  }
  function bumpStreak() {
    const s = store.get("ds-streak", { last: null, n: 0 });
    if (s.last === today) return s.n;
    const y = iso(new Date(Date.now() - DAY));
    const n = s.last === y ? s.n + 1 : 1;
    store.set("ds-streak", { last: today, n });
    return n;
  }

  async function load() {
    show("s-intro");
    $("start").disabled = true; $("start").textContent = "Opening the library"; $("start").classList.add("loading");
    try {
      day = await api("/api/today?date=" + today);
    } catch (e) {
      show("s-error");
      return;
    }
    const st = streakNow();
    $("intro-meta").textContent = `No. ${day.number} · ${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}` + (st ? ` · ${st} day streak` : "");
    $("start").disabled = false; $("start").textContent = "Start today's shelf"; $("start").classList.remove("loading");
    $("intro-meta").classList.add("in");
    if (state.done || state.results.length >= day.prompts.length) return finish(true);
    if (state.results.length > 0) { setDepth(shelves(), false); return startPrompt(); }
    setDepth(-1, false);
  }
  $("start").onclick = () => { setDepth(0, true); startPrompt(); };
  $("retry").onclick = load;

  // ---------- play ----------
  let cur = 0, timer = null, endAt = 0, tries = [], busy = false, locked = false;

  function renderPips(fresh) {
    $("pips").innerHTML = day.prompts.map((_, i) => {
      const r = state.results[i];
      const cls = (r ? (r.tier != null ? "t" + r.tier : "miss") : i === cur ? "cur" : "") + (fresh && i === state.results.length - 1 ? " new" : "");
      return `<span class="${cls}"></span>`;
    }).join("");
  }
  function renderTimer(left) {
    const on = Math.ceil(left / 1000);
    const t = $("timer");
    if (!t.children.length) t.innerHTML = "<i></i>".repeat(SECONDS);
    [...t.children].forEach((c, i) => c.classList.toggle("off", i >= on));
    t.classList.toggle("low", on <= 5);
  }

  function startPrompt() {
    cur = state.results.length;
    if (cur >= day.prompts.length) return finish(false);
    const p = day.prompts[cur];
    tries = []; busy = false; locked = false;
    show("s-play");
    renderPips();
    $("p-no").textContent = `Prompt ${cur + 1} of ${day.prompts.length}`;
    $("p-src").textContent = p.src;
    $("p-q").textContent = p.q;
    replay($("p-q"), "wipe");
    $("p-input").hidden = false; $("p-reveal").hidden = true;
    $("feedback").textContent = ""; $("tries").innerHTML = ""; $("input").value = "";
    const box = $("play-box"); box.classList.remove("shake"); replay(box, "enter");
    endAt = Date.now() + SECONDS * 1000;
    clearInterval(timer); timer = setInterval(tick, 200); tick();
    setTimeout(() => $("input").focus(), 60);
  }
  function tick() {
    const left = Math.max(0, endAt - Date.now());
    renderTimer(left);
    if (left <= 0 && !busy) lockIn(null, "time");
  }

  function lockIn(hit, why) {
    if (locked) return;
    locked = true;
    clearInterval(timer);
    const r = hit ? { tier: hit.tier, answer: hit.answer } : { tier: null, why };
    state.results.push(r); save();
    renderPips(true);
    reveal(r);
    if (hit) { pop("+" + TIERS[hit.tier].pts); setDepth(shelves(), true); }
    else shakeScreen();
  }

  async function reveal(r) {
    $("p-input").hidden = true; $("p-reveal").hidden = false;
    const t = tierOf(r), k = iconKey(r);
    const line = r.tier == null ? (r.why === "time" ? "Time's up! The candle burned out." : "Skipped. On to the next shelf.") : `You said <b>${esc(r.answer)}</b>.`;
    const hit = $("hit");
    hit.className = "hit" + (r.tier === 4 ? " tier4" : "");
    hit.innerHTML = `${icon(k)}<div><div class="tname ${r.tier != null ? "t" + r.tier + "c" : ""}">${t.name}</div><div class="tpts">${r.tier != null ? "+" + t.pts + " points" : "0 points"}</div></div><p class="yours">${line}</p>`;
    $("next").textContent = cur === day.prompts.length - 1 ? "See my reader's card" : "Next prompt";
    $("others").innerHTML = "";
    setTimeout(() => $("next").focus(), 50);
    try {
      const o = await api(`/api/reveal?date=${today}&i=${cur}`);
      const deep = o.deep.filter((a) => a !== r.answer), common = o.common.filter((a) => a !== r.answer);
      $("others").innerHTML =
        (deep.length ? `<h3>Deepest answers</h3><div class="chips">${deep.map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>` : "") +
        (common.length ? `<h3>Most people say</h3><div class="chips">${common.map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>` : "");
    } catch (e) { /* the reveal is a bonus; the game goes on without it */ }
  }

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy || locked) return;
    const v = $("input").value.trim();
    if (!v) return;
    busy = true; $("enter").disabled = true;
    let res;
    try { res = await api("/api/guess", { method: "POST", body: JSON.stringify({ date: today, i: cur, guess: v }) }); }
    catch (err) { res = { result: "error" }; }
    busy = false; $("enter").disabled = false;
    if (locked) return;
    if (res.result === "hit") return lockIn(res);
    if (Date.now() >= endAt) return lockIn(null, "time");
    if (res.result !== "error") tries.push(v);
    $("feedback").textContent =
      res.result === "ambiguous" ? "More than one answer fits that. Be more specific." :
      res.result === "error" ? "Lost the connection. Try again." : "Not on our shelf. Try another!";
    $("tries").innerHTML = tries.map((t) => `<span>${esc(t)}</span>`).join("");
    replay($("feedback"), "nudge");
    const box = $("play-box"); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");
    $("input").value = ""; $("input").focus();
  });
  // a small press on the input box for every key, like a typewriter
  $("input").addEventListener("input", () => replay($("input"), "tap"));
  $("skip").onclick = () => { if (!busy) lockIn(null, "skip"); };
  $("next").onclick = () => startPrompt();

  // ---------- finish ----------
  function shareText() {
    return `${NAME} No. ${day.number}\n${shelves()} shelves deep \u{1F4DA}\n${state.results.map((r) => tierOf(r).emoji).join("")}\n${location.origin}`;
  }
  function finish(instant) {
    clearInterval(timer);
    if (!state.done) { state.done = true; save(); }
    const streak = bumpStreak();
    show("s-done");
    setDepth(shelves(), !instant);
    $("card-no").textContent = `No. ${day.number}`;
    $("card-rows").innerHTML = state.results.map((r, i) =>
      `<li><div><div class="q">${esc(day.prompts[i].q)}</div><div class="a">${r.tier != null ? esc(r.answer) : "—"}</div></div><div class="stamp">${icon(iconKey(r))}<span class="sr">${esc(tierOf(r).name)}</span></div></li>`).join("");
    $("total-shelves").textContent = shelves();
    $("card-sub").innerHTML = `${points()} of ${day.prompts.length * 100} points<br>Streak: ${streak} day${streak > 1 ? "s" : ""}<span class="icons">${state.results.map((r) => tierOf(r).emoji).join("")}</span>`;
    const stamps = [...document.querySelectorAll(".card-rows .stamp")];
    stamps.forEach((s, i) => setTimeout(() => s.classList.add("in"), instant ? 0 : 450 + i * 260));
    setTimeout(() => { $("stamp-big").classList.add("in"); if (!instant) shakeScreen(); }, instant ? 0 : 450 + stamps.length * 260 + 150);
    renderPassage();
    countdown(); setInterval(countdown, 1000);
  }
  function countdown() {
    const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const s = Math.max(0, Math.floor((t - n) / 1000));
    $("next-in").textContent = `Next shelf in ${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  function renderPassage() {
    const P = window.PASSAGES;
    if (!P || !P.length || !day) return;
    const p = P[(day.number - 1) % P.length];
    const clean = (s) => s.replace(/--/g, "—").replace(/\.\.\.\.?/g, "…").replace(/_([^_]+)_/g, "$1");
    $("passage").innerHTML = `<div class="k">From the stacks: today's passage</div>
      <blockquote>“${esc(clean(p.text))}”</blockquote>
      <div class="cite">— ${esc(p.author)}, <i>${esc(p.book)}</i> (${esc(p.year)})</div>
      <div class="note">${esc(p.note)}</div>
      <a href="https://www.gutenberg.org/ebooks/${Number(p.gid)}" target="_blank" rel="noopener">Read the whole book free →</a>`;
  }
  $("share").onclick = async () => {
    const text = shareText();
    try {
      if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast("Copied! Paste it anywhere."); }
    } catch (e) { /* closing the share sheet is fine */ }
  };

  // ---------- boot ----------
  Scene.init($("scene"));
  setDepth(-1, false);
  load();
})();
