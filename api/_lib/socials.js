// Public follower and like counts for @playdeepshelf on TikTok and YouTube, read from their
// public profile pages (Pranav posts there by hand, so there is no API token). Best effort:
// these pages change and sometimes refuse servers, so a failure just comes back as {ok:false}
// and the rundown says the number wasn't available.
"use strict";
const HANDLE = "playdeepshelf";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// "1.2K" -> 1200, "3,456" -> 3456
function count(s) {
  if (s == null) return null;
  const m = String(s).replace(/,/g, "").match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

async function page(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  return { status: res.status, html: res.status === 200 ? (await res.text()).slice(0, 3_000_000) : "" };
}

function parseTikTok(html) {
  const num = (k) => { const m = html.match(new RegExp(`"${k}":(\\d+)`)); return m ? Number(m[1]) : null; };
  const followers = num("followerCount");
  if (followers === null) return { ok: false, why: /statusCode":10221|couldn.t find this account/i.test(html) ? "no account yet" : "counts not on page" };
  return { ok: true, followers, likes: num("heartCount"), videos: num("videoCount") };
}

function parseYouTube(html) {
  const subs = html.match(/"([\d.,]+[KMB]?) subscribers?"/i) || html.match(/([\d.,]+[KMB]?) subscribers?/i);
  if (!subs) return { ok: false, why: "counts not on page" };
  const vids = html.match(/"([\d.,]+[KMB]?) videos?"/i) || html.match(/([\d.,]+[KMB]?) videos?/i);
  const views = html.match(/([\d.,]+) views"/i);
  return { ok: true, subscribers: count(subs[1]), videos: vids ? count(vids[1]) : null, views: views ? count(views[1]) : null };
}

async function tiktok() {
  try {
    const { status, html } = await page(`https://www.tiktok.com/@${HANDLE}`);
    if (status === 404) return { ok: false, why: "no account yet" };
    if (status !== 200) return { ok: false, why: "tiktok " + status };
    return parseTikTok(html);
  } catch (e) { return { ok: false, why: String(e.message || e).slice(0, 100) }; }
}

async function youtube() {
  try {
    const { status, html } = await page(`https://www.youtube.com/@${HANDLE}/about`);
    if (status === 404) return { ok: false, why: "no channel yet" };
    if (status !== 200) return { ok: false, why: "youtube " + status };
    return parseYouTube(html);
  } catch (e) { return { ok: false, why: String(e.message || e).slice(0, 100) }; }
}

module.exports = { tiktok, youtube, parseTikTok, parseYouTube, count };
