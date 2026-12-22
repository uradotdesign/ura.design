import { copyFile, writeFile } from "node:fs/promises";

// Serve the canonical English document in one request, including without JavaScript.
await copyFile("public/en/index.html", "public/index.html");

// GitHub Pages reads the error document and custom domain at the site root.
await copyFile("public/en/404/index.html", "public/404.html");
await writeFile("public/CNAME", "old.ura.design\n");
