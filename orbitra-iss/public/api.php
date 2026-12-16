<?php
// api.php - XAMPP version of server.js: reads ../.env and returns JSON to the dashboard
header("Content-Type: application/json");
header("Cache-Control: no-store");

// ---- read the .env file (one folder above "public") ----
$env = [];
$file = __DIR__ . "/../.env";
if (file_exists($file)) {
  foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    $line = trim($line);
    if ($line === "" || $line[0] === "#" || strpos($line, "=") === false) continue;
    [$k, $v] = explode("=", $line, 2);
    $env[trim($k)] = trim($v, " \t\"'");
  }
}

$route = $_GET["r"] ?? "";

// ---- /api.php?r=config ----
if ($route === "config") {
  echo json_encode([
    "userName" => $env["USER_NAME"] ?? "Kaniz Fatima",
    "refreshMs" => ((int)($env["REFRESH_MS"] ?? 5000)) ?: 5000,
    "home" => [
      "name" => $env["HOME_NAME"] ?? "Lahore",
      "lat" => (float)($env["HOME_LAT"] ?? 31.5204),
      "lon" => (float)($env["HOME_LON"] ?? 74.3587)
    ]
  ]);
  exit;
}

// ---- /api.php?r=iss ----
if ($route === "iss") {
  if (strtolower($env["USE_MOCK"] ?? "false") === "true") {      // fake orbit for demo
    $p = fmod(time(), 5520) / 5520 * 2 * M_PI;
    echo json_encode(["source" => "mock", "lat" => 51.6 * sin($p), "lon" => fmod($p * 57.3 + 540, 360) - 180,
      "alt" => 420 + sin($p * 3) * 3, "vel" => 27600 + sin($p * 2) * 40,
      "vis" => sin($p * 1.3) > 0 ? "daylight" : "eclipsed", "footprint" => 4500, "ts" => time()]);
    exit;
  }
  $url = $env["API_URL"] ?? "https://api.wheretheiss.at/v1/satellites/25544";
  $raw = false; $why = "";

  // try 1: cURL (works on most XAMPP setups)
  // SSL check is switched off because XAMPP on older Macs often has no certificate bundle (fine for a local project)
  if (function_exists("curl_init")) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_FOLLOWLOCATION => true,
      CURLOPT_USERAGENT => "Orbitra/1.0", CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0]);
    $raw = curl_exec($ch);
    if ($raw === false) $why = "curl: " . curl_error($ch);
    curl_close($ch);
  } else {
    $why = "curl is not enabled in PHP";
  }

  // try 2: file_get_contents
  if (!$raw) {
    $ctx = stream_context_create([
      "http" => ["header" => "User-Agent: Orbitra/1.0\r\n", "timeout" => 10],
      "ssl" => ["verify_peer" => false, "verify_peer_name" => false]
    ]);
    $raw = @file_get_contents($url, false, $ctx);
    if ($raw === false) { $e = error_get_last(); $why .= " | file_get_contents: " . ($e["message"] ?? "failed"); }
  }

  $d = $raw ? json_decode($raw, true) : null;
  if (!$d || !isset($d["latitude"])) {
    http_response_code(502);
    echo json_encode(["error" => "Could not get data from the ISS API (check internet and API_URL in .env)",
      "detail" => $why !== "" ? $why : substr((string)$raw, 0, 150)]);
    exit;
  }
  echo json_encode(["source" => "live", "lat" => $d["latitude"], "lon" => $d["longitude"], "alt" => $d["altitude"],
    "vel" => $d["velocity"], "vis" => $d["visibility"], "footprint" => $d["footprint"], "ts" => $d["timestamp"]]);
  exit;
}

http_response_code(404);
echo json_encode(["error" => "Unknown route"]);