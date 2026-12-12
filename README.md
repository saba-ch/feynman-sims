# Feynman sims

Learning physics by reading *The Feynman Lectures on Physics* from Volume I, chapter 1,
and building a 3D simulation for each topic as we go.

The physics is hand-written: no physics engine libraries. Three.js is used only to
draw things and move the camera.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173). The home page links
to every sim.

Other commands:

- `npm run build`: type-check and build a static site into `dist/`
- `npm run preview`: serve the built site locally
- `npm run typecheck`: type-check only

## Online

Every push to `main` builds the site and publishes it with GitHub Pages
(`.github/workflows/deploy.yml`), so each sim also has its own link:
https://saba-ch.github.io/feynman-sims/

## How it's organised

```
src/
  engine/     the physics engine: plain TypeScript math, no rendering, no libraries
    vec3.ts         3D vectors
    body.ts         a point mass (mass, position, velocity)
    integrator.ts   the interface for stepping bodies forward in time
    world.ts        holds the bodies and the clock, steps with a fixed dt
  render/     Three.js helpers: scene, camera, orbit controls, spheres for bodies
  sims/
    00-hello-3d/    one folder per sim, each its own page (index.html + main.ts)
```

The rule: `engine/` never imports Three.js. A sim builds a `World` from the engine,
steps it, and hands the bodies to `render/` to draw.

## Adding a sim

1. Copy `src/sims/00-hello-3d` to a new folder, e.g. `src/sims/09-orbit`.
   Prefix the folder with the lecture chapter so they sort in reading order.
2. Change the title and text in its `index.html`, and the physics in its `main.ts`.
3. Add a link to it in the root `index.html`.

Any folder in `src/sims` with an `index.html` is picked up as a page automatically,
in dev and in the build.
