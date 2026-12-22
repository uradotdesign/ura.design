# Ura Design archive

This Hugo project serves [old.ura.design](https://old.ura.design/). The current site at [ura.design](https://ura.design/en) is maintained separately.

## Development

Use Hugo 0.173.0 and Node.js 24. From the repository root, run `npm ci --ignore-scripts` and `npm run dev`. Run `npm run styles` after changing Sass or introducing new CSS classes. The styles task removes unused Bootstrap selectors before appending locally served Inter subsets and the project Sass. This preserves hover, focus, theme and no-script styles. Keep dynamically added Bootstrap classes in the content list or safelist in `scripts/styles.mjs`.

Run `npm run media` when replacing images in `static/img`. Both `npm run dev` and `npm run build` run this step automatically. Sharp reads the source dimensions and generates responsive AVIF and WebP files in `assets/variants`. The generated manifest in `data/media.json` and encoded files are ignored by Git. Original URLs remain available for links and social previews. Reuse the responsive image partial and mark a lead image as a priority only when it is visible on initial load. Use the HTML shortcode delimiters `{{< figure ... >}}` for figures.

The English and German content trees share layouts. Company details for the imprint and contact pages come from `data/company.toml`. Update both languages together. The public sources for those fields are the [current imprint](https://ura.design/en/imprint) and the [main site footer](https://ura.design/en). Keep the archive's domain in canonical links, feeds and CNAME.

## Homepage and caching

The production build copies the English homepage to the root after Hugo runs. The development server uses an internal rewrite for the same result. Both URLs keep the canonical link to `/en/`, with no browser redirect. Use `npm run build` for a deployable site.

The production service worker reuses up to 48 versioned stylesheets, scripts, fonts and images on repeat visits. It does not prefetch assets, handle documents, intercept third-party traffic or store query strings. New file hashes bypass previous entries. Requests without worker support use the normal HTTP cache. Keep the URL patterns in `static/sw.js` aligned with the generated asset names.

## Preflight checks

```sh
npm audit --audit-level=high
npm run build
npm test
npx --no-install playwright-core install --only-shell chromium
npm run test:browser
```

The production build cleans generated output in `public/`. The static checks cover all generated HTML, internal links and assets, page metadata, language links, sitemap membership, robots.txt and CNAME. Hugo's cascade keeps supporting records available to templates without publishing them as individual pages.

Browser checks use intercepted requests for the page tests and an isolated loopback server for the cache test. Both block external traffic. They exercise hover and focus states, filters, services, manual testimonials, sliders and contrast mode. They also check navigation when the script download fails, plus light and dark fallbacks with JavaScript disabled. Layout checks run at 320, 390 and 1440 CSS pixels, with extra checks for fallback images at 360, 850 and 1280 pixels. Automated accessibility checks complement keyboard, screen reader and device testing.

CI runs `npm run test:browser -- --chrome` with the stable Chrome installation on the Ubuntu runner. To check WebKit locally, run `npx --no-install playwright-core install webkit` followed by `npm run test:browser -- --webkit`.

## Publishing

Pull requests and manual workflow runs only run checks. A push to `main` also publishes the tested artifact to the `gh-pages` branch. Only that publishing job has write permissions. The workflow reuses encoded variants when the image sources, media script, dependencies and runner platform match. When upgrading Hugo, update both the pinned version and the Linux archive checksum in `.github/workflows/deploy.yml`.
