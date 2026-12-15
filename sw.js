const VERSION = "20261215-uifix24"; // keep in sync with index.html VERSION
const CACHE = "neon-ovd-online-v6-" + VERSION;
const FILES = [
  "icons.js", "data.js", "constellation.js", "save.js", "gacha.js", "decor.js", "parry.js", "audio.js", "god.js", "afk.js", "diy.js", "layout-editor.js", "systems.js", "engine-core.js", "engine.js", "chaos.js", "engine-render.js", "net.js", "multiplayer.js", "quality.js", "ui-core.js", "ui-shop.js", "ui-teleport.js", "ui.js", "lobby.js", "main.js"
].map(f => "./" + f + "?v=" + VERSION).concat(["./manifest.json", "./", "./index.html"]);

self.addEventListener("install", e => {
  // Cache files individually: one missing file must not nuke the
  // whole precache, and only skipWaiting once core files are in.
  e.waitUntil(caches.open(CACHE).then(async c => {
    const results = await Promise.allSettled(FILES.map(f => c.add(f)));
    const okCount = results.filter(r => r.status === "fulfilled").length;
    if (okCount >= FILES.length - 2) await self.skipWaiting();
  }));
});

self.addEventListener("activate", e => {
  // Cache Storage is origin-scoped: only delete OUR old caches,
  // never other projects' caches on the same github.io origin.
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith("neon-ovd-online-") && k !== CACHE)
      .map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;

  // HTML 同 JS 用 network-first：以前 cache-first 會令聯機修復
  // 推送咗都攞唔到新版，要手動 bump cache 名先得。離線先用 cache。
  const url = new URL(e.request.url);
  // uifix21: version.txt is network-only, never cached, so the
  // boot update check always sees the deployed stamp.
  if (url.pathname.endsWith("/version.txt")) {
    e.respondWith(fetch(e.request, { cache: "no-store" }));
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
