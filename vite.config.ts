import { defineConfig } from "vite";
import { readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

// Every folder in src/sims that has an index.html becomes its own page.
const simsDir = resolve(root, "src/sims");
const simPages = Object.fromEntries(
  readdirSync(simsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(simsDir, d.name, "index.html")))
    .map((d) => [d.name, resolve(simsDir, d.name, "index.html")]),
);

export default defineConfig({
  // Relative asset paths, so the built site works from any sub-path (e.g. GitHub Pages).
  base: "./",
  build: {
    // Three.js alone is ~550 kB, so the default 500 kB warning is just noise here.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: { main: resolve(root, "index.html"), ...simPages },
    },
  },
});
