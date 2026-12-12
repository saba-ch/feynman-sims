// Screenshot check for every page: `npm run shots`.
//
// Builds are served with `vite preview`, then every page is opened in headless
// Chromium (software WebGL via SwiftShader, so no GPU is needed) at a normal
// screen (DPR 1) and a Retina-style screen (DPR 2). Screenshots go to shots/.
//
// A page fails if it logs a console error or throws, and a sim page also fails
// if its 3D canvas (the one inside #sim; graphs have canvases too) does not fill the window, is (nearly) blank, or its picture
// is not roughly centered.
//
// One-time setup on a new machine: `npx playwright install chromium`.
// To use a different Chromium binary, set CHROMIUM_PATH.
import { chromium } from "playwright";
import { preview } from "vite";
import { PNG } from "pngjs";
import { readdirSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const outDir = resolve(root, "shots");
mkdirSync(outDir, { recursive: true });

const simsDir = resolve(root, "dist/src/sims");
const sims = existsSync(simsDir)
  ? readdirSync(simsDir).filter((d) => existsSync(resolve(simsDir, d, "index.html")))
  : [];
const pages = [
  { name: "home", path: "/", isSim: false },
  ...sims.map((s) => ({ name: s, path: `/src/sims/${s}/`, isSim: true })),
];

const screens = [
  { label: "1280x800@1x", width: 1280, height: 800, dpr: 1 },
  { label: "1470x920@2x", width: 1470, height: 920, dpr: 2 },
];

const server = await preview({ root, preview: { port: 4179, strictPort: true }, logLevel: "error" });
const base = "http://localhost:4179";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"],
});

/** Share of pixels that differ from the corner (background) colour, and their centroid. */
function analyse(png) {
  const { width, height, data } = png;
  const bg = [data[0], data[1], data[2]];
  let count = 0, sx = 0, sy = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      if (d > 24) { count++; sx += x; sy += y; }
    }
  }
  return {
    coverage: count / (width * height),
    cx: count ? sx / count / width : 0,
    cy: count ? sy / count / height : 0,
  };
}

const failures = [];
for (const page of pages) {
  for (const screen of screens) {
    const ctx = await browser.newContext({
      viewport: { width: screen.width, height: screen.height },
      deviceScaleFactor: screen.dpr,
    });
    const tab = await ctx.newPage();
    const errors = [];
    tab.on("console", (m) => m.type() === "error" && !/favicon/.test(m.text()) && errors.push(m.text()));
    tab.on("pageerror", (e) => errors.push(String(e)));
    tab.on("requestfailed", (r) => !/favicon/.test(r.url()) && errors.push(`request failed: ${r.url()}`));

    const id = `${page.name} ${screen.label}`;
    await tab.goto(base + page.path, { waitUntil: "load" });
    await tab.waitForTimeout(page.isSim ? 1500 : 300);
    const file = resolve(outDir, `${page.name}-${screen.label}.png`);
    writeFileSync(file, await tab.screenshot());
    const problems = errors.map((e) => `console: ${e}`);

    if (page.isSim) {
      const canvas = await tab.evaluate(() => {
        const c = document.querySelector("#sim canvas");
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { left: r.left, top: r.top, w: r.width, h: r.height, pw: c.width, ph: c.height,
                 vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio };
      });
      if (!canvas) {
        problems.push("no canvas on the page");
      } else {
        const near = (a, b) => Math.abs(a - b) <= 2;
        if (!near(canvas.left, 0) || !near(canvas.top, 0) || !near(canvas.w, canvas.vw) || !near(canvas.h, canvas.vh)) {
          problems.push(`canvas is ${canvas.w}x${canvas.h} at (${canvas.left},${canvas.top}), window is ${canvas.vw}x${canvas.vh}`);
        }
        if (!near(canvas.pw, canvas.w * canvas.dpr) || !near(canvas.ph, canvas.h * canvas.dpr)) {
          problems.push(`canvas buffer is ${canvas.pw}x${canvas.ph}, expected ${canvas.w * canvas.dpr}x${canvas.h * canvas.dpr}`);
        }
        const shot = PNG.sync.read(await tab.locator("#sim canvas").screenshot({
          // Hide overlays (info panel, graphs, tables) so only the 3D picture is measured.
          style: "body > *:not(#sim) { visibility: hidden !important; }",
        }));
        const a = analyse(shot);
        if (a.coverage < 0.01) problems.push(`canvas looks blank (${(a.coverage * 100).toFixed(2)}% drawn)`);
        else if (Math.abs(a.cx - 0.5) > 0.2 || Math.abs(a.cy - 0.5) > 0.25) {
          problems.push(`picture is off-center (centroid at ${(a.cx * 100).toFixed(0)}%, ${(a.cy * 100).toFixed(0)}%)`);
        }
      }
    }

    if (page.isSim) {
      // Resize the window and check the canvas follows it.
      await tab.setViewportSize({ width: 900, height: 700 });
      // Software rendering is slow on busy pages, so give the resize up to 3 s to land.
      let r;
      for (let tries = 0; tries < 15; tries++) {
        await tab.waitForTimeout(200);
        r = await tab.evaluate(() => {
          const c = document.querySelector("#sim canvas");
          const b = c?.getBoundingClientRect();
          return b && { w: b.width, h: b.height, pw: c.width, dpr: devicePixelRatio };
        });
        if (r && Math.abs(r.pw - 900 * r.dpr) <= 2) break;
      }
      if (r && (Math.abs(r.w - 900) > 2 || Math.abs(r.h - 700) > 2 || Math.abs(r.pw - 900 * r.dpr) > 2)) {
        problems.push(`after resizing to 900x700 the canvas is ${r.w}x${r.h} (buffer width ${r.pw})`);
      }
    }

    console.log(`${problems.length ? "FAIL" : "ok  "} ${id}${problems.length ? "\n       " + problems.join("\n       ") : ""}`);
    if (problems.length) failures.push(id);
    await ctx.close();
  }
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(`\nScreenshots in shots/. ${failures.length ? `${failures.length} failed.` : "All passed."}`);
process.exit(failures.length ? 1 : 0);
