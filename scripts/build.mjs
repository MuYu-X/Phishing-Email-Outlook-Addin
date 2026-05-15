import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(".");
const dist = resolve(root, "dist");
const publicDir = resolve(root, "public");

mkdirSync(dist, { recursive: true });

if (existsSync(publicDir)) {
  cpSync(publicDir, dist, { recursive: true });
}

const html = readFileSync(resolve(root, "index.html"), "utf8").replace("/src/main.ts", "/src/main.js");
writeFileSync(resolve(dist, "index.html"), html, "utf8");

const stylesPath = resolve(root, "styles.css");
if (existsSync(stylesPath)) {
  writeFileSync(resolve(dist, "styles.css"), readFileSync(stylesPath, "utf8"), "utf8");
}
