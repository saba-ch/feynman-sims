// Turns each built sim page into one self-contained HTML file (JS and CSS
// inlined), for publishing as a Claude artifact: `npm run artifact`.
// Output: dist-artifact/<sim>.html. Run `npm run build` first (the npm script does).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

const root = resolve(import.meta.dirname, "..");
const simsDir = resolve(root, "dist/src/sims");
const outDir = resolve(root, "dist-artifact");
const pagesUrl = "https://saba-ch.github.io/feynman-sims/";
mkdirSync(outDir, { recursive: true });

for (const sim of readdirSync(simsDir)) {
  const htmlPath = resolve(simsDir, sim, "index.html");
  if (!existsSync(htmlPath)) continue;
  let html = readFileSync(htmlPath, "utf8");
  const dir = dirname(htmlPath);

  html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src) => {
    const js = readFileSync(resolve(dir, src), "utf8").replace(/<\/script/gi, "<\\/script");
    return `<script type="module">${js}</script>`;
  });
  html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href) =>
    `<style>${readFileSync(resolve(dir, href), "utf8")}</style>`);
  // The "All sims" link points at the GitHub Pages site instead of a relative path.
  html = html.replace(/href="\.\.\/\.\.\/\.\.\/"/g, `href="${pagesUrl}"`);
  // The artifact viewer reads claude:search; reuse the page's own description.
  html = html.replace(/<meta name="description" content="([^"]*)" \/>/, (m, d) => `${m}\n    <meta name="claude:search" content="${d}" />`);
  html = html.replace(/^<!doctype html>/i, "<!DOCTYPE html>");

  if (/src="\.\.\/|href="\.\.\//.test(html)) throw new Error(`${sim}: a relative asset path is left over`);
  const out = resolve(outDir, `${sim}.html`);
  writeFileSync(out, html);
  console.log(`${out} (${(html.length / 1024).toFixed(0)} KB)`);
}
