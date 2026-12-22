import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import sharp from "sharp";

// Cache encodes by source and settings. Hugo only publishes referenced variants.
const files = (await readdir("static/img", { recursive: true }))
  .map(path => path.replaceAll("\\", "/"))
  .filter(path => /\.(?:svg|webp|png|jpe?g)$/i.test(path)).sort();
const media = {};
const formats = {
  avif: { quality: 60, effort: 3, chromaSubsampling: "4:4:4" },
  webp: { quality: 84, effort: 4, smartSubsample: true }
};
const cardFormats = {
  avif: { quality: 47, effort: 3 },
  webp: { quality: 75, effort: 4 }
};
await mkdir("assets/variants", { recursive: true });

async function prepare(file) {
  const src = "img/" + file;
  const input = await readFile("static/" + src);
  const { width, height, format, pages } = await sharp(input).metadata();
  const image = media[src] = { width, height };
  if (format === "svg" || pages > 1) return;

  // A seven-column project figure is 641px wide at the XL breakpoint.
  const medium = file.startsWith("work/") && width <= 800 ? 648 : 704;
  const sizes = file.startsWith("authors/") ? [160, 320, 480]
    : file.startsWith("researchers/") ? [240, 480]
    : [400, medium, 1080, 1440];
  // Portrait insets occupy a quarter of the article column on larger screens.
  if (file.startsWith("blog/") && height > width) sizes.unshift(192);
  await encode(input, image, src, format, formats, sizes);
  if (file.startsWith("blog/")) {
    image.card = { width: 16, height: 9 };
    await encode(input, image.card, src, format, cardFormats, [400, 704, 960], true);
  }
}

async function encode(input, image, src, format, optionsByType, sizes, crop = false) {
  const max = crop ? Math.min(media[src].width, Math.floor(media[src].height * 16 / 9)) : image.width;
  const widths = new Set(sizes.map(n => Math.min(n, max)));
  const settings = JSON.stringify([optionsByType, sharp.versions.sharp, crop]);
  const hash = createHash("sha256").update(input).update(settings).digest("hex").slice(0, 16);
  for (const [type, options] of Object.entries(optionsByType)) {
    image[type] = [];
    for (const w of widths) {
      if (!crop && type === format && w === max) {
        image[type].push({ src, width: w });
        continue;
      }
      const name = "variants/" + hash + "-" + w + "." + type;
      const output = "assets/" + name;
      if (!existsSync(output)) {
        const encoded = await sharp(input).resize(w, crop ? Math.round(w * 9 / 16) : null).toFormat(type, options).toBuffer();
        const temp = output + "." + process.pid + "." + randomUUID() + ".tmp";
        await writeFile(temp, encoded);
        await rename(temp, output);
      }
      image[type].push({ src: name, width: w });
    }
  }
}

const queue = files.values();
async function worker() {
  for (const file of queue) await prepare(file);
}
await Promise.all(Array.from({ length: 3 }, worker));
await writeFile("data/media.json", JSON.stringify(media));
console.log("Prepared " + files.length + " images.");
