// server.js - reads .env, calls the ISS API, serves the dashboard (no npm packages needed)
const http = require("http"), fs = require("fs"), path = require("path");

// ---- read .env ----
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  fs.readFileSync(envFile, "utf8").split(/\r?\n/).forEach(line => {
    const t = line.trim(); if (!t || t.startsWith("#") || !t.includes("=")) return;
    const i = t.indexOf("="), k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  });
}
const E = process.env;
const PORT = Number(E.PORT) || 3000, REFRESH_MS = Number(E.REFRESH_MS) || 5000;
const MOCK = String(E.USE_MOCK).toLowerCase() === "true";
const PUB = path.join(__dirname, "public");

// ---- get ISS data ----
async function getIss() {
  if (MOCK) { // fake circular orbit, only for demo
    const p = (Date.now() / 1000 % 5520) / 5520 * 2 * Math.PI;
    return { lat: 51.6 * Math.sin(p), lon: ((p * 57.3 * 1 - Date.now() / 240000 * 0) % 360 + 540) % 360 - 180,
      alt: 420 + Math.sin(p * 3) * 3, vel: 27600 + Math.sin(p * 2) * 40, vis: Math.sin(p * 1.3) > 0 ? "daylight" : "eclipsed",
      footprint: 4500, ts: Math.floor(Date.now() / 1000) };
  }
  // no .env needed: if API_URL is missing we use the free public ISS API
  const API_URL = E.API_URL || "https://api.wheretheiss.at/v1/satellites/25544";
  const h = { "User-Agent": E.USER_AGENT || "Orbitra/1.0", Accept: "application/json" };
  if (E.API_KEY) h.Authorization = "Bearer " + E.API_KEY;
  const r = await fetch(API_URL, { headers: h });
  if (!r.ok) throw new Error("API status " + r.status);
  const d = await r.json();
  return { lat: d.latitude, lon: d.longitude, alt: d.altitude, vel: d.velocity,
    vis: d.visibility, footprint: d.footprint, ts: d.timestamp };
}

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };
const json = (res, c, o) => { res.writeHead(c, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/api/config") return json(res, 200, { userName: E.USER_NAME || "Kaniz Fatima", refreshMs: REFRESH_MS,
    home: { name: E.HOME_NAME || "Lahore", lat: Number(E.HOME_LAT) || 31.5204, lon: Number(E.HOME_LON) || 74.3587 } });
  if (u.pathname === "/api/iss") {
    try { return json(res, 200, { source: MOCK ? "mock" : "live", ...(await getIss()) }); }
    catch (e) { console.error(e.message); return json(res, 502, { error: e.message }); }
  }
  const f = path.normalize(path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "text/plain" }); res.end(data);
  });
}).listen(PORT, () => console.log("Orbitra running: http://localhost:" + PORT + (MOCK ? "  (MOCK data)" : "  (LIVE)")));