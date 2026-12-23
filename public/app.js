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

  // ---------- helpers ----------
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const returning = location.hash.startsWith("#purchase=cs_");
  const unlimited = returning || new URLSearchParams(location.search).has("unlimited");
  const purchase = returning ? location.hash.slice(10) : storeCode();
  function storeCode() {
    try { return localStorage.getItem("shelf-pass"); } catch { return null; }
  }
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
    if (unlimited && day?.token) {
      if (path.includes("?")) path += "&mix=" + day.token.slice(-20);
      opts = { ...opts, headers: { "Content-Type": "application/json", "X-Round": day.token } };
    }
    const res = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, opts));
    if (!res.ok) throw new Error("http " + res.status);
    return res.json();
  }

  // Counts for the daily numbers (POST /api/stats): a page load, a game started, a share click.
  // Fire and forget; a failure never affects the game.
  function track(e, extra) {
    if (unlimited) return;
    try {
      fetch("/api/stats", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ e, date: today, pid: playerId() }, extra)) }).catch(() => {});
    } catch (err) { /* never mind */ }
  }
  // Which app the page is open in. Links tapped in Instagram and TikTok open in their own built-in
  // browser, which has no bookmarks and may not share or add to a calendar.
  const APP = ((ua) => (/Instagram/i.test(ua) ? "instagram" : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? "tiktok" : /FBAN|FBAV/i.test(ua) ? "facebook" : "browser"))(navigator.userAgent || "");
  const inApp = APP !== "browser";
  const event = (name) => track("event", { name, app: APP });
  function trackVisit() {
    let ref = "", src = "";
    try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) {}
    try { const q = new URLSearchParams(location.search); src = q.get("utm_source") || q.get("src") || ""; } catch (e) {}
    const mobile = window.matchMedia ? window.matchMedia("(pointer: coarse)").matches : null;
    track("visit", { ref, src, mobile, app: APP });
  }

  // ---------- state ----------
  let day = null; // {date, number, prompts}
  let state = !unlimited && store.get("ds-" + today, null) || { results: [], done: false };
  const save = () => !unlimited && store.set("ds-" + today, state);
  const points = () => state.results.reduce((s, r) => s + tierOf(r).pts, 0);
  const shelves = () => Math.round(points() / 10);

  // ---------- friend challenges (see challenge.js) ----------
  // The friends whose links were opened today, as [{n, t, shelves}], newest first.
  let friends = [];
  function loadFriends() {
    if (unlimited) return;
    const code = new URLSearchParams(location.search).get("vs");
    const mine = state.results.length === day.prompts.length ? Challenge.encode(day.number, state.results) : null;
    const next = Challenge.remember(store.get("ds-vs", null), today, code, mine);
    store.set("ds-vs", { date: next.date, list: next.list, seen: next.seen });
    friends = next.list.map(Challenge.decode);
    if (next.added) event("vs_open");
  }
  const deepest = () => friends.reduce((a, b) => (b.shelves > a.shelves ? b : a), friends[0]);

  // The deeper the shelf, the older the stacks (see ERAS in scene.js). The HUD names the
  // era, and crossing into an older one during play puts up a banner.
  let shown = 0, shownEra = 0, bannerT;
  function showEra(n, announce) {
    const e = Scene.era(n);
    $("era").textContent = e.name;
    if (announce && e.index > shownEra) {
      replay($("era"), "new");
      const b = $("era-banner");
      b.replaceChildren(...[["small", "Deeper and older"], ["b", e.name], ["span", e.note]].map(([tag, text]) => {
        const x = document.createElement(tag); x.textContent = text; return x;
      }));
      clearTimeout(bannerT);
      if (reduceMotion) { b.classList.add("still"); bannerT = setTimeout(() => b.classList.remove("still"), 2600); }
      else replay(b, "go");
    }
    shownEra = e.index;
  }
  function setDepth(n, animate) {
    Scene.setDepth(n);
    const el = $("depth-n"), box = $("depth");
    const to = Math.max(0, n);
    if (!animate) { shown = to; el.textContent = to; showEra(to, false); return; }
    box.classList.add("sinking");
    const step = () => {
      if (shown < to) { shown++; el.textContent = shown; replay(el, "bump"); showEra(shown, true); setTimeout(step, 70); }
      else box.classList.remove("sinking");
    };
    step();
  }

  // ---------- intro ----------
  $("books").innerHTML = TIERS.map((_, i) => `<span class="bk">${icon(i)}</span>`).join("");
  $("glass").innerHTML = Scene.hourglass();

  // Counted from the shelf's own date, so a game finished just after midnight keeps its streak.
  function dayBack(n) { const [y, m, d] = today.split("-").map(Number); return iso(new Date(y, m - 1, d - n)); }
  const yesterday = () => dayBack(1);
  function streakNow() {
    const s = store.get("ds-streak", { last: null, n: 0 });
    const y = yesterday();
    return s.last === today || s.last === y ? s.n : 0;
  }
  function bumpStreak() {
    const s = store.get("ds-streak", { last: null, n: 0 });
    if (s.last === today) return s.n;
    const y = yesterday();
    const n = s.last === y ? s.n + 1 : 1;
    store.set("ds-streak", { last: today, n });
    return n;
  }

  function showOffer() {
    const play = () => unlimited ? location.reload() : location.assign("?unlimited");
    if (purchase) {
      $("unlock").textContent = unlimited ? "Play another round" : "Play Unlimited";
      $("unlock").onclick = play;
      $("restore-label").textContent = "Manage access code";
      $("access").value = purchase;
    } else {
      const button = $("unlock");
      button.textContent = "View Unlimited · $5";
      button.setAttribute("aria-haspopup", "dialog");
      const dialog = document.createElement("dialog");
      dialog.className = "unlimited";
      dialog.setAttribute("aria-labelledby", "checkout-title");
      dialog.innerHTML = `
        <form method="dialog" class="box">
          <div aria-hidden="true" class="books">${icon(4)}</div>
          <h2 id="checkout-title">Deep Shelf Unlimited</h2>
          <p>Five prompts per round, shuffled from past shelves. Play again whenever you like.</p>
          <hr>
          <p><strong>$5.00 USD</strong> · One-time purchase</p>
          <p>Checkout coming soon. The daily shelf is free.</p>
          <button class="btn gold wide" autofocus>Back to results</button>
        </form>`;
      Object.assign(dialog.style, {
        position: "fixed", margin: "auto", width: "min(92vw, 390px)",
        padding: "8px", background: "var(--ink)", border: "4px solid var(--gold)"
      });
      document.body.append(dialog);
      button.onclick = () => dialog.showModal();
      const restore = $("restore-label").parentElement;
      restore.hidden = true;
      api("/api/today?unlimited=1").then(({ checkout }) => {
        restore.hidden = !checkout;
      }).catch(() => {});
    }
    $("restore").onclick = () => {
      const code = $("access").value.trim();
      if (!/^cs_(test|live)_[a-zA-Z0-9]{15,200}$/.test(code)) return toast("Check your access code");
      if (unlimited) {
        location.hash = "purchase=" + code;
        location.reload();
      } else location.assign("/?unlimited#purchase=" + code);
    };
    $("offer").hidden = false;
  }

  async function load() {
    show("s-intro");
    $("start").disabled = true; $("start-label").textContent = "Opening the library"; $("start").classList.add("loading");
    try {
      if (unlimited) {
        day = await api("/api/today?unlimited=1", { method: "POST", body: JSON.stringify({ code: purchase }) });
        try {
          localStorage.setItem("shelf-pass", purchase);
          history.replaceState(null, "", "?unlimited");
        } catch {}
        $("receipt").hidden = false;
        $("receipt").open = returning;
        $("code").value = purchase;
        $("code").onclick = () => $("code").select();
        $("member").href = "/";
        $("member").textContent = "Back to daily";
      } else {
        day = await api("/api/today?date=" + today);
      }
      $("member").hidden = !purchase;
    } catch (e) {
      if (unlimited) $("error-text").textContent = "Couldn’t verify your purchase. Retry or return to daily results to restore your code.";
      show("s-error");
      return;
    }
    loadFriends();
    const st = streakNow();
    $("intro-meta").textContent = `No. ${day.number} · ${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}` ;
    renderNudge(st);
    $("start").disabled = false; $("start-label").textContent = friends.length && deepest().shelves ? `Beat ${deepest().shelves} shelves` : "Play today's shelf"; $("start").classList.remove("loading");
    if (unlimited) {
      $("intro-meta").textContent = "Unlimited · From the archives";
      $("start-label").textContent = "Play Unlimited";
    }
    $("intro-meta").classList.add("in");
    if (state.done || state.results.length >= day.prompts.length) return finish(true);
    if (state.results.length > 0) { setDepth(shelves(), false); return startPrompt(); }
    setDepth(-1, false);
  }
  // Above Play: a friend's challenge, else the streak at stake, else a returning reader's best.
  function renderNudge(streak) {
    const el = $("nudge");
    let html = "";
    if (friends.length) {
      const f = deepest(), n = f.shelves === 1 ? "1 shelf" : f.shelves + " shelves";
      html = f.n === day.number ? `A friend went <b>${n}</b> deep. Your turn!` : `A friend went <b>${n}</b> deep on No. ${f.n}. Your turn!`;
    } else if (!unlimited && streak) html = `<b>${streak} day streak.</b> Play to make it ${streak + 1}.`;
    else if (!unlimited) {
      const past = playedGames();
      if (past.length) html = `Welcome back. Your best is <b>${Math.max(...past.map((g) => g.shelves))} shelves</b>.`;
    }
    el.innerHTML = html; el.hidden = !html;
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
    Scene.react("nervous", on > 0 && on <= 5);
  }

  function startPrompt() {
    cur = state.results.length;
    if (cur >= day.prompts.length) return finish(false);
    if (cur === 0 && !state.started) { state.started = true; save(); track("start"); }
    const p = day.prompts[cur];
    tries = []; busy = false; locked = false;
    show("s-play");
    renderPips();
    $("p-no").textContent = `Prompt ${cur + 1} of ${day.prompts.length}`;
    $("p-src").textContent = p.src;
    $("p-q").textContent = p.q;
    $("p-rule").textContent = p.rule || ""; $("p-rule").hidden = !p.rule;
    replay($("p-q"), "wipe");
    $("p-input").hidden = false; $("p-reveal").hidden = true;
    $("feedback").textContent = ""; $("tries").innerHTML = ""; $("input").value = "";
    hideFix();
    const box = $("play-box"); box.classList.remove("shake"); replay(box, "enter");
    endAt = Date.now() + SECONDS * 1000;
    clearInterval(timer); timer = setInterval(tick, 200); tick();
    // iPhones only open the keyboard for a focus made during the tap itself, so focus now
    $("input").focus();
    setTimeout(() => { if (!locked) $("input").focus(); }, 60);
  }
  function tick() {
    const left = Math.max(0, endAt - Date.now());
    renderTimer(left);
    if (left > 0 || busy || locked) return;
    // the bell takes whatever is in the box, so a right answer never dies for want of a tap on Go
    const v = $("input").value.trim();
    if (!v) return lockIn(null, "time");
    guess(v);
  }

  function lockIn(hit, why) {
    if (locked) return;
    locked = true;
    clearInterval(timer);
    hideFix();
    const r = hit ? { tier: hit.tier, answer: hit.answer } : { tier: null, why };
    state.results.push(r); save();
    renderPips(true);
    reveal(r);
    Scene.react("nervous", false);
    if (hit) { pop("+" + TIERS[hit.tier].pts); setDepth(shelves(), true); Scene.react("hit", hit.tier); }
    else { shakeScreen(); Scene.react("miss"); }
  }

  async function reveal(r) {
    $("p-input").hidden = true; $("p-reveal").hidden = false;
    const t = tierOf(r), k = iconKey(r);
    const line = r.tier == null ? (r.why === "time" ? "Time's up! The candle burned out." : "Skipped. On to the next shelf.") : `You said <b>${esc(r.answer)}</b>.`;
    const hit = $("hit");
    hit.className = "hit" + (r.tier === 4 ? " tier4" : "");
    hit.innerHTML = `${icon(k)}<div><div class="tname ${r.tier != null ? "t" + r.tier + "c" : ""}">${t.name}</div><div class="tpts">${r.tier != null ? "+" + t.pts + " points" : "0 points"}</div></div><p class="yours">${line}</p>`;
    $("next").textContent = cur === day.prompts.length - 1 ? "See my results" : "Next prompt";
    $("others").innerHTML = "";
    const f = friends.find((x) => x.n === day.number), ft = f && f.t[cur];
    $("vs-line").hidden = !f;
    if (f) $("vs-line").innerHTML = ft === "x" ? "Your friend <b>missed</b> this one." : `Your friend found a <b>${TIERS[ft].name}</b> here.`;
    setTimeout(() => $("next").focus(), 50);
    try {
      const o = await api(`/api/reveal?date=${today}&i=${cur}`);
      const deep = o.deep.filter((a) => a !== r.answer), common = o.common.filter((a) => a !== r.answer);
      $("others").innerHTML =
        (deep.length ? `<h3>Deepest answers</h3><div class="chips">${deep.map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>` : "") +
        (common.length ? `<h3>Most people say</h3><div class="chips">${common.map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>` : "");
    } catch (e) { /* the reveal is a bonus; the game goes on without it */ }
  }

  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("input").value.trim();
    if (v && !busy && !locked) guess(v);
  });
  async function check(v) {
    try { return await api("/api/guess", { method: "POST", body: JSON.stringify({ date: today, i: cur, guess: v }) }); }
    catch (err) { return { result: "error" }; }
  }
  async function guess(v) {
    busy = true; $("enter").disabled = true;
    let res = await check(v);
    // out of time to confirm a "did you mean", so take the fix as read
    if (Date.now() >= endAt && res.result === "suggest" && typeof res.answer === "string") res = await check(res.answer);
    busy = false; $("enter").disabled = false;
    if (locked) return;
    if (res.result === "hit") { if (Date.now() >= endAt) event("buzzer"); return lockIn(res); }
    if (Date.now() >= endAt) return lockIn(null, "time");
    // a misspelling, or a guess that fits a few answers: ask first, and it costs nothing
    if (res.result === "suggest" && typeof res.answer === "string") return offerFix(v, [res.answer]);
    if (res.result === "choose" && Array.isArray(res.answers) && res.answers.length) return offerFix(v, res.answers.slice(0, 3).map(String));
    hideFix();
    if (res.result !== "error") tries.push(v);
    $("feedback").textContent =
      res.result === "ambiguous" ? "More than one answer fits that. Be more specific." :
      res.result === "error" ? "Lost the connection. Try again." :
      res.why ? "Not on this shelf: " + res.why : "Not on our shelf. Try another!";
    $("tries").innerHTML = tries.map((t) => `<span>${esc(t)}</span>`).join("");
    replay($("feedback"), "nudge");
    Scene.react("miss");
    const box = $("play-box"); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");
    $("input").value = ""; $("input").focus();
  }
  // ---------- did you mean ----------
  // The server writes the fix into the box; Go again keeps it, typing anything else drops it,
  // and Escape puts back what was typed. Several answers come up as buttons to pick from.
  let offer = null;
  const ARROW = '<svg class="fix-arrow" viewBox="0 0 7 5" aria-hidden="true"><path d="M0 2h6v1H0zM4 0h1v1H4zM5 1h1v1H5zM5 3h1v1H5zM4 4h1v1H4z"/></svg>';
  function offerFix(typed, names) {
    offer = { typed, names };
    const fix = $("fix"), input = $("input");
    $("feedback").textContent = "";
    if (names.length === 1) {
      fix.innerHTML = `<p class="fix-row"><span class="sr">Did you mean </span><s>${esc(typed)}</s>${ARROW}<b>${esc(names[0])}</b><span class="sr">?</span></p>` +
        `<p class="fix-help">Press <kbd>Go</kbd> again to keep it, or edit it</p>`;
      input.value = names[0];
      $("form").classList.add("confirm");
    } else {
      fix.innerHTML = `<p class="fix-help">A few answers fit <q>${esc(typed)}</q>. Which one?</p>` +
        `<div class="fix-opts">${names.map((n, k) => `<button type="button" class="fix-opt" data-k="${k}">${esc(n)}</button>`).join("")}</div>`;
      $("form").classList.remove("confirm");
    }
    fix.hidden = false;
    replay(fix, "in");
    Scene.react("think");
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* some inputs refuse */ }
  }
  function hideFix() {
    offer = null;
    $("fix").hidden = true; $("fix").innerHTML = "";
    $("form").classList.remove("confirm");
  }
  $("fix").addEventListener("click", (e) => {
    const b = e.target.closest(".fix-opt");
    if (!b || !offer || busy || locked) return;
    const name = offer.names[+b.dataset.k];
    if (!name) return;
    $("input").value = name;
    hideFix();
    $("enter").click();
  });
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Escape" && offer) { $("input").value = offer.typed; hideFix(); }
  });

  // a small press on the input box for every key, like a typewriter
  $("input").addEventListener("input", () => {
    replay($("input"), "tap"); Scene.react("type");
    if (offer && !(offer.names.length === 1 && $("input").value === offer.names[0])) hideFix();
  });
  $("skip").onclick = () => { if (!busy) lockIn(null, "skip"); };
  $("next").onclick = () => startPrompt();

  // ---------- finish: the results page ----------
  // Reading ranks by total shelves (0 to 50). Five Paperbacks land in the first,
  // five Hardcovers in the middle, and the last one takes mostly First Editions.
  const RANKS = [
    { min: 0, max: 9, tier: 0, name: "Browser", line: "Still at the front table. Plenty of library below." },
    { min: 10, max: 19, tier: 1, name: "Regular", line: "The librarian knows you by name." },
    { min: 20, max: 29, tier: 2, name: "Bookworm", line: "Well past the reading room. Nice." },
    { min: 30, max: 39, tier: 3, name: "Collector", line: "Rare books room. Someone fetch the white gloves." },
    { min: 40, max: 50, tier: 4, name: "Archivist", line: "Down in the vaults with the first editions." },
  ];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ptsOf = (r) => ((r && TIERS[r.tier]) || MISS).pts;
  const missLine = (r) => (r.why === "time" ? "Out of time" : "Skipped");
  let answers = null, answersFailed = false, cdTimer = null, stats = null;

  function shareText() {
    return `${NAME} ${unlimited ? "Unlimited" : "No. " + day.number}\n${shelves()} shelves deep \u{1F4DA}\n${state.results.map((r) => tierOf(r).emoji).join("")}\n${unlimited ? "Can you go deeper?" : "Beat me:"}\n${location.origin}/?${unlimited ? "" : `vs=${Challenge.encode(day.number, state.results)}&`}src=share`;
  }

  function finish(instant) {
    clearInterval(timer);
    if (!state.done) { state.done = true; save(); if (friends.length) event("vs_finish"); }
    const streak = unlimited ? 0 : bumpStreak();
    show("s-done");
    window.scrollTo(0, 0);
    setDepth(shelves(), !instant);
    Scene.react("done");
    renderHero(instant);
    renderLog();
    renderRanks();
    renderCatch();
    showOffer();
    if (unlimited) {
      $("h-book").parentElement.hidden = true;
      $("tomorrow").hidden = true;
      $("passage").hidden = true;
      revealOnScroll();
      loadAnswers();
      return;
    }
    renderFriends();
    renderTomorrow(streak);
    renderStats(streak);
    renderPassage();
    revealOnScroll();
    loadAnswers();
    loadStats();
    countdown(); clearInterval(cdTimer); cdTimer = setInterval(countdown, 1000);
  }

  function countUp(el, to, ms) {
    if (reduceMotion || to <= 0) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderHero(instant) {
    $("end-no").textContent = unlimited ? "Unlimited complete" : `No. ${day.number} complete`;
    $("end-date").textContent = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
    $("end-pts").textContent = `${points()} of ${day.prompts.length * 100} points`;
    const era = Scene.era(shelves());
    $("end-era").textContent = era.index ? (/BC$/.test(era.name) ? "back in " : "back in the ") + era.name : "";
    const big = $("total-shelves");
    if (instant) big.textContent = shelves(); else { big.textContent = "0"; setTimeout(() => countUp(big, shelves(), 1100), 250); }
  }

  // Each prompt lowers a ribbon from the top shelf; the rarer the copy, the deeper it goes.
  function renderLog() {
    const n = state.results.length, plot = $("log-plot");
    plot.innerHTML = [0, 25, 50, 75, 100].map((v) => `<div class="gl g${v}"><span>${v}</span></div>`).join("") +
      state.results.map((r, i) => {
        const label = `${i + 1}. ${r.tier != null ? `${r.answer}, ${tierOf(r).name}` : missLine(r)}`;
        return `<div class="col${r.tier == null ? " miss" : ""}" title="${esc(label)}"><i class="rib${r.tier != null ? " k" + r.tier : ""}"><span class="bk">${icon(iconKey(r))}</span></i><span class="xl">${i + 1}</span></div>`;
      }).join("");
    [...plot.querySelectorAll(".col")].forEach((c, i) => {
      c.style.left = (i * 100) / n + "%";
      c.style.width = 100 / n + "%";
      c.style.setProperty("--i", i);
      c.querySelector(".rib").style.height = ptsOf(state.results[i]) + "%";
    });
    $("log").setAttribute("aria-label", "Shelf log: " + state.results.map((r, i) => `prompt ${i + 1}, ${tierOf(r).name}`).join("; "));
  }

  function renderRanks() {
    const s = shelves();
    $("ranks").innerHTML = RANKS.map((k) => {
      const me = s >= k.min && (s <= k.max || k === RANKS[RANKS.length - 1]);
      return `<li class="${me ? "me" : ""}"><span class="ic">${icon(k.tier)}</span><span class="rg k${k.tier}">${k.min}&ndash;${k.max}</span><span class="ln"><b>${k.name}.</b> ${k.line}${me ? ' <em class="you">you</em>' : ""}</span></li>`;
    }).join("");
  }

  // ---------- the stacks: your answers, and every answer on the shelf ----------
  const filters = [];
  function renderCatch() {
    $("catch").innerHTML = state.results.map((r, i) => {
      const t = tierOf(r), k = r.tier != null ? "k" + r.tier : "";
      filters[i] = { tier: "all", q: "", limit: PAGE };
      return `<li class="ct${r.tier == null ? " miss" : ""}" id="ct-${i}">
        <button class="ct-row" type="button" aria-expanded="false" aria-controls="ct-panel-${i}">
          <span class="n">${i + 1}</span><span class="ic">${icon(iconKey(r))}</span>
          <span class="body"><span class="q">${esc(day.prompts[i].q)}</span><span class="a">${r.tier != null ? esc(r.answer) : missLine(r)}</span><span class="t ${k}">${esc(t.name)}</span><span class="who" id="who-${i}"></span></span>
          <span class="pts ${k}">${t.pts}</span><span class="pm" aria-hidden="true">+</span>
        </button>
        <div class="ct-panel" id="ct-panel-${i}" inert><div class="ct-in"><div class="ct-pad"></div></div></div>
      </li>`;
    }).join("");
    document.querySelectorAll(".ct-row").forEach((b, i) => { b.onclick = () => toggleCatch(i); });
  }

  function toggleCatch(i) {
    const li = $("ct-" + i), open = !li.classList.contains("open");
    li.classList.toggle("open", open);
    li.querySelector(".ct-row").setAttribute("aria-expanded", open);
    li.querySelector(".ct-panel").inert = !open;
    if (open) renderPanel(i);
  }

  function renderPanel(i) {
    const pad = $("ct-" + i).querySelector(".ct-pad");
    if (!answers) {
      pad.innerHTML = `<p class="afoot">${answersFailed ? "Couldn't reach the stacks. Try again in a moment." : "Fetching every answer…"}</p>`;
      if (answersFailed) loadAnswers();
      return;
    }
    const list = answers[i] || [], f = filters[i];
    const count = (t) => list.filter((e) => e[0] === t).length;
    const chip = (key, label, n, cls) => `<button class="fchip ${cls}" type="button" data-t="${key}" aria-pressed="${f.tier === key}">${label} <span>${n}</span></button>`;
    pad.innerHTML = `<div class="fchips">${chip("all", "All", list.length, "")}${[4, 3, 2, 1, 0].filter((t) => count(t)).map((t) => chip(String(t), TIERS[t].name, count(t), "k" + t)).join("")}</div>
      <label class="sr" for="find-${i}">Search every answer</label>
      <input class="find" id="find-${i}" type="search" placeholder="Search every answer" autocomplete="off" spellcheck="false" maxlength="40" value="${esc(f.q)}">
      <ul class="alist"></ul><p class="afoot"></p><button class="fchip more" type="button" hidden></button>`;
    pad.querySelectorAll(".fchip").forEach((c) => { c.onclick = () => { f.tier = c.dataset.t; f.limit = PAGE; pad.querySelectorAll(".fchip").forEach((x) => x.setAttribute("aria-pressed", x === c)); renderList(i); }; });
    pad.querySelector(".find").oninput = (e) => { f.q = e.target.value; f.limit = PAGE; renderList(i); };
    pad.querySelector(".more").onclick = () => { f.limit += PAGE; renderList(i); };
    renderList(i);
  }

  const PAGE = 150;
  const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  function renderList(i) {
    const pad = $("ct-" + i).querySelector(".ct-pad"), list = answers[i] || [], f = filters[i];
    const mine = state.results[i] && state.results[i].answer, q = fold(f.q.trim());
    const rows = list.filter((e) => (f.tier === "all" || String(e[0]) === f.tier) && (!q || fold(e[1]).includes(q)));
    // Deep shelves hold close to a thousand answers: draw them a page at a time.
    const shown = rows.slice(0, f.limit), at = rows.findIndex((e) => e[1] === mine);
    if (at >= f.limit) shown.unshift(rows[at]);
    pad.querySelector(".alist").innerHTML = shown.map((e, k) =>
      `<li class="${e[1] === mine ? "mine" : ""}"><span class="ic">${icon(e[0])}</span><span class="nm">${esc(e[1])}${e[2] ? `<span class="from">${esc(e[2])}</span>` : ""}${e[1] === mine ? ' <em class="you">yours</em>' : ""}${readersFor(i, e[1])}</span><span class="pt k${e[0]}">+${TIERS[e[0]].pts}</span></li>`).join("");
    pad.querySelectorAll(".alist li").forEach((li, k) => li.style.setProperty("--k", Math.min(k, 12)));
    pad.querySelector(".afoot").textContent = !rows.length ? "Nothing on this shelf matches."
      : rows.length > f.limit ? `Showing ${fmt(f.limit)} of ${fmt(rows.length)} answers` : `${fmt(rows.length)} of ${fmt(list.length)} answers`;
    const more = pad.querySelector(".more"), left = rows.length - f.limit;
    more.hidden = left <= 0;
    more.textContent = left > 0 ? `Show ${fmt(Math.min(PAGE, left))} more` : "";
  }

  async function loadAnswers() {
    if (answers) return;
    try { answers = (await api("/api/answers?date=" + today)).prompts; answersFailed = false; }
    catch (e) { answersFailed = true; }
    document.querySelectorAll(".ct.open").forEach((li) => renderPanel(Number(li.id.slice(3))));
  }

  // ---------- today's readers ----------
  // The game is counted once (POST /api/finish); after that the page just reads the
  // numbers. If counting is off or unreachable, these parts stay hidden.
  function playerId() {
    let id = store.get("ds-id", null);
    if (typeof id !== "string" || !/^[a-z0-9]{12,40}$/.test(id)) {
      const a = new Uint8Array(12);
      crypto.getRandomValues(a);
      id = [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
      store.set("ds-id", id);
    }
    return id;
  }
  async function loadStats() {
    try {
      if (!state.sent) {
        stats = await api("/api/finish", { method: "POST", body: JSON.stringify({ date: today, pid: playerId(), answers: state.results.map((r) => (r.tier != null ? r.answer : null)) }) });
        state.sent = true; save();
      } else stats = await api("/api/stats?date=" + today);
    } catch (e) { return; }
    if (!stats || !Array.isArray(stats.scores) || !stats.players) return;
    renderReaders();
  }
  const fmt = (n) => Number(n).toLocaleString();
  function readersFor(i, name) {
    const n = stats && stats.picks && stats.picks[i] ? stats.picks[i][name] || 0 : 0;
    return n ? ` <small class="cnt">${fmt(n)} reader${n === 1 ? "" : "s"}</small>` : "";
  }
  function renderReaders() {
    const mine = shelves(), total = stats.players, others = Math.max(0, total - 1);
    const below = stats.scores.slice(0, mine).reduce((a, b) => a + b, 0);
    const line = $("end-rank"), pct = others ? Math.round((100 * Math.min(below, others)) / others) : 0;
    // On a low day, lead with an answer nobody else gave; the chart below still shows the full spread.
    const only = state.results.map((r, i) => (r.tier != null && (stats.picks[i] || {})[r.answer] <= 1 ? r : null)).filter(Boolean).sort((a, b) => b.tier - a.tier)[0];
    line.innerHTML = !others ? "You're the first reader to finish today"
      : pct >= 40 ? `Deeper than <b>${pct}%</b> of today's ${fmt(total)} readers`
      : only && others >= 3 ? `Of today's ${fmt(total)} readers, only you said <b>${esc(only.answer)}</b>`
      : `${fmt(total)} readers have finished today's shelf`;
    line.hidden = false;
    $("readers-n").textContent = `${fmt(total)} finished`;
    renderDist(mine);
    $("sec-readers").hidden = false;
    state.results.forEach((r, i) => {
      if (r.tier == null) return;
      const n = Math.max(0, ((stats.picks[i] || {})[r.answer] || 1) - 1);
      $("who-" + i).textContent = n ? `${fmt(n)} other reader${n === 1 ? "" : "s"} chose this` : "Nobody else chose this";
    });
    document.querySelectorAll(".ct.open").forEach((li) => renderList(Number(li.id.slice(3))));
  }
  // A smoothed spread of everyone's shelves, drawn in two-unit pixel columns, with a
  // marker where you landed.
  function renderDist(mine) {
    const S = stats.scores, W = S.length, H = 32, sig = 2.2, d = [];
    for (let x = 0; x < W; x++) {
      let v = 0;
      S.forEach((c, k) => { if (c) v += c * Math.exp(-((x - k) * (x - k)) / (2 * sig * sig)); });
      d.push(v);
    }
    const max = Math.max(...d) || 1;
    let bars = "", caps = "";
    d.forEach((v, x) => {
      const h = v > max * 0.01 ? Math.max(1, Math.round((v / max) * H)) : 0;
      if (!h) return;
      bars += `<rect x="${x * 2}" y="${H + 2 - h}" width="2" height="${h}"/>`;
      caps += `<rect x="${x * 2}" y="${H + 2 - h}" width="2" height="1"/>`;
    });
    const pct = (v) => ((v * 2 + 1) / (W * 2)) * 100;
    $("dist").innerHTML = `<div class="dist-plot"><svg viewBox="0 0 ${W * 2} ${H + 2}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
        <g class="bars">${bars}</g><g class="caps">${caps}</g><rect class="mk" x="${mine * 2 + 0.5}" y="0" width="1" height="${H + 2}"/></svg>
        <span class="you-mark">You</span></div>
      <div class="dist-axis">${[0, 10, 20, 30, 40, 50].map((v) => `<span>${v}</span>`).join("")}</div>`;
    $("dist").querySelector(".you-mark").style.left = pct(mine) + "%";
    $("dist").querySelectorAll(".dist-axis span").forEach((sp, k) => { sp.style.left = pct(k * 10) + "%"; });
  }

  // ---------- logbook ----------
  // every finished game this browser remembers, as [{date, shelves}]
  function playedGames() {
    const out = [];
    try {
      for (let k = 0; k < localStorage.length; k++) {
        const key = localStorage.key(k);
        if (!/^ds-\d{4}-\d{2}-\d{2}$/.test(key)) continue;
        const s = store.get(key, null);
        if (!s || !s.done || !Array.isArray(s.results)) continue;
        out.push({ date: key.slice(3), shelves: Math.round(s.results.reduce((a, r) => a + ptsOf(r), 0) / 10) });
      }
    } catch (e) { /* storage blocked: today's game still counts */ }
    return out;
  }
  function renderStats(streak) {
    const past = playedGames();
    let played = past.length, sum = past.reduce((a, g) => a + g.shelves, 0), best = Math.max(0, ...past.map((g) => g.shelves));
    if (!played) { played = 1; sum = best = shelves(); }
    const cell = (label, v) => `<div><b>${v}</b><span>${label}</span></div>`;
    $("stats").innerHTML = cell("Streak", streak) + cell("Played", played) + cell("Avg", Math.round(sum / played)) + cell("Best", best);
  }

  // ---------- you against your friends ----------
  function renderFriends() {
    $("vs").hidden = !friends.length;
    if (!friends.length) return;
    const mine = { me: true, n: day.number, t: Challenge.encode(day.number, state.results).split("-")[1], shelves: shelves() };
    const names = friends.length > 1 ? friends.map((_, i) => `Friend ${friends.length - i}`) : ["Friend"];
    const rows = [mine, ...friends.map((f, i) => ({ ...f, name: names[i] }))].sort((a, b) => b.shelves - a.shelves);
    $("vs-head").textContent = Challenge.verdict(shelves(), friends);
    $("vs-rows").innerHTML = rows.map((r) => `<li class="${r.me ? "me" : ""}"><span class="nm">${r.me ? "You" : r.name}${r.n !== day.number ? `<small>No. ${r.n}</small>` : ""}</span>` +
      `<span class="cp" aria-hidden="true">${[...r.t].map((c) => `<span class="${c === "x" ? "miss" : ""}">${icon(c === "x" ? "miss" : Number(c))}</span>`).join("")}</span><b>${r.shelves}<span class="sr"> shelves</span></b></li>`).join("");
  }

  // ---------- tomorrow: the streak, the last seven days, what's next and a reminder ----------
  function renderTomorrow(streak) {
    const best = new Map(playedGames().map((g) => [g.date, g.shelves]));
    $("streak-line").innerHTML = streak > 1 ? `<b>${streak} days in a row.</b> Come back tomorrow for ${streak + 1}.` : "<b>Day 1 of your streak.</b> Come back tomorrow for day 2.";
    $("week").innerHTML = [6, 5, 4, 3, 2, 1, 0].map((n) => {
      const date = dayBack(n), [y, m, d] = date.split("-").map(Number), s = best.get(date);
      const name = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short" });
      const tier = s == null ? null : RANKS.findIndex((r) => s <= r.max);
      return `<li class="${s == null ? "off" : ""}${n ? "" : " now"}"><span class="bk" aria-hidden="true">${icon(tier == null ? "miss" : tier)}</span><span>${esc(name)}</span><span class="sr">${s == null ? "not played" : s + " shelves"}</span></li>`;
    }).join("");
    $("next-topic").hidden = !day.next;
    if (day.next) $("next-topic").innerHTML = `On tomorrow's shelf: <b>${esc(day.next)}</b>`;
    $("in-app").hidden = !inApp;
    $("remind").hidden = inApp;
  }
  // A plain daily calendar entry; nothing is signed up for and nothing leaves the phone.
  const ANDROID = /Android/i.test(navigator.userAgent || "");
  $("remind").href = ANDROID
    ? "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: "Play Deep Shelf", details: "Today's shelf: https://deepshelf.io/?src=reminder", dates: `${today.replace(/-/g, "")}T160000/${today.replace(/-/g, "")}T160500`, recur: "RRULE:FREQ=DAILY" })
    : "/reminder.ics";
  if (ANDROID) { $("remind").target = "_blank"; $("remind").rel = "noopener"; }
  $("remind").addEventListener("click", () => event("remind"));
  // Chrome on Android offers a home-screen icon; the button only shows when it does.
  let install = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); install = e; $("install").hidden = false; });
  $("install").onclick = () => { if (!install) return; install.prompt(); install = null; $("install").hidden = true; event("install"); };

  function countdown() {
    if (iso(new Date()) !== today) { // midnight has passed with the results still open
      clearInterval(cdTimer);
      $("next-in").hidden = true; $("play-new").hidden = false;
      return;
    }
    const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const s = Math.max(0, Math.floor((t - n) / 1000));
    $("next-in").innerHTML = `Next shelf in <b>${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}</b>`;
  }
  $("play-new").onclick = () => location.assign("/");
  // A tab left open overnight opens on the new shelf, not yesterday's results. A game in
  // progress is left alone.
  function freshen() {
    if (document.visibilityState !== "visible" || unlimited || iso(new Date()) === today) return;
    if (!$("s-play").classList.contains("on")) location.replace("/");
  }
  document.addEventListener("visibilitychange", freshen);
  addEventListener("pageshow", (e) => { if (e.persisted) freshen(); });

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

  // Sections slide in as they scroll into view, a beat apart.
  function revealOnScroll() {
    const els = [...document.querySelectorAll("#s-done .rv:not(.in)")];
    if (!("IntersectionObserver" in window) || reduceMotion) return els.forEach((e) => e.classList.add("in"));
    const io = new IntersectionObserver((ents) => {
      let k = 0;
      ents.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        setTimeout(() => e.target.classList.add("in"), k++ * 120);
      });
    }, { rootMargin: "0px 0px -6% 0px" });
    els.forEach((e) => io.observe(e));
  }

  // ---------- sharing ----------
  // Built-in browsers can lack the share sheet and refuse the clipboard, so each way falls back
  // to the next, and the last resort is the text itself in a box, ready to copy by hand.
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* try the old way */ }
    const box = document.createElement("textarea");
    box.value = text; box.readOnly = true; box.className = "sr";
    document.body.append(box);
    box.select(); box.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { /* not here either */ }
    box.remove();
    return ok;
  }
  async function copyResult() {
    if (await copyText(shareText())) { event("copy_done"); return toast("Copied! Paste it to a friend."); }
    event("copy_failed");
    $("by-hand").hidden = false;
    $("by-hand-text").value = shareText();
    $("by-hand-text").focus(); $("by-hand-text").select();
  }
  $("copy").onclick = () => { track("share", { how: "copy" }); copyResult(); };
  $("share").onclick = async () => {
    track("share", { how: "share" });
    if (!navigator.share) return copyResult();
    try { await navigator.share({ text: shareText() }); event("share_done"); }
    catch (e) {
      if (e && e.name === "AbortError") return event("share_closed"); // they changed their mind
      event("share_failed");
      copyResult();
    }
  };
  $("copy").hidden = !navigator.share; // without a share sheet the main button already copies

  // ---------- boot ----------
  Scene.init($("scene"));
  setDepth(-1, false);
  load();
  trackVisit();
})();
