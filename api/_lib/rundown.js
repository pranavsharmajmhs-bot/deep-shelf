// The morning rundown email: yesterday's site and Instagram numbers plus a health check of every
// automation, written by plain code (no AI) from the daily numbers in report.js and sent through
// Resend. Pranav (Dec 17, 2026) asked for every recurring job to run as a script that uses no Claude
// usage; this replaces the "Deep Shelf morning rundown" scheduled task.
//
// Settings (Vercel env, Production): RESEND_API_KEY, RUNDOWN_TO (where it goes; kept out of the
// public repo), RUNDOWN_FROM (optional, default Resend's own test sender, which can only mail the
// Resend account's own address).
"use strict";

const DAY = 86400000;
const REPO = "pranavsharmajmhs-bot/deep-shelf";
const shift = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const signed = (n) => (n > 0 ? "+" + n : String(n));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

// "up 5 from the day before, up 40% on the 7-day average"
function versus(now, before, avg) {
  const bits = [];
  if (num(now) == null) return "";
  if (num(before) != null) bits.push(now === before ? "same as the day before" : `${now > before ? "up" : "down"} ${Math.abs(now - before)} from the day before`);
  if (num(avg) != null && avg > 0) {
    const p = Math.round(((now - avg) / avg) * 100);
    bits.push(Math.abs(p) < 5 ? "about the 7-day average" : `${p > 0 ? "up" : "down"} ${Math.abs(p)}% on the 7-day average`);
  }
  return bits.join(", ");
}

const avgOf = (days, f) => {
  const v = days.map(f).filter((x) => num(x) != null);
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
};
const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n);

