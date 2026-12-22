import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";

const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon"
};

// Playwright routing disables HTTP caching. Use an isolated server with immediately
// stale responses so repeat visits exercise the real worker without calling analytics.
export async function checkCache(browser, files) {
  const requests = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = path.slice(1) + (path.endsWith("/") ? "index.html" : "");
    const type = types[extname(file)];
    if (!type || !files.has(file)) return res.writeHead(404).end();
    requests.push(path);
    res.writeHead(200, {
      "Content-Type": type, "Cache-Control": "max-age=0",
      "Content-Security-Policy": "default-src 'self' 'unsafe-inline' data:"
    });
    res.end(readFileSync("public/" + file));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.setDefaultTimeout(8000);
  try {
    await page.goto(origin + "/?visit=check#content");
    assert.equal(page.url(), origin + "/?visit=check#content");
    assert.deepEqual(requests.filter(p => p.endsWith("/")), ["/"]);
    await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
    await page.goto(origin + "/en/");
    assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
    await page.waitForFunction(async () => {
      const cache = await caches.open("ura-archive-assets-v1");
      const urls = (await cache.keys()).map(r => r.url);
      return [".css", ".js", ".woff2", ".svg"].every(s => urls.some(url => url.endsWith(s)));
    });
    requests.length = 0;
    await page.goto(origin + "/de/");
    assert.equal(await page.locator("html").getAttribute("lang"), "de");
    assert(requests.includes("/de/"), "HTML must come from the network");
    assert.deepEqual(requests.filter(p => p !== "/sw.js" && /\.(css|js|woff2)$/.test(p)), []);
    const cached = await page.evaluate(async () =>
      (await (await caches.open("ura-archive-assets-v1")).keys()).map(r => new URL(r.url).pathname));
    assert(cached.length <= 48);
    assert(cached.every(p => /\.[a-f0-9]{64}\.(js|css|woff2|svg)$|^\/variants\//.test(p)));
  } finally {
    await page.context().close();
    server.close();
  }
}
