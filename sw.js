// Service worker: caches the app's own files so it installs and runs offline.
// It only ever caches files from this site. The uploaded workbook is read in
// the page with FileReader and never passes through here.
const CACHE = "cleancar-v8";
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/format.js",
  "js/parser.js",
  "js/wacc.js",
  "js/workingCapital.js",
  "js/forecast.js",
  "js/forecastView.js",
  "js/benchmark.js",
  "js/recommendations.js",
  "js/app.js",
  "data/market-inputs.json",
  "data/mcw-benchmark.json",
  "data/industry-benchmarks.json",
  "vendor/xlsx.full.min.js",
  "vendor/chart.umd.min.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, so a new deploy shows up right away; fall back to the cache offline.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
