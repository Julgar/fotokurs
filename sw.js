// Service Worker: legt die App-Dateien auf dem Geraet ab, damit sie ohne Netz laeuft.
// WICHTIG bei jeder Aenderung an der App: VERSION erhoehen. Nur dann bemerken die Handys das Update.
// Diese Datei muss immer sw.js heissen und im selben Ordner wie index.html liegen.
const VERSION = "1.0.0";
const CACHE = `fotokurs-${VERSION}`;
const DATEIEN = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/db.js",
  "js/bilder.js",
  "js/sicherung.js",
  "fonts/barlow-400.woff2",
  "fonts/barlow-500.woff2",
  "fonts/barlow-600.woff2",
  "fonts/kontaktbogen-gravur.ttf",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/icon.svg",
];

self.addEventListener("install", (e) => {
  // cache: "reload" umgeht den Zwischenspeicher des Browsers, damit wirklich die neuen Dateien geholt werden.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })))));
  // Kein skipWaiting hier: Die neue Version wartet, bis die Person "Neu starten" antippt.
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith("fotokurs-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "neu-starten") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const anfrage = e.request;
  if (anfrage.method !== "GET" || new URL(anfrage.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const treffer = await c.match(anfrage, { ignoreSearch: true });
      if (treffer) return treffer;
      if (anfrage.mode === "navigate") return (await c.match("index.html")) || fetch(anfrage);
      return fetch(anfrage);
    })
  );
});
