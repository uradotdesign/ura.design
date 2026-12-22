import { readFileSync, readdirSync } from "node:fs";
import { parse } from "parse5";

const origin = "https://old.ura.design";
const files = new Set(readdirSync("public", { recursive: true }).map(f => f.replaceAll("\\", "/")));
const read = file => readFileSync("public/" + file, "utf8");
const pages = new Map();
const errors = [];
const sitemap = new Set(["en", "de"].flatMap(lang =>
  [...read(lang + "/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
));
function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

for (const file of files) {
  if (!file.endsWith(".html")) continue;
  const html = read(file);
  const url = origin + "/" + file.replace(/index\.html$/, "");
  const nodes = [...elements(parse(html))];
  const tags = name => nodes.filter(n => n.tagName === name);
  const attr = node => Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
  const check = (value, message) => { if (!value) errors.push(file + " — " + message); };
  const links = tags("link").map(attr);
  const meta = new Map(tags("meta").map(attr).map(m => [m.name || m.property, m.content]));
  const canonical = links.filter(l => l.rel === "canonical");
  const alternates = links.filter(l => l.hreflang);
  const lang = attr(tags("html")[0]).lang;
  const alias = file === "index.html";
  const error = file === "404.html" || file.endsWith("/404/index.html");
  const hidden = error || file.endsWith("/menu/index.html");
  const target = alias ? origin + "/en/" : url;
  const title = tags("title").find(t => t.parentNode.tagName === "head")?.childNodes[0]?.value;
  const ids = new Set();
  check(!/\[i18n\]|ZgotmplZ|<no value>/.test(html), "template placeholder");
  check(!/^(en|de)\/(authors|filters|postfilters|labs|opentechfund|otfhelp|services|testimonials|source|clients\/[^/]+)\//.test(file), "internal page published");
  check(sitemap.has(url) === !(hidden || alias), "incorrect sitemap inclusion");
  check(links.some(l => l.rel === "icon" && l.href), "missing browser icon");
  if (alias) {
    check(files.has("favicon.ico"), "missing fallback browser icon");
    check(html === read("en/index.html"), "root must serve the canonical English homepage");
    check(!tags("meta").some(m => attr(m)["http-equiv"]?.toLowerCase() === "refresh"), "unexpected client redirect");
  }
  check(hidden === !!meta.get("robots")?.includes("noindex"), "incorrect indexing directive");
  if (!hidden) check(canonical.length === 1 && canonical[0].href === target, "incorrect canonical");
  check(tags("h1").length === 1 && tags("main").length === 1, "expected one main and h1");
  if (file !== "404.html") check(lang === (alias ? "en" : file.split("/")[0]), "wrong page language");
  check(title && title === meta.get("og:title") && title === meta.get("twitter:title"), "title mismatch");
  const description = meta.get("description");
  check(!/(?:srcset|fetchpriority|loading)=/i.test(description), "image markup in page description");
  check(description && description === meta.get("og:description") && description === meta.get("twitter:description"), "description mismatch");
  check(meta.get("og:type") && meta.get("og:locale") && meta.get("twitter:card"), "incomplete social tags");
  const image = meta.get("og:image");
  check(image?.startsWith(origin + "/") && image === meta.get("twitter:image"), "invalid social image");
  if (!error) check(meta.get("og:url") === target, "incorrect social URL");
  if (!hidden) check(alternates.some(a => a.hreflang === lang && a.href === target), "missing hreflang self-reference");
  pages.set(url, { alternates, lang, hidden });
  function checkLink(value) {
    if (value === undefined) return;
    check(value && value !== "#", "empty link");
    const dest = new URL(value, url);
    if (dest.origin !== origin) return;
    const path = decodeURIComponent(dest.pathname.slice(1));
    const index = path ? path.replace(/\/?$/, "/index.html") : "index.html";
    check(files.has(index) || files.has(path), "missing " + value);
  }
  checkLink(image);
  for (const node of nodes) {
    const a = attr(node);
    if (a.id) {
      check(!ids.has(a.id), "duplicate id " + a.id);
      ids.add(a.id);
    }
    if (node.tagName === "img") {
      check(a.alt !== undefined, "missing alt on " + a.src);
      check(Number(a.width) > 0 && Number(a.height) > 0, "missing dimensions on " + a.src);
      if (a.src && !a.src.endsWith(".svg")) {
        const source = node.parentNode.childNodes.find(n => n.tagName === "source" && attr(n).type === "image/avif");
        check(source && attr(source).srcset.includes(".avif "), "missing AVIF source for " + a.src);
        check(a.src.endsWith(".webp") && a.srcset && a.sizes, "missing WebP fallback for " + a.src);
      }
    }
    if (a["data-integrity"]) checkLink(a["data-src"]);
    checkLink(a.href);
    checkLink(a.src);
    if (a.srcset) for (const item of a.srcset.split(",")) checkLink(item.trim().split(/\s+/)[0]);
  }
}
for (const [url, { alternates, lang }] of pages) {
  if (url === origin + "/") continue;
  for (const { href, hreflang } of alternates) {
    if (hreflang === "x-default") continue;
    const other = pages.get(href);
    if (other?.lang !== hreflang || !other.alternates.some(a => a.href === url && a.hreflang === lang))
      errors.push(url + " — invalid reciprocal language link " + href);
  }
}
for (const lang of ["en", "de"]) {
  const feed = read(lang + "/index.xml");
  if (!feed.includes("<item>") || /<link>[^<]+\/(menu|404)\//.test(feed))
    errors.push(lang + " home feed must contain published entries and exclude utility pages");
}
for (const url of sitemap) if (!pages.has(url)) errors.push("missing sitemap page " + url);
const style = [...files].find(f => /^main\.[a-f0-9]{64}\.css$/.test(f));
if (!style || !files.has("sw.js")) errors.push("missing stylesheet or asset worker");
if (style) {
  const css = read(style);
  const fonts = [...css.matchAll(/url\(\/(fonts\/subsets\/[^)]+\.woff2)\)/g)].map(m => m[1]);
  if (!fonts.length || fonts.some(f => !files.has(f) || !/\.[a-f0-9]{64}\.woff2$/.test(f)))
    errors.push("missing or unversioned font");
}
if (read("CNAME").trim() !== new URL(origin).host || !read("robots.txt").includes(origin + "/sitemap.xml"))
  errors.push("incorrect domain or robots.txt");
if (errors.length) {
  console.error([...new Set(errors)].join("\n"));
  process.exitCode = 1;
} else {
  console.log("Checked " + pages.size + " HTML files and " + sitemap.size + " sitemap URLs.");
}
