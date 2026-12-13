// app.js - Orbitra dashboard logic (runs in the browser)
const $ = id => document.getElementById(id);
// Node server serves the page at "/", XAMPP (Apache + PHP) serves it from a folder, so pick the right API address
const api = name => location.pathname === "/" ? "/api/" + name : "api.php?r=" + name;
const KM_TO_MI = 0.621371;
let unit = "km", paused = false, last = null, lastAt = 0, nextAt = 0, refreshMs = 5000;
let home = { name: "Home", lat: 0, lon: 0 };
const trail = [], history = [], t0 = Date.now();

// ---------- helpers ----------
function haversine(a, b, c, d) {                       // distance between two points on earth (km)
  const r = x => x * Math.PI / 180, dLat = r(c - a), dLon = r(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
function tween(el, to, dec = 0) {                      // numbers glide to the new value
  const from = el._v ?? to; el._v = to; const s = performance.now();
  (function step(now) {
    const k = Math.min((now - s) / 700, 1), e = 1 - Math.pow(1 - k, 3);
    el.textContent = (from + (to - from) * e).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (k < 1) requestAnimationFrame(step);
  })(s);
}
const f = n => n * (unit === "km" ? 1 : KM_TO_MI);

// ---------- show one reading on the whole dashboard ----------
function render() {
  if (!last) return;
  const d = last, dist = haversine(home.lat, home.lon, d.lat, d.lon);
  tween($("vLat"), d.lat, 3); tween($("vLon"), d.lon, 3);
  tween($("vAlt"), f(d.alt), 1); tween($("vVel"), f(d.vel), 0);
  tween($("vDist"), f(dist), 0); tween($("vFoot"), f(d.footprint), 0);
  document.querySelectorAll(".u1").forEach(e => e.textContent = unit);
  document.querySelectorAll(".u2").forEach(e => e.textContent = unit === "km" ? "km/h" : "mph");
  const day = d.vis === "daylight", ecl = d.vis === "eclipsed";
  $("vVis").textContent = d.vis.charAt(0).toUpperCase() + d.vis.slice(1);
  $("f1").textContent = d.lat.toFixed(2) + ", " + d.lon.toFixed(2);
  $("f2").textContent = Math.round(f(d.vel)).toLocaleString() + (unit === "km" ? " km/h" : " mph");
  $("f3").textContent = f(d.alt).toFixed(1) + " " + unit;
  $("c1").textContent = day ? "ISS is in sunlight" : ecl ? "ISS is in Earth's shadow" : "Twilight (visible)";
  $("k1").textContent = day ? "Daylight" : ecl ? "Eclipsed" : "Visible"; $("k1").className = "chip " + (ecl ? "p" : day ? "y" : "g");
  $("c2").textContent = Math.round(f(dist)).toLocaleString() + " " + unit + " away";
  $("c2t").textContent = "Distance to " + home.name; $("dl").textContent = "From " + home.name;
  const ns = d.lat >= 0 ? "N" : "S", ew = d.lon >= 0 ? "E" : "W";
  $("pv").textContent = "The ISS is above " + Math.abs(d.lat).toFixed(2) + "\u00B0" + ns + ", " + Math.abs(d.lon).toFixed(2) +
    "\u00B0" + ew + ", flying at " + Math.round(f(d.alt)) + " " + unit + " height.";
  $("pv2").textContent = "You are " + Math.round(f(dist)).toLocaleString() + " " + unit + " from the ISS (" + home.name + ").";
}

// ---------- get data from our server ----------
async function poll() {
  if (!paused) {
    try {
      const r = await fetch(api("iss"), { cache: "no-store" }), d = await r.json();
      if (!r.ok) throw new Error(d.error || "Server error");
      last = d; lastAt = Date.now();
      trail.push([d.lat, d.lon]); if (trail.length > 90) trail.shift();
      const when = d.ts ? d.ts * 1000 : Date.now();
      if (!history.length || history[history.length - 1].t !== when) {          // keep every new reading
        history.push({ t: when, lat: d.lat, lon: d.lon, alt: d.alt, vel: d.vel, vis: d.vis });
        if (history.length > 500) history.shift();
      }
      $("dot").className = d.source === "mock" ? "mock" : "";
      $("status").textContent = d.source === "mock" ? "Mock data" : "Live";
      render(); renderHistory(true);
    } catch (e) { $("dot").className = "off"; $("status").textContent = "Problem: " + e.message; }
  }
  nextAt = Date.now() + refreshMs; setTimeout(poll, refreshMs);
}

// ---------- animated map (canvas) ----------
const cv = $("map"), cx = cv.getContext("2d");
function fit() { const r = devicePixelRatio || 1; cv.width = cv.clientWidth * r; cv.height = cv.clientHeight * r; cx.setTransform(r, 0, 0, r, 0, 0); }
addEventListener("resize", () => { fit(); links(); }); fit();

function draw(now) {
  const w = cv.clientWidth, h = cv.clientHeight;
  const X = lon => (lon + 180) / 360 * w, Y = lat => (90 - lat) / 180 * h;
  cx.clearRect(0, 0, w, h);
  cx.lineWidth = 1;
  for (let lo = -180; lo <= 180; lo += 30) { cx.strokeStyle = "rgba(190,170,255,.13)"; cx.beginPath(); cx.moveTo(X(lo), 0); cx.lineTo(X(lo), h); cx.stroke(); }
  for (let la = -90; la <= 90; la += 30) { cx.strokeStyle = la === 0 ? "rgba(190,170,255,.35)" : "rgba(190,170,255,.13)"; cx.beginPath(); cx.moveTo(0, Y(la)); cx.lineTo(w, Y(la)); cx.stroke(); }
  // home marker
  cx.fillStyle = "#4ade80"; cx.beginPath(); cx.arc(X(home.lon), Y(home.lat), 3.5, 0, 7); cx.fill();
  cx.fillStyle = "rgba(255,255,255,.75)"; cx.font = "10px Segoe UI,sans-serif"; cx.fillText(home.name, X(home.lon) + 7, Y(home.lat) + 3);
  if (trail.length) {
    cx.strokeStyle = "rgba(200,185,255,.85)"; cx.lineWidth = 2; cx.beginPath();
    trail.forEach((p, i) => { const jump = i && Math.abs(p[1] - trail[i - 1][1]) > 180;
      (i === 0 || jump) ? cx.moveTo(X(p[1]), Y(p[0])) : cx.lineTo(X(p[1]), Y(p[0])); });
    cx.stroke();
    const p = trail[trail.length - 1], px = X(p[1]), py = Y(p[0]), pulse = (Math.sin(now / 350) + 1) / 2;
    if (last) { const r = last.footprint / 2 / 111; cx.strokeStyle = "rgba(139,107,255,.5)"; cx.lineWidth = 1.2;
      cx.beginPath(); cx.ellipse(px, py, r / 360 * w, r / 180 * h, 0, 0, 7); cx.stroke(); }
    cx.fillStyle = "rgba(255,255,255," + (0.3 - pulse * 0.22) + ")"; cx.beginPath(); cx.arc(px, py, 6 + pulse * 10, 0, 7); cx.fill();
    cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(px, py, 4.5, 0, 7); cx.fill();
  } else { cx.fillStyle = "rgba(255,255,255,.6)"; cx.textAlign = "center"; cx.fillText("Waiting for ISS signal...", w / 2, h / 2); cx.textAlign = "left"; }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

// ---------- connector lines between the node cards ----------
function links() {
  const svg = $("links"), box = $("canvas").getBoundingClientRect();
  svg.setAttribute("viewBox", "0 0 " + box.width + " " + box.height);
  const pair = [["nSrc", "nFeed"], ["nFeed", "nTel"], ["nDist", "nTel"], ["nTel", "nMap"]];
  let out = "";
  pair.forEach(([a, b]) => {
    const A = $(a).querySelector(".card").getBoundingClientRect(), B = $(b).querySelector(".card").getBoundingClientRect();
    let x1, y1, x2, y2, d;
    if (B.left > A.right - 10) { x1 = A.right - box.left; y1 = A.top + 40 - box.top; x2 = B.left - box.left; y2 = B.top + 40 - box.top;
      const m = (x2 - x1) / 2; d = "M" + x1 + " " + y1 + " C" + (x1 + m) + " " + y1 + " " + (x2 - m) + " " + y2 + " " + x2 + " " + y2; }
    else { x1 = A.left + A.width / 2 - box.left; y1 = A.bottom - box.top; x2 = B.left + B.width / 2 - box.left; y2 = B.top - box.top;
      const m = (y2 - y1) / 2; d = "M" + x1 + " " + y1 + " C" + x1 + " " + (y1 + m) + " " + x2 + " " + (y2 - m) + " " + x2 + " " + y2; }
    out += '<path d="' + d + '" fill="none" stroke="#34344a" stroke-width="1.5"/>' +
           '<path class="flow" d="' + d + '" fill="none" stroke="#8b6bff" stroke-width="1.6" opacity=".85"/>' +
           '<circle cx="' + x1 + '" cy="' + y1 + '" r="3.5" fill="#8b6bff"/><circle cx="' + x2 + '" cy="' + y2 + '" r="3.5" fill="#8b6bff"/>';
  });
  svg.innerHTML = out;
}

// ---------- once per second ----------
setInterval(() => {
  const now = Date.now(), left = Math.max(0, nextAt - now);
  $("pb").style.width = (left / refreshMs * 100) + "%";
  const sec = Math.ceil(left / 1000), ago = Math.floor((now - lastAt) / 1000);
  $("corner").innerHTML = "Lat " + (last ? last.lat.toFixed(2) : "-") + "<br>Lon " + (last ? last.lon.toFixed(2) : "-") + "<br>Next " + (paused ? "paused" : sec + "s");
  ["a1", "a2", "a3"].forEach(id => $(id).textContent = last ? ago + "s ago" : "-");
  if ($("fTime").value !== "0") renderHistory(false);                               // old rows drop out of "last N minutes"
  $("c3").textContent = ((now - t0) / 1000 / 5520).toFixed(3) + " orbits";
}, 1000);

// ---------- history table + filters ----------
function filtered() {                                  // apply all 4 filters, newest reading first
  const vis = $("fVis").value, mins = Number($("fTime").value), minAlt = Number($("fAlt").value);
  const q = $("fQ").value.trim().toLowerCase(), now = Date.now();
  return history.filter(r => {
    if (vis !== "all" && r.vis !== vis) return false;
    if (mins && now - r.t > mins * 60000) return false;
    if (r.alt < minAlt) return false;
    if (q && !(new Date(r.t).toLocaleTimeString() + " " + r.lat.toFixed(2) + " " + r.lon.toFixed(2)).toLowerCase().includes(q)) return false;
    return true;
  }).reverse();
}
function renderHistory(isNew) {
  const rows = filtered(), tb = $("hBody");
  $("fAltV").textContent = $("fAlt").value;
  $("fCount").textContent = rows.length; $("fTotal").textContent = history.length;
  tb.innerHTML = "";
  rows.slice(0, 50).forEach((r, i) => {
    const tr = document.createElement("tr"); if (isNew && i === 0) tr.className = "enter";
    const chip = r.vis === "daylight" ? "y" : r.vis === "eclipsed" ? "p" : "g";
    tr.innerHTML = "<td>" + new Date(r.t).toLocaleTimeString() + "</td><td>" + r.lat.toFixed(3) + "</td><td>" + r.lon.toFixed(3) +
      "</td><td>" + f(r.alt).toFixed(1) + " " + unit + "</td><td>" + Math.round(f(r.vel)).toLocaleString() + (unit === "km" ? " km/h" : " mph") +
      '</td><td><span class="chip ' + chip + '">' + r.vis + "</span></td>";
    tb.appendChild(tr);
  });
  if (!rows.length) tb.innerHTML = '<tr><td colspan="6" style="color:var(--mu)">No readings match these filters yet.</td></tr>';
}
["fVis", "fTime", "fAlt", "fQ"].forEach(id => $(id).addEventListener("input", () => renderHistory(false)));
$("fDl").onclick = () => {                             // download the filtered rows as a CSV file
  const csv = "time,latitude,longitude,altitude_km,velocity_kmh,visibility\n" +
    filtered().reverse().map(r => [new Date(r.t).toISOString(), r.lat, r.lon, r.alt, r.vel, r.vis].join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "iss-readings.csv"; a.click();
};

// ---------- controls ----------
$("unit").onchange = e => { unit = e.target.value; render(); renderHistory(false); };
$("pause").onclick = () => { paused = !paused; $("pause").innerHTML = paused ? "&#9654;" : "&#10073;&#10073;"; $("status").textContent = paused ? "Paused" : "Live"; };
$("clear").onclick = () => { trail.length = 0; if (last) trail.push([last.lat, last.lon]); };
$("center").onclick = links;
function setPoint() {
  const m = $("pin").value.match(/(-?\d+(\.\d+)?)\s*[, ]\s*(-?\d+(\.\d+)?)/);
  if (!m) { $("pin").value = ""; $("pin").placeholder = "Format: 31.52, 74.35"; return; }
  home = { name: "Your point", lat: +m[1], lon: +m[3] }; $("pin").value = ""; render();
}
$("send").onclick = setPoint; $("pin").onkeydown = e => { if (e.key === "Enter") setPoint(); };

// ---------- start ----------
fetch(api("config")).then(r => r.json()).then(c => {
  refreshMs = c.refreshMs; home = c.home; $("rf").textContent = refreshMs / 1000;
  $("me").textContent = c.userName;
}).catch(() => {}).finally(() => { poll(); setTimeout(links, 100); });
addEventListener("load", links);