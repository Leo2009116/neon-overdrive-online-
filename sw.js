const VERSION = "20261213-servermsg1"; // keep in sync with index.html VERSION
const CACHE = "neon-ovd-online-v6-" + VERSION;
const FILES = [
  "data.js", "constellation.js", "save.js", "gacha.js", "decor.js", "parry.js", "audio.js", "god.js", "afk.js", "diy.js", "layout-editor.js", "systems.js", "engine-core.js", "engine.js", "engine-render.js", "net.js", "multiplayer.js", "ui-core.js", "ui-shop.js", "ui-build.js", "ui.js", "main.js"
].map(f => "./" + f + "?v=" + VERSION).concat(["./manifest.json"]);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;

  // HTML 同 JS 用 network-first：以前 cache-first 會令聯機修復
  // 推送咗都攞唔到新版，要手動 bump cache 名先得。離線先用 cache。
  const url = new URL(e.request.url);
  const isCode = e.request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".json");

  if (isCode) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" })
        .then(r => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return r;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request).catch(() => r))
  );
});
