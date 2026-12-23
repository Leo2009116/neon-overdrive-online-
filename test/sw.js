const VERSION = "20261223-uifix53-test"; // keep in sync with index.html VERSION
const CACHE = "neon-ovd-online-v7-" + VERSION;
// uifix30 anti-mix: precache ONLY version-pinned assets. The old
// unversioned "./" + "./index.html" entries let a stale index run
// with fresh JS (mixed build: old stamp/CSS, new UI strings).
const FILES = [
  "icons.js", "data.js", "constellation.js", "save.js", "gacha.js", "decor.js", "parry.js", "audio.js", "god.js", "afk.js", "diy.js", "layout-editor.js", "systems.js", "engine-core.js", "engine.js", "chaos.js", "engine-render.js", "net.js", "multiplayer.js", "quality.js", "ui-core.js", "ui-shop.js", "ui-teleport.js", "ui.js", "lobby.js", "main.js"
].map(f => "./" + f + "?v=" + VERSION).concat(["./manifest.json"]);

self.addEventListener("install", e => {
  // All-or-nothing: a partial precache must never activate,
  // or the page would run a mixed old/new asset set.
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(FILES.map(f => c.add(f))))
    .then(() => self.skipWaiting())
    .catch(err => caches.delete(CACHE).then(() => { throw err; }))); // uifix41: failed precache must not activate
});

self.addEventListener("activate", e => {
  // Cache Storage is origin-scoped: only delete OUR old caches,
  // never other projects' caches on the same github.io origin.
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith("neon-ovd-online-") && k !== CACHE)
      .map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  // version.txt is network-only, never cached, so the boot
  // update check always sees the deployed stamp.
  if (url.pathname.endsWith("/version.txt")) {
    e.respondWith(fetch(e.request, { cache: "no-store" }));
    return;
  }
  // Version-pinned JS (?v=<build>) is immutable per build:
  // cache-first EXACT match only. The old ignoreSearch fallback
  // served any build's JS to any index — the mixed-version bug.
  if (url.pathname.endsWith(".js") && url.searchParams.has("v")) {
    e.respondWith(
      caches.match(e.request).then(hit => hit ||
        fetch(e.request, { cache: "no-store" }).then(r => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return r;
        }))
    );
    return;
  }
  const isCode = e.request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".json");
  if (isCode) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" })
        .then(r => {
          if (r.ok && e.request.mode !== "navigate") {
            const copy = r.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return r;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request).catch(() => r))
  );
});
