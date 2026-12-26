// Posts the Instagram Reels queue (ig-queue.json) to TikTok and YouTube Shorts too, through Buffer
// (Pranav, Dec 23, 2026: "post the same reels to all platforms"). Buffer, because TikTok keeps
// everything an unaudited app posts private and doesn't approve apps made for one's own account;
// Buffer is an approved app, and its free plan includes the API.
//
// It runs inside the Instagram cron (api/cron/ig-publish.js, three times a day), next to the
// Instagram run and never in its way. Each run hands Buffer every Reel due within HORIZON, with the
// Reel's own `at` as its exact posting time (YouTube: see timeOf); a Reel already past `at` but still before `until` goes
// up at once, and one past `until` is skipped, the same rule Instagram follows. The next run asks
// Buffer whether the scheduled ones really went up.
//
// Same video file as Instagram. The Instagram library track is not in the file (Instagram adds it
// when posting), and Buffer can't add sounds, so these copies carry only the Reel's own sound.
//
// Nothing posts twice: a Reel is marked "sending" before the call to Buffer, and if the answer never
// arrives it stays that way ("unsure") and is reported rather than sent again.
//
// Settings (Vercel env, Production): BUFFER_API_KEY, a personal key from publish.buffer.com/settings/api
// with posts, channels, account and assets permissions. Keys last at most a year.
// Free plan: 1 YouTube post a day (so YouTube gets one Reel a day, see platformsOf), 10 waiting posts per channel, 100 requests per 15 minutes.
//
// Redis keys: xp:<platform>:<id> {state: sending|scheduled|sent|error|missed|skipped, post?, due?, link?, error?, t},
// xp:err:<platform>:<id> {msg, t} for a refusal that will be retried, xp:asset:<id> Buffer's copy
// of the video (skipped = its window was over before cross-posting was switched on), xp:last {t, problems} from the latest run, xp:lock while a run is going.
"use strict";
const store = require("./stats");
const { QUEUE, SITE, parse, errText } = require("./instagram");

const API = "https://api.buffer.com";
const UPLOAD = "https://uploads.buffer.com/uploads/url";
const PLATFORMS = ["tiktok", "youtube"];
const NAMES = { tiktok: "TikTok", youtube: "YouTube" };
const HANDLE = "usedeepshelf"; // on both; Instagram is @playdeepshelf
const LINK = "deepshelf.io";
const HORIZON = 18 * 3600000;  // the longest gap between runs is 15 h, plus up to an hour of cron drift
const RUN_BUDGET = 200000;     // ms after which a run starts nothing new; the function may run for 300 s
const KEEP = String(60 * 86400);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => (process.env.BUFFER_API_KEY || "").trim() || null;
const untilOf = (p) => (p.until ? Date.parse(p.until) : Date.parse(p.at) + 86400000);

// Where each Reel goes: {id: [platforms]}. TikTok gets them all. YouTube gets one per New York day,
// all Buffer's free plan allows: a skit if there is one (they do best), else the day's first. Pure.
const dayOf = (p) => new Date(p.at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
function platformsOf(queue) {
  const best = new Map(), skit = (p) => /^skit/.test(p.format || "");
  const reels = queue.filter((p) => p.video).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const p of reels) {
    const b = best.get(dayOf(p));
    if (!b || (skit(p) && !skit(b))) best.set(dayOf(p), p);
  }
  return Object.fromEntries(reels.map((p) => [p.id, best.get(dayOf(p)) === p ? PLATFORMS : ["tiktok"]]));
}

// When a copy goes up. TikTok follows Instagram. YouTube always posts at 13:00 UTC, whichever of the
// day's Reels it gets: Buffer seems to count its 1-a-day limit over a rolling 24 hours (Dec 24, 2026: a
// morning Reel was refused hours after an evening one), so an evening skit then a morning one would
// lose the second. An evening Reel answers yesterday's prompt, so going up early gives nothing away.
const timeOf = (p, platform) => Date.parse(platform === "youtube" ? p.at.slice(0, 10) + "T13:00:00Z" : p.at);

// ---------- wording ----------

