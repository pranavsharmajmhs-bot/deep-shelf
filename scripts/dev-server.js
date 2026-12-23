// Local stand-in for Vercel: serves public/ and runs the api/ handlers.
// Usage: node scripts/dev-server.js [port]
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const port = Number(process.argv[2] || 3000);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ics": "text/calendar; charset=utf-8", ".webmanifest": "application/manifest+json" };
const csp = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")).headers[0].headers;

http.createServer((req, res) => {
  csp.forEach((h) => { if (h.key !== "Strict-Transport-Security") res.setHeader(h.key, h.value.replace(" upgrade-insecure-requests", "")); });
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const name = url.pathname.slice(5).replace(/[^a-z]/g, "");
    const file = path.join(root, "api", name + ".js");
    if (!name || !fs.existsSync(file)) { res.statusCode = 404; return res.end("not found"); }
    return Promise.resolve(require(file)(req, res)).catch((e) => { console.error(e); res.statusCode = 500; res.end(); });
  }
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[\/\\])+/, "");
  if (p === "/") p = "/index.html";
  const file = path.join(root, "public", p);
  if (!file.startsWith(path.join(root, "public"))) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end("not found"); }
    res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
    res.end(data);
  });
}).listen(port, () => console.log("Deep Shelf on http://localhost:" + port));
