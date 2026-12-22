// Only public, content-addressed resources. No document or data requests.
const cacheName = "ura-archive-assets-v1";
const maxEntries = 48;
const immutable = {
  style: /^\/main\.[a-f0-9]{64}\.css$/,
  script: /^\/js\/[\w.-]+\.[a-f0-9]{64}\.js$/,
  font: /^\/fonts\/subsets\/inter-[\w-]+\.[a-f0-9]{64}\.woff2$/,
  image: /^\/(?:variants\/[a-f0-9]{16}-\d+\.(?:avif|webp)|img\/.+\.[a-f0-9]{64}\.svg)$/,
};

self.addEventListener("fetch", event => {
  const { request } = event;
  const pattern = immutable[request.destination];
  if (!pattern || request.method !== "GET" || request.cache !== "default" || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search || !pattern.test(url.pathname)) return;

  event.respondWith(loadAsset(event));
});

async function loadAsset(event) {
  const { request } = event;
  // Private browsing or a full disk must not prevent an asset from loading.
  let cache;
  try {
    cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
  } catch {
    return fetch(request);
  }

  const response = await fetch(request, { cache: "force-cache" });
  if (response.status === 404) return fetch(request, { cache: "reload" });
  if (response.status === 200 && !response.redirected &&
      !/no-store|private/i.test(response.headers.get("Cache-Control")) &&
      !response.headers.get("Content-Type")?.includes("text/html")) {
    event.waitUntil(remember(cache, request, response.clone()).catch(() => {}));
  }
  return response;
}

async function remember(cache, request, response) {
  await cache.put(request, response);
  const entries = await cache.keys();
  const expired = entries.slice(0, Math.max(0, entries.length - maxEntries));
  await Promise.all(expired.map(entry => cache.delete(entry)));
}