// "Link in bio" means nothing on the other platforms, so captions point at the site instead.
function caption(c) {
  let text = String(c || "").replace(/ #bookstagram\b/gi, "").replace(/#bookstagram\b ?/gi, "");
  text = text.includes(LINK)
    ? text.replace(/\s*\(link in bio\)/gi, "")
    : text.replace(/the game's in bio/gi, "the game's at " + LINK).replace(/\. link in bio/gi, ". Play at " + LINK)
      .replace(/\(link in bio\)/gi, "at " + LINK).replace(/link in bio/gi, "at " + LINK);
  return text.trim();
}

// YouTube wants a title (100 characters at most) as well as a description.
function youtube(c) {
  const text = caption(c);
  const flat = text.split("\n").filter((l) => l && !/^#/.test(l)).join(" ");
  const line = text.split("\n")[0] || "";
  // Most captions carry the prompt ("name a ...") in one sentence; that makes the best title.
  const ask = flat.match(/\bname (?:an?|the|one|any) [^.?!:👇\n]{6,}[.?!]?/iu);
  const first = line.match(/^.{20,}?[.?!](?=\s|$)/u);
  const pick = (ask && ask[0].length <= 90 && ask[0]) || (first && first[0].length <= 90 && first[0]) || line;
  const head = pick.replace(/#\S+/g, "").replace(/[<>]/g, "").replace(/[\p{Extended_Pictographic}\u200d\ufe0f\s]+$/u, "").trim();
  const chars = [...head];
  const title = chars.length > 90 ? chars.slice(0, 87).join("").trimEnd() + "..." : head;
  return { title: title.charAt(0).toUpperCase() + title.slice(1), description: text + " #shorts" };
}

// The createPost input for one Reel on one platform. Pure, for tests.
function postInput(p, platform, channelId, assetId, now) {
  const at = timeOf(p, platform), later = at > now.getTime() + 120000;
  const y = youtube(p.caption);
  return {
    channelId, schedulingType: "automatic",
    ...(later ? { mode: "customScheduled", dueAt: new Date(at).toISOString() } : { mode: "shareNow" }),
    text: platform === "youtube" ? y.description : caption(p.caption),
    assets: [{ video: { id: assetId } }],
    metadata: platform === "youtube"
      ? { youtube: { title: y.title, categoryId: "20", type: "short", privacy: "public", madeForKids: false } } // 20 = Gaming
      // TikTok asks accounts to say when a video promotes their own thing, and to label AI voices (p.mix)
      : { tiktok: { isBrandOrganic: true, ...(p.mix ? { isAiGenerated: true } : {}) } },
  };
}

// Which Reels go to which platform now, and which missed their window. `done` holds
// "<platform>:<id>" for everything already dealt with. Pure, for tests.
function plan(queue, now, done, horizon = HORIZON) {
  const t = now.getTime(), due = [], missed = [], to = platformsOf(queue);
  for (const p of queue.filter((x) => x.video).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const open = to[p.id].filter((f) => !done.has(f + ":" + p.id) && timeOf(p, f) <= t + horizon);
    if (!open.length) continue;
    (untilOf(p) <= t ? missed : due).push({ p, platforms: open });
  }
  return { due, missed };
}

// ---------- Buffer ----------

// `unsure` marks failures where Buffer may have acted on the request anyway (no answer, or a 5xx).
async function request(url, body, headers = {}, timeout = 20000) {
  let res, json;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + key(), "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
    });
    json = await res.json().catch(() => null);
  } catch (e) { throw Object.assign(new Error("buffer: " + errText(e)), { unsure: true }); }
  if (!res.ok || !json) {
    const why = json && (json.message || json.error || (json.errors && json.errors[0] && json.errors[0].message));
    const hint = res.status === 401 ? " (the Buffer key is wrong or has expired)" : "";
    throw Object.assign(new Error(`buffer ${res.status}: ${String(typeof why === "string" ? why : "request failed").slice(0, 200)}${hint}`), { unsure: res.ok || res.status >= 500 });
  }
  return json;
}

async function gql(query, variables) {
  const { data, errors } = await request(API, { query, variables });
  if (errors && errors.length) throw new Error("buffer: " + String(errors[0].message).slice(0, 250));
  return data;
}

// The TikTok and YouTube channels connected in Buffer: {organizationId, channels: {tiktok: {...}, youtube: {...}}}
async function connected() {
  const { account } = await gql("query { account { organizations { id } } }");
  const out = { channels: {} };
  for (const org of account.organizations) {
    const { channels } = await gql(`query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name displayName service isDisconnected isLocked isQueuePaused } }`, { o: org.id });
    for (const f of PLATFORMS) {
      const mine = channels.filter((c) => c.service === f);
      const c = mine.find((x) => String(x.name).toLowerCase() === HANDLE) || mine[0];
      if (c && !out.channels[f]) out.channels[f] = { ...c, organizationId: org.id };
    }
  }
  return out;
}

// Copies the Reel into Buffer (it fetches our public file) and waits until it is ready.
// Returns the asset id, or null if Buffer is still working on it; the next run picks it up.
async function asset(p, organizationId, pollMs) {
  const k = "xp:asset:" + p.id;
  let a = parse((await store.run([["GET", k]]))[0]);
  if (!a) {
    const r = await request(UPLOAD, { url: `${SITE}/${p.video}`, metadata: { filename: p.id + ".mp4", organizationId } }, { Prefer: "wait=45" }, 60000);
    a = { id: r.id, status: r.status || "ready" };
    // Buffer deletes unused uploads after 7 days
    await store.run([["SET", k, JSON.stringify(a), "EX", String(6 * 86400)]]);
  }
  for (let i = 0; a.status !== "ready"; i++) {
    if (i) await sleep(pollMs * 2 ** (i - 1));
    const { assets } = await gql(`query($i: AssetsInput!) { assets(input: $i) { edges { node { id status } } } }`, { i: { organizationId, ids: [a.id] } });
    const n = assets.edges.map((e) => e.node).find((x) => x.id === a.id);
    if (!n || n.status === "failed") {
      await store.run([["DEL", k]]); // start over next run
      throw new Error("buffer could not read the video");
    }
    a.status = n.status;
    if (a.status === "ready") await store.run([["SET", k, JSON.stringify(a), "EX", String(6 * 86400)]]);
    else if (i >= 2) return null;
  }
  return a.id;
}

async function create(input) {
  const { createPost: r } = await gql(`mutation($input: CreatePostInput!) { createPost(input: $input) {
    __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }`, { input });
  if (!r.post) throw new Error(`buffer refused the post: ${String(r.message || r.__typename).slice(0, 250)}`);
  return r.post.id;
}

// ---------- the run ----------

const stateKey = (f, p) => `xp:${f}:${p.id}`;
async function states(queue) {
  const to = platformsOf(queue);
  const keys = queue.filter((p) => p.video).flatMap((p) => to[p.id].map((f) => ({ f, p })));
  if (!keys.length) return [];
  const [vals, errs] = await store.run([["MGET", ...keys.map((x) => stateKey(x.f, x.p))], ["MGET", ...keys.map((x) => `xp:err:${x.f}:${x.p.id}`)]]);
  return keys.map((x, i) => ({ ...x, s: parse(vals[i]), err: parse(errs[i]) }));
}
const save = (f, p, s) => store.run([["SET", stateKey(f, p), JSON.stringify({ ...s, t: new Date().toISOString() }), "EX", KEEP], ["DEL", `xp:err:${f}:${p.id}`]]);

async function run(now = new Date(), queue = QUEUE, pollMs = 5000) {
  if (!store.enabled()) return { ok: false, why: "no store" };
  if (!key()) return { ok: false, why: "no BUFFER_API_KEY" };
  const [claimed] = await store.run([["SET", "xp:lock", "1", "NX", "EX", "290"]]);
  if (claimed !== "OK") return { ok: false, why: "another run is going" };
  const started = Date.now();
  const report = { scheduled: [], sent: [], missed: [], waiting: [], problems: [] };
  try {
    const known = await states(queue);
    const [ranBefore] = await store.run([["GET", "xp:last"]]);

    // did the ones handed over earlier go up?
    for (const { f, p, s } of known.filter((x) => x.s && x.s.state === "scheduled" && Date.parse(x.s.due) < now.getTime() - 300000)) {
      try {
        const { post } = await gql("query($i: PostInput!) { post(input: $i) { status externalLink error { message } } }", { i: { id: s.post } });
        if (post.status === "sent") { await save(f, p, { ...s, state: "sent", link: post.externalLink || null }); report.sent.push(f + ":" + p.id); }
        else if (post.status === "error") {
          const error = String((post.error && post.error.message) || "failed").slice(0, 250);
          await save(f, p, { ...s, state: "error", error });
          report.problems.push(`${NAMES[f]} ${p.id}: ${error}`);
        }
      } catch (e) { report.problems.push(`${NAMES[f]} ${p.id}: ${errText(e)}`); }
    }

    const { due, missed } = plan(queue, now, new Set(known.filter((x) => x.s).map((x) => x.f + ":" + x.p.id)));
    for (const { p, platforms } of missed) for (const f of platforms) {
      await save(f, p, { state: ranBefore ? "missed" : "skipped" });
      if (ranBefore) report.missed.push(f + ":" + p.id);
    }

    if (due.length) {
      const { channels } = await connected();
      const usable = {};
      for (const f of PLATFORMS) {
        const c = channels[f];
        if (!c) report.problems.push(`${NAMES[f]} is not connected in Buffer.`);
        else if (c.isDisconnected) report.problems.push(`${NAMES[f]} needs reconnecting in Buffer.`);
        else if (c.isLocked) report.problems.push(`${NAMES[f]} is locked in Buffer.`);
        else {
          usable[f] = c;
          if (c.isQueuePaused) report.problems.push(`${NAMES[f]}'s queue is paused in Buffer.`);
        }
      }
      for (const { p, platforms } of due) {
        const targets = platforms.filter((f) => usable[f]);
        if (!targets.length) continue;
        if (Date.now() - started > RUN_BUDGET) { report.waiting.push(p.id); continue; }
        const refused = async (f, e) => {
          report.problems.push(`${NAMES[f]} ${p.id}: ${errText(e)}`);
          await store.run([["SET", `xp:err:${f}:${p.id}`, JSON.stringify({ msg: errText(e), t: new Date().toISOString() }), "EX", KEEP]]);
        };
        const ids = {}; // one copy per Buffer organization, normally one in all
        for (const f of targets) {
          const org = usable[f].organizationId;
          try {
            if (!(org in ids)) ids[org] = await asset(p, org, pollMs);
          } catch (e) { await refused(f, e); continue; }
          if (!ids[org]) { report.waiting.push(f + ":" + p.id); continue; }
          const input = postInput(p, f, usable[f].id, ids[org], new Date(now.getTime() + Date.now() - started));
          await save(f, p, { state: "sending" });
          try {
            const post = await create(input);
            await save(f, p, { state: "scheduled", post, due: input.dueAt || now.toISOString() });
            report.scheduled.push(f + ":" + p.id);
          } catch (e) {
            if (e.unsure) report.problems.push(`${NAMES[f]} ${p.id}: no clear answer from Buffer, so it was not sent again (${errText(e)})`);
            else { await store.run([["DEL", stateKey(f, p)]]); await refused(f, e); }
          }
        }
      }
    }
  } catch (e) {
    report.problems.push(errText(e));
  } finally {
    await store.run([["SET", "xp:last", JSON.stringify({ t: now.toISOString(), problems: report.problems.slice(0, 10) }), "EX", KEEP], ["DEL", "xp:lock"]]);
  }
  return { ok: !report.problems.length, ...report };
}

// What went where, for /api/ig-status and the morning rundown. Never includes the key.
async function status(now = new Date(), queue = QUEUE) {
  const near = queue.filter((p) => Math.abs(Date.parse(p.at) - now.getTime()) < 8 * 86400000);
  if (!store.enabled()) return { configured: !!key(), posts: [] };
  const [last] = await store.run([["GET", "xp:last"]]);
  return {
    configured: !!key(), lastRun: parse(last),
    posts: (await states(queue)).filter((x) => near.includes(x.p)).map(({ f, p, s, err }) => ({
      platform: f, id: p.id, at: p.at, state: s ? s.state : "waiting",
      ...(s && s.link ? { link: s.link } : {}),
      ...(s && s.error ? { error: s.error } : err && !s ? { error: err.msg } : {}),
    })),
  };
}

module.exports = { platformsOf, caption, youtube, postInput, plan, run, status, PLATFORMS, NAMES };