// Each section is {label, text, html} so the plain-text and HTML versions say the same thing.
function sections(rep, health) {
  const days = rep.days || [];
  const y = days[0] || {};
  const s = y.site || {};
  const prev = (days[1] || {}).site || {};
  const week = days.slice(1, 8).map((d) => d.site || {});
  const out = [];

  // Site
  const visitors = num(s.visitors) || 0;
  let site = `${visitors} visitor${visitors === 1 ? "" : "s"} (${s.newVisitors || 0} new, ${s.returning || 0} returning), ${versus(visitors, prev.visitors, avgOf(week, (d) => d.visitors))}. `;
  site += `${s.started || 0} started a game and ${s.finished || 0} finished`;
  if (num(s.finishRate) != null) site += ` (${s.finishRate}% finish rate)`;
  site += ".";
  if (num(s.avgShelves) != null) site += ` Average ${s.avgShelves} shelves, best ${s.bestShelves}.`;
  if (num(s.hitRate) != null) site += ` ${s.guessTotal} guesses, ${s.hitRate}% landed.`;
  out.push({ label: "Site", text: site });

  // Where from
  const refs = top(s.referrers, 3).map(([k, v]) => `${k} ${v}`);
  const srcs = top(s.sources, 3).map(([k, v]) => `${k} ${v}`);
  const dev = s.devices || {};
  const devTotal = (dev.mobile || 0) + (dev.desktop || 0) + (dev.tablet || 0);
  let from = refs.length ? `Top referrers: ${refs.join(", ")}.` : "No referrer data.";
  if (srcs.length) from += ` Tagged links: ${srcs.join(", ")}.`;
  if (devTotal) from += ` ${pct(dev.mobile || 0, devTotal)}% on mobile.`;
  const countries = top(s.countries, 4).map(([k, v]) => `${k} ${v}`);
  if (countries.length > 1) from += ` Countries: ${countries.join(", ")}.`;
  out.push({ label: "Where people came from", text: from });

  // Instagram
  const ig = y.instagram;
  if (ig && ig.followers != null) {
    const ch = ig.change || {};
    let t = `${ig.followers} followers${ch.followers != null ? ` (${signed(ch.followers)})` : ""}`;
    const gained = [];
    if (ch.views != null) gained.push(`${signed(ch.views)} views`);
    if (ch.likes != null) gained.push(`${signed(ch.likes)} likes`);
    if (ch.comments != null) gained.push(`${signed(ch.comments)} comments`);
    if (gained.length) t += `, ${gained.join(", ")} since the day before`;
    t += ".";
    // best post of the last 3 days
    const since = Date.parse(y.date) - 2 * DAY;
    const recent = (ig.perPost || []).filter((p) => Date.parse(p.posted) >= since);
    const score = (p) => (p.views != null ? p.views : 0) + 20 * ((p.likes || 0) + 2 * (p.comments || 0));
    const best = recent.sort((a, b) => score(b) - score(a))[0];
    let html = esc(t);
    if (best) {
      const what = [best.views != null ? `${best.views} views` : null, `${best.likes || 0} likes`, `${best.comments || 0} comments`].filter(Boolean).join(", ");
      t += ` Best of the last 3 days: the ${best.format} Reel (${what}) ${best.link}`;
      html += ` Best of the last 3 days: <a href="${esc(best.link)}">the ${esc(best.format)} Reel</a> (${esc(what)}).`;
    }
    out.push({ label: "Instagram", text: t, html });
  } else if (ig && ig.accountError) {
    out.push({ label: "Instagram", text: `Couldn't read the account: ${ig.accountError}` });
  } else {
    out.push({ label: "Instagram", text: "No Instagram numbers in yesterday's snapshot." });
  }
  for (const [name, key, unit] of [["TikTok", "tiktok", "followers"], ["YouTube", "youtube", "subscribers"]]) {
    const v = y[key];
    if (v && v.ok) out.push({ label: name, text: `${v[unit]} ${unit}${v.likes != null ? `, ${v.likes} likes` : ""}${v.views != null ? `, ${v.views} views` : ""}.` });
  }

  // Retention: cohorts with at least 5 people and a known return rate
  const ret = (rep.retention || []).filter((r) => r.size >= 5);
  const bits = [];
  const d1 = ret.filter((r) => r.d1 != null);
  if (d1.length) {
    const n = d1.reduce((a, r) => a + r.size, 0), back = d1.reduce((a, r) => a + r.d1, 0);
    bits.push(`${pct(back, n)}% of first-time visitors came back the next day (${back} of ${n}, all cohorts)`);
  }
  const d7 = ret.filter((r) => r.d7 != null);
  if (d7.length) {
    const n = d7.reduce((a, r) => a + r.size, 0), back = d7.reduce((a, r) => a + r.d7, 0);
    bits.push(`${pct(back, n)}% came back a week later (${back} of ${n})`);
  }
  if (bits.length) out.push({ label: "Retention", text: bits.join("; ") + "." });

  // Friends: only once there is something to report
  const ev = {};
  for (const [k, v] of Object.entries(s.events || {})) { const name = k.split(".")[0]; ev[name] = (ev[name] || 0) + v; }
  const taps = Object.values(s.shares || {}).reduce((a, b) => a + b, 0), sent = (ev.share_done || 0) + (ev.copy_done || 0);
  if (taps || ev.vs_open) {
    let t = `${taps} tapped share or copy and ${sent} went through`;
    if (ev.copy_failed) t += ` (${ev.copy_failed} couldn't copy)`;
    out.push({ label: "Friends", text: `${t}. ${ev.vs_open || 0} opened a friend's challenge and ${ev.vs_finish || 0} finished one.` });
  }

  // Worth noticing: simple rules, only when something stands out
  const notes = [];
  const avgV = avgOf(week, (d) => d.visitors);
  if (avgV >= 5 && visitors >= avgV * 1.5) notes.push(`visitors spiked to ${visitors}, ${Math.round(visitors / avgV * 10) / 10}x the 7-day average`);
  if (avgV >= 5 && visitors <= avgV * 0.6) notes.push(`visitors dropped to ${visitors}, well under the 7-day average of ${avgV}`);
  const seen = new Set(week.flatMap((d) => Object.keys(d.referrers || {})));
  const fresh = top(s.referrers, 10).filter(([k, v]) => v >= 2 && !seen.has(k) && k !== "direct");
  if (fresh.length) notes.push(`new referrer: ${fresh.map(([k, v]) => `${k} (${v})`).join(", ")}`);
  const shares = Object.values(s.shares || {}).reduce((a, b) => a + b, 0);
  if (shares >= 3) notes.push(`${shares} players shared their result`);
  const prevRate = avgOf(week, (d) => d.finishRate);
  if (num(s.finishRate) != null && prevRate != null && s.finishRate <= prevRate - 15) notes.push(`finish rate fell to ${s.finishRate}% (7-day average ${prevRate}%)`);
  if (notes.length) out.push({ label: "Worth noticing", text: notes.join("; ") + "." });

  // Automations
  if (health) out.push({ label: health.ok ? "Automations (all good)" : "Automations (needs a look)", text: health.lines.join(" ") });
  return out;
}

