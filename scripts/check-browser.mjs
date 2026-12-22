import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright-core";
import { checkCache } from "./check-cache.mjs";

const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const origin = "https://old.ura.design";
const files = new Set(readdirSync("public", { recursive: true }).map(f => f.replaceAll("\\", "/")));
const pages = [...files].filter(f => f.endsWith(".html"));
const browser = process.argv.includes("--webkit")
  ? await webkit.launch()
  : await chromium.launch(process.argv.includes("--chrome") ? { channel: "chrome" } : {});
const results = [];

// Route production URLs directly to the checked build. Never send analytics or form data.
async function context(options) {
  const ctx = await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block", ...options });
  await ctx.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    let path = decodeURIComponent(url.pathname.slice(1));
    if (!path || path.endsWith("/")) path += "index.html";
    return files.has(path) && !path.includes("..")
      ? route.fulfill({ path: "public/" + path })
      : route.fulfill({ status: 404 });
  });
  return ctx;
}

async function scan(queue) {
  const ctx = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  while (queue.length) {
    const file = queue.shift();
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", e => results.push([file, e.message]));
    page.on("response", r => { if (r.status() >= 400) results.push([file, r.url()]); });
    try {
      await page.goto(origin + "/" + file.replace(/index\.html$/, ""));
      if (file === "index.html") assert.equal(page.url(), origin + "/");
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ path: axe });
      const accessibility = () => page.evaluate(async () => {
        const report = await window.axe.run({ runOnly: {
          type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
        } });
        return report.violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
      });
      const problems = await accessibility();
      if (problems.length) results.push([file, "mobile", problems]);
      const trigger = page.locator("button.navbar-toggler");
      await trigger.click();
      assert(await page.locator("dialog[open]").isVisible(), "menu did not open");
      await page.keyboard.press("Escape");
      await page.locator("dialog").waitFor({ state: "hidden" });
      for (const width of [390, 320, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const actual = await page.evaluate(() => document.documentElement.scrollWidth);
        assert(actual <= width, "page is " + actual + "px wide at " + width + "px");
      }
      if (browser.browserType().name() === "chromium") {
        const desktop = await accessibility();
        if (desktop.length) results.push([file, "desktop", desktop]);
      }
    } catch (e) {
      results.push([file, e.message]);
    } finally {
      await page.close();
    }
  }
  await ctx.close();
}

async function navigation(page) {
  for (const path of ["en/", "de/work/", "en/work/adapt/", "en/work/asciidoc/"]) {
    await page.goto(origin + "/" + path);
    const nav = page.locator("header nav");
    const palette = await nav.evaluate(el => getComputedStyle(el).color);
    if (path === "en/") assert.equal(palette, "rgb(255, 255, 255)");
    const links = await nav.locator("a.nav-link").all();
    assert(links.length >= 5);
    for (const link of links) {
      await link.hover();
      const [text, line, scale] = await link.evaluate(el => {
        const underline = getComputedStyle(el, "::after");
        return [getComputedStyle(el).color, underline.backgroundColor,
          new DOMMatrixReadOnly(underline.transform).a];
      });
      assert.equal(text, palette, path + " hover text");
      assert.equal(line, palette, path + " hover underline");
      assert.equal(scale, 1, path + " hover underline width");
    }
    await page.mouse.move(0, 0);
    await nav.locator(".navbar-brand").focus();
    await page.keyboard.press("Tab");
    // WebKit can skip links during Tab navigation unless Full Keyboard Access is enabled.
    if (browser.browserType().name() === "webkit") await links[0].focus();
    assert(await links[0].evaluate(el => el.matches(":focus-visible") &&
      getComputedStyle(el).outlineStyle !== "none"), path + " keyboard focus");
  }
}

