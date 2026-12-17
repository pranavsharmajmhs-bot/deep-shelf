const { createHmac, randomInt } = require("node:crypto");
const { DAYS, dayIndex, utcDay } = require("./game");

function sign(data) {
  return createHmac("sha256", process.env.ROUND_SECRET).update(data).digest("base64url");
}

function draw() {
  // Exclude today even for players west of UTC.
  const pool = DAYS.filter(d => dayIndex(d.date) !== null && dayIndex(d.date) < utcDay() - 1)
    .flatMap(d => d.prompts.map((p, i) => ({ date: d.date, i, q: p.q })));
  const picks = [];
  while (picks.length < 5 && pool.length) {
    const [pick] = pool.splice(randomInt(pool.length), 1);
    if (!picks.some(p => p.q === pick.q)) picks.push(pick);
  }
  if (picks.length < 5) throw Error("Insufficient prompts");
  const data = Buffer.from(JSON.stringify({
    expires: Date.now() + 86400000,
    picks: picks.map(p => [p.date, p.i])
  })).toString("base64url");
  return data + "." + sign(data);
}

function unpack(token) {
  if (!process.env.ROUND_SECRET || typeof token !== "string" || token.length > 600) return null;
  const [data, signature] = token.split(".");
  if (sign(data) !== signature) return null;
  const { expires, picks } = JSON.parse(Buffer.from(data, "base64url"));
  if (expires <= Date.now()) return null;
  const prompts = picks.map(([date, i]) => DAYS.find(d => d.date === date)?.prompts[i]);
  return prompts.every(Boolean) ? prompts : null;
}
module.exports = { draw, unpack };
