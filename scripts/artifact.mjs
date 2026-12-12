// Turns each sim page into one self-contained HTML file (JS and CSS inlined),
// for publishing as a Claude artifact: `npm run artifact`.
// Output: dist-artifact/<sim>.html.
//
// The normal build shares code (Three.js, the engine) between pages in
// separate files. An artifact must be a single file, so each sim is built on
// its own here, which puts all of its code in one script we can inline.
import { build } from "vite";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";

const root = resolve(import.meta.dirname, "..");
const simsDir = resolve(root, "src/sims");
const outDir = resolve(root, "dist-artifact");
const tmpDir = resolve(root, "dist-artifact/.build");
const pagesUrl = "https://saba-ch.github.io/feynman-sims/";
mkdirSync(outDir, { recursive: true });

const only = process.argv[2]; // optional: build just this sim
for (const sim of readdirSync(simsDir)) {
  if (only && sim !== only) continue;
  if (!existsSync(resolve(simsDir, sim, "index.html"))) continue;

  rmSync(tmpDir, { recursive: true, force: true });
  await build({
    root,
    configFile: false,
    base: "./",
    logLevel: "warn",
    build: {
      outDir: tmpDir,
      emptyOutDir: true,
      modulePreload: false,
      chunkSizeWarningLimit: 2000,
      rollupOptions: { input: resolve(simsDir, sim, "index.html") },
    },
  });

  const htmlPath = resolve(tmpDir, "src/sims", sim, "index.html");
  const dir = dirname(htmlPath);
  let html = readFileSync(htmlPath, "utf8");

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

  if (/src="\.\.\/|href="\.\.\/|from"\.\.?\/|import\("\.\.?\//.test(html)) throw new Error(`${sim}: a relative path to another file is left over`);
  const out = resolve(outDir, `${sim}.html`);
  writeFileSync(out, html);
  console.log(`${out} (${(html.length / 1024).toFixed(0)} KB)`);
}
rmSync(tmpDir, { recursive: true, force: true });