// Checks that every automation did its job. Each check is best effort: a check that can't run
// says so instead of failing the email.
async function checkHealth({ now = new Date(), igStatus, xpStatus, puzzlesLast, queueLast, gh = fetchGitHub } = {}) {
  const lines = [], problems = [];
  const today = now.toISOString().slice(0, 10);
  // Instagram posts due in the last day
  if (igStatus) {
    const due = (igStatus.posts || []).filter((p) => Date.parse(p.at) <= now.getTime() && Date.parse(p.at) > now.getTime() - DAY);
    const posted = due.filter((p) => p.state === "posted" || p.state === "done");
    const bad = due.filter((p) => !(p.state === "posted" || p.state === "done"));
    if (bad.length) problems.push(`${bad.length} of ${due.length} Reels due in the last day didn't go up (${bad.map((p) => `${p.id}: ${p.error || p.state}`).join("; ")}).`);
    else if (due.length) lines.push(`All ${posted.length} Reels due in the last day went up.`);
    const dropped = due.filter((p) => p.musicDropped).length;
    if (dropped) lines.push(`${dropped} went up without their music track.`);
    if (!igStatus.configured) problems.push("The Instagram token is missing.");
  } else problems.push("Couldn't read the Instagram queue status.");
  // The TikTok and YouTube copies. "scheduled" is fine: the next publish run confirms it.
  if (xpStatus && !xpStatus.configured) lines.push("TikTok and YouTube posting isn't switched on yet.");
  else if (xpStatus && !xpStatus.lastRun) lines.push("TikTok and YouTube posting starts at the next publish run.");
  else if (xpStatus) {
    const due = (xpStatus.posts || []).filter((p) => Date.parse(p.at) <= now.getTime() && Date.parse(p.at) > now.getTime() - DAY);
    for (const [key, name] of [["tiktok", "TikTok"], ["youtube", "YouTube"]]) {
      const mine = due.filter((p) => p.platform === key);
      const bad = mine.filter((p) => p.error || p.state === "missed" || p.state === "sending" || p.state === "waiting");
      if (bad.length) problems.push(`${bad.length} of ${mine.length} ${name} posts due in the last day didn't go up (${bad.map((p) => `${p.id}: ${p.error || p.state}`).join("; ")}).`);
      else if (mine.length) lines.push(`${name}: ${mine.filter((p) => p.state === "sent").length} of ${mine.length} confirmed up, the rest scheduled.`);
    }
    const said = ((xpStatus.lastRun || {}).problems || []).filter((m) => / in Buffer|Buffer key|Free plan/.test(m) && !problems.some((x) => x.includes(m.slice(m.indexOf(": ") + 2))));
    if (said.length) problems.push(said.join(" "));
  }
  // Runways
  if (queueLast) {
    const d = Math.round((Date.parse(queueLast.slice(0, 10)) - Date.parse(today)) / DAY);
    (d < 3 ? problems : lines).push(`Reels are queued through ${nice(queueLast.slice(0, 10))} (${d} days).`);
  }
  if (puzzlesLast) {
    const d = Math.round((Date.parse(puzzlesLast) - Date.parse(today)) / DAY);
    (d < 7 ? problems : lines).push(`Puzzles are written through ${nice(puzzlesLast)} (${d} days).`);
  }
  // GitHub Actions runs (the weekly Reels job and the rest) from the public API
  try {
    const runs = await gh(`/repos/${REPO}/actions/runs?per_page=30&event=schedule`);
    const latest = new Map();
    for (const r of runs.workflow_runs || []) if (!latest.has(r.name)) latest.set(r.name, r);
    for (const [name, r] of latest) {
      if (r.status === "completed" && r.conclusion !== "success" && r.conclusion !== "skipped") problems.push(`The "${name}" job failed on ${nice(r.created_at.slice(0, 10))}: ${r.html_url}`);
    }
    if (latest.size && ![...latest.values()].some((r) => r.conclusion && r.conclusion !== "success" && r.conclusion !== "skipped")) lines.push(`Scheduled GitHub jobs: ${[...latest.keys()].join(", ")} all passed last time.`);
  } catch (e) {
    lines.push("Couldn't read the GitHub job history.");
  }
  return { ok: problems.length === 0, problems, lines: [...problems, ...lines] };
}

