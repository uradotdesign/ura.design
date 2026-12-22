import { readFile, writeFile } from "node:fs/promises";
import { compile } from "sass";
import { PurgeCSS } from "purgecss";

const bootstrap = await readFile("node_modules/bootstrap/dist/css/bootstrap.min.css", "utf8");
const fonts = (await Promise.all(["standard", "standard-italic"].map(name =>
  readFile("node_modules/@fontsource-variable/inter/" + name + ".css", "utf8")
))).join("\n")
  .replaceAll(/\.\/files\/([\w-]+\.woff2)/g, '{{ (resources.Get "fonts/subsets/$1" | fingerprint).RelPermalink }}')
  // Keep the fallback for this visit if the preloaded font misses first paint.
  .replaceAll(/font-display:\s*swap;/g, "font-display: optional;");
const custom = compile("assets/scss/main.scss", { style: "compressed" });
const [sheet] = await new PurgeCSS().purge({
  content: ["layouts/**/*.html", "content/**/*.md", "assets/js/site.js"],
  css: [{ raw: bootstrap.split("/*# sourceMappingURL")[0] }],
  safelist: ["active", "selected", /^carousel-item-/, "show", "dark", "light"],
});
// Keep component states and responsive fallbacks intact, including classes added at runtime.
await writeFile("assets/main.css", sheet.css + fonts + custom.css);
