const CACHE_PREFIX = "pipeline-shell-";
const CACHE_NAME = "pipeline-shell-v6";
const SHELL_FILES = ["./", "./index.html", "./styles.css", "./app.js", "./resume-builder.js", "./resume-export.js", "./jobs-feed.js", "./regional-jobs.js", "./cloud-sync.js", "./vendor/supabase-2.120.1.js", "./manifest.webmanifest", "./icon.svg"];
const STATIC_ASSET = /\.(?:html|js|css|svg|webmanifest)$/i;

function absoluteUrl(path) {
  return new URL(path, self.registration.scope).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const requests = SHELL_FILES.map((path) => new Request(absoluteUrl(path), { cache: "reload" }));
    await cache.addAll(requests);
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === "navigate";
  const inScope = url.href.startsWith(self.registration.scope);
  if (!isNavigation && (!inScope || !STATIC_ASSET.test(url.pathname))) return;

  event.respondWith((async () => {
    const cacheKey = isNavigation ? absoluteUrl("./index.html") : request;
    let response;
    try {
      // Revalidate on every online visit so a cached old JS/CSS file cannot win
      // solely because the service-worker cache name was not changed.
      response = await fetch(request, { cache: "no-cache" });
      if (response && response.ok && response.type !== "opaque") {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(cacheKey, response.clone());
        } catch (_) { /* Serve the fresh network response even if storage is full. */ }
      }
      return response;
    } catch (_) {
      const cached = await caches.match(cacheKey, { ignoreSearch: true });
      if (cached) return cached;
      if (isNavigation) {
        return new Response("You are offline and this app has not been cached on this device yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
      return new Response("This app file is not available offline.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
  })());
});
