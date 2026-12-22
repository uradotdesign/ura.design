import { copyFile, writeFile } from "node:fs/promises";

// GitHub Pages reads the error document and custom domain at the site root.
await copyFile("public/en/404/index.html", "public/404.html");
await writeFile("public/CNAME", "old.ura.design\n");