async function scriptFailure(page) {
  // A failed script download should leave real navigation and readable results.
  await page.addInitScript(() => localStorage.setItem("data-theme", "dark"));
  await page.route("**/js/*.js", route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/en/work/");
  assert(await page.locator("a.navbar-toggler").isVisible());
  assert.equal(await page.locator("[data-filter]:visible").count(), 0);
  assert.equal(await page.locator("[data-categories]:visible").count(),
    await page.locator("[data-categories]").count());
  await page.goto(origin + "/en/work/qubesos/");
  assert.equal(await page.locator(".with-js:visible, .slider:visible").count(), 0);
  assert(await page.locator(".comparison-static:visible").count() > 0);
}

async function fallbacks(colorScheme) {
  const ctx = await context({ javaScriptEnabled: false, colorScheme, viewport: { width: 360, height: 720 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const entry = origin + "/?visit=check#content";
  await page.goto(entry);
  assert.equal(page.url(), entry);
  assert(await page.locator("#content main").isVisible());
  await page.goto(origin + "/de/");
  await page.locator("a.navbar-toggler").click();
  await page.waitForURL(origin + "/de/menu/");
  assert(await page.locator('main a[href="/de/work/"]').isVisible());
  await page.goto(origin + "/en/work/tumpa/");
  for (const width of [360, 850, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert(await page.locator("footer .social-link:visible").count() > 0);
    const brand = page.locator('img[src*="tumpa-brand"]:visible');
    assert.equal(await brand.count(), 1, "one brand image at " + width);
    assert((await brand.getAttribute("src")).endsWith(width < 992 ? "-mobile.webp" : "brand.webp"));
  }
  await page.goto(origin + "/en/about/");
  await page.locator("#expertise summary").first().click();
  assert(await page.locator("#expertise details[open] a.see-more").isVisible());
  const quotes = page.locator("#testimonials .testimonial");
  assert(await quotes.count() > 1);
  assert.equal(await page.locator(".testimonial:visible").count(), await quotes.count());
  assert.equal(await page.locator("button:visible").count(), 0);
  await page.goto(origin + "/en/work/qubesos/");
  const comparisons = await page.locator(".ba-slider-container").all();
  assert(comparisons.length > 0);
  for (const pair of comparisons) {
    assert.equal(await pair.locator("figcaption:visible").count(), 2);
    assert.equal(await pair.locator(".comparison-interactive:visible, input:visible").count(), 0);
  }
  for (const project of ["ooni", "reset-tech"]) {
    await page.goto(origin + "/en/work/" + project + "/");
    const posters = await page.locator(".animation-still").all();
    assert(posters.length > 0);
    for (const poster of posters) {
      await poster.scrollIntoViewIfNeeded();
      assert(await poster.isVisible());
      await poster.evaluate(img => img.decode());
    }
    const controls = await page.locator("button:visible, lottie-player:visible").evaluateAll(items =>
      items.map(item => item.outerHTML.slice(0, 80)));
    assert.deepEqual(controls, [], project + " needs a static preview without controls");
  }
  await ctx.close();
}

async function interactions() {
  const ctx = await context({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  await navigation(page);
  for (const lang of ["en", "de"]) {
    for (const section of ["work", "blog"]) {
      await page.goto(origin + "/" + lang + "/" + section + "/");
      for (const button of await page.locator("[data-filter]").all()) {
        await button.click();
        const filter = await button.getAttribute("data-filter");
        const shown = await page.locator("[data-categories]:visible").evaluateAll(items =>
          items.map(item => item.dataset.categories.split(" ")));
        assert(shown.length && shown.every(list => !filter || list.includes(filter)), "filter " + filter);
      }
    }
    await page.goto(origin + "/" + lang + "/about/");
    for (const button of await page.locator(".tablinkservice").all()) {
      await button.click();
      assert.equal(await page.locator(".tabcontentservice:visible").getAttribute("id"),
        await button.getAttribute("aria-controls"));
    }
    const carousel = page.locator("#testimonials");
    await carousel.scrollIntoViewIfNeeded();
    const slides = await carousel.evaluate(async el => {
      let changes = 0;
      const count = () => changes++;
      el.addEventListener("slide.bs.carousel", count);
      await new Promise(resolve => setTimeout(resolve, 250));
      el.removeEventListener("slide.bs.carousel", count);
      return changes;
    });
    assert.equal(slides, 0, "testimonials must wait for user input");
    await page.locator(".carousel-control-next").click();
    await page.locator('[data-bs-slide-to="1"].active').waitFor();
    await page.goto(origin + "/" + lang + "/work/qubesos/");
    for (const slider of await page.locator(".slider").all()) {
      await slider.press("End");
      assert.equal(await slider.inputValue(), "100");
    }
    assert.equal(await page.locator(".comparison-static:visible").count(), 0);
    await page.locator("#theme-toggle").click();
    await page.reload();
    assert.equal(await page.locator(".comparison-static:visible, .on-light:visible").count(), 0);
    assert(await page.locator(".comparison-interactive.on-dark").evaluateAll(items =>
      items.length > 0 && items.every(item => getComputedStyle(item).display !== "none")));
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await page.locator("#theme-toggle").click();
  }
  await page.goto(origin + "/en/blog/securedrop-styleguide/");
  const lead = page.locator(".post-content picture img").first();
  await lead.evaluate(img => img.decode());
  assert.equal(await lead.getAttribute("fetchpriority"), "high");
  // WebKit builds without an AVIF decoder should select WebP immediately.
  const selected = await lead.evaluate(img => img.currentSrc);
  if (browser.browserType().name() === "chromium") assert.match(selected, /\.avif$/);
  else assert.match(selected, /\.(avif|webp)$/);
  // Simulate a browser that cannot use the preferred format.
  await lead.evaluate(img => img.parentElement.querySelector("source").remove());
  await page.waitForFunction(() => {
    const image = document.querySelector(".post-content picture img");
    return image.currentSrc.endsWith(".webp") && image.complete && image.naturalWidth > 0;
  });
  await page.goto(origin + "/en/work/ooni/");
  await page.locator(".animation-sample").scrollIntoViewIfNeeded();
  await page.locator(".animation-sample.is-ready").waitFor();
  await page.locator('[data-animation="play"]').click();
  await page.locator('[data-animation="pause"]').click();
  await scriptFailure(page);
  await ctx.close();
  await fallbacks("light");
  await fallbacks("dark");
}

async function slowFont() {
  if (browser.browserType().name() !== "chromium") return;
  const ctx = await context({ viewport: { width: 1350, height: 940 } });
  const page = await ctx.newPage();
  await page.route("**/*.woff2", async route => {
    await new Promise(resolve => setTimeout(resolve, 650));
    await route.fallback();
  });
  await page.addInitScript(() => {
    window.layoutShift = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.layoutShift += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  const font = page.waitForResponse(r => /\/inter-latin-standard-normal\.[a-f0-9]{64}\.woff2$/.test(r.url()));
  await page.goto(origin + "/de/work/otf-annual-report/");
  assert((await font).ok(), "preloaded font did not arrive");
  const shift = await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return window.layoutShift;
  });
  assert(shift < 0.05, "late font shifted the project layout by " + shift);
  await ctx.close();
}

try {
  const queue = [...pages];
  await Promise.all([scan(queue), scan(queue)]);
  console.log("Checked " + pages.length + " routes in " + browser.browserType().name());
  if (results.length) {
    console.error(JSON.stringify(results, null, 2));
    process.exitCode = 1;
  }
  await interactions();
  await slowFont();
  await checkCache(browser, files);
  console.log("Interaction checks passed.");
} finally {
  await browser.close();
}