async function fetchGitHub(path) {
  const res = await fetch("https://api.github.com" + path, { headers: { Accept: "application/vnd.github+json", "User-Agent": "deep-shelf-rundown" }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error("github " + res.status);
  return res.json();
}

const CSV_COLS = ["date", "visitors", "pageviews", "new_visitors", "returning", "started", "finished", "finish_rate_pct", "avg_shelves", "guesses", "hit_rate_pct", "shares", "top_referrer", "ig_followers", "ig_posts", "ig_likes_total", "ig_comments_total", "ig_views_total", "tiktok_followers", "tiktok_likes", "youtube_subscribers", "youtube_views"];
// One row per day, oldest first, same columns as the history.csv the old task kept.
function csv(days) {
  const cell = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [...days].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => {
    const s = d.site || {}, ig = d.instagram || {}, tt = d.tiktok || {}, yt = d.youtube || {};
    const shares = Object.values(s.shares || {}).reduce((a, b) => a + b, 0);
    const ref = top(s.referrers, 1)[0];
    return [d.date, s.visitors, s.pageviews, s.newVisitors, s.returning, s.started, s.finished, s.finishRate, s.avgShelves, s.guessTotal, s.hitRate, shares, ref ? ref[0] : null,
      ig.followers, ig.posts, ig.likes, ig.comments, ig.views, tt.ok ? tt.followers : null, tt.ok ? tt.likes : null, yt.ok ? yt.subscribers : null, yt.ok ? yt.views : null].map(cell).join(",");
  });
  return [CSV_COLS.join(","), ...rows].join("\n") + "\n";
}

// Builds the email from report.report() output (and the health check).
function compose(rep, health) {
  const y = (rep.days || [])[0] || { date: shift(rep.today.date, -1) };
  const secs = sections(rep, health);
  const flag = health && !health.ok ? " – needs a look" : "";
  const subject = `Deep Shelf rundown – ${nice(y.date)}${flag}`;
  const footer = "Sent automatically every morning by the Deep Shelf rundown script. Play: deepshelf.io";
  const text = `Deep Shelf, ${nice(y.date)} (UTC day)\n\n` + secs.map((x) => `${x.label}: ${x.text}`).join("\n\n") + `\n\n${footer}\n`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:620px">`
    + `<p style="font-size:13px;color:#777">Deep Shelf, ${esc(nice(y.date))} (UTC day)</p>`
    + secs.map((x) => `<p><b>${esc(x.label)}:</b> ${x.html || esc(x.text)}</p>`).join("")
    + `<p style="font-size:12px;color:#999">Sent automatically every morning by the Deep Shelf rundown script. Play: <a href="https://deepshelf.io">deepshelf.io</a></p></div>`;
  return { date: y.date, subject, text, html };
}

async function send({ subject, text, html, csvText, date }, env = process.env) {
  const key = (env.RESEND_API_KEY || "").trim(), to = (env.RUNDOWN_TO || "").trim();
  if (!key || !to) return { sent: false, why: !key ? "no RESEND_API_KEY" : "no RUNDOWN_TO" };
  const body = {
    from: (env.RUNDOWN_FROM || "").trim() || "Deep Shelf <onboarding@resend.dev>",
    to: to.split(",").map((s) => s.trim()).filter(Boolean),
    subject, text, html,
    attachments: csvText ? [{ filename: `deep-shelf-history-${date}.csv`, content: Buffer.from(csvText).toString("base64") }] : undefined,
  };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": "rundown-" + date },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) return { sent: false, why: `resend ${res.status}: ${String(out.message || out.name || "").slice(0, 200)}` };
  return { sent: true, id: out.id };
}

module.exports = { compose, sections, checkHealth, csv, send, nice, CSV_COLS };
