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
- `npm test`: run the engine tests (physics laws that should always hold)
- `npm run shots`: build and screenshot-check every page (see below)
- `npm run artifact`: build one self-contained HTML file per sim for Claude artifacts

## Checking with screenshots

```sh
npx playwright install chromium   # once per machine
npm run shots
```

This builds the site, opens every page in headless Chromium (software WebGL, no
GPU needed) on a normal screen and a Retina-style screen, and saves screenshots to
`shots/`. It fails if a page logs an error, or if a sim's 3D canvas doesn't fill the
window, is blank, is badly off-center, or doesn't follow a window resize. Run it
before every push; the deploy runs it too and won't publish if it fails. Set
`CHROMIUM_PATH` to use a different Chromium binary.

## Where the sims are published

Each sim is published two ways:

- **GitHub Pages:** every push to `main` runs the checks and publishes the site
  (`.github/workflows/deploy.yml`): https://saba-ch.github.io/feynman-sims/
- **Claude artifact:** each finished sim is also published as a private page that
  opens inside the Claude app. `npm run artifact` writes one self-contained HTML
  file per sim to `dist-artifact/`, which is what gets published. The repo stays the
  source; an artifact is a copy that is republished when the sim changes.

## How it's organised

```
src/
  engine/     the physics engine: plain TypeScript math, no rendering, no libraries
    vec3.ts         3D vectors
    body.ts         a point mass (mass, position, velocity)
    integrator.ts   the interface for stepping bodies forward in time
    integrators.ts  Euler's method (ch. 1) and velocity Verlet (ch. 1, part 2)
    world.ts        holds the bodies and the clock, steps with a fixed dt
    random.ts       seeded random numbers and random 3D directions (ch. 1)
    box.ts          bouncing off the walls of a box, and the push on the walls (ch. 1)
    energy.ts       kinetic energy (ch. 1)
    probe.ts        records numbers over time for graphs
    neighbours.ts   finds close pairs fast with a grid of cells (ch. 1, part 2)
    lennardJones.ts the force between two atoms: attract far, repel close (ch. 1, part 2)
    thermostat.ts   temperature, and gently heating or cooling toward a target (ch. 1, part 2)
    molecules.ts    real molecules (water, N2, O2): charges, sizes, the forces between them (ch. 1, 1-3)
    rattle.ts       stepping rigid molecules: velocity Verlet that keeps bond lengths fixed (ch. 1, 1-3)
    evaporation.ts  which water molecules have left the water, and which came back (ch. 1, 1-3)
    *.test.ts       tests: `npm test`
  render/     Three.js helpers: scene, camera, orbit controls, spheres, uPlot graphs
  ui.ts       sliders, buttons and dropdowns for the side panel
  sims/
    00-hello-3d/       the starter scene
    01-atoms-in-box/   ch. 1: a gas of atoms in a box, temperature and pressure
    02-atoms-that-stick/  ch. 1, part 2: solid, liquid and gas from one force rule
    03-evaporation/    ch. 1, 1-3 (fig. 1-5): water molecules leaving and returning; blowing cools it
    04-water-drop/     ch. 1, 1-2 (figs. 1-1, 1-2): a drop of real water molecules, heated into steam
    05-piston/         ch. 1, 1-2 (fig. 1-3): real air under a piston; pressure, squeezing heats it
    06-ice/            ch. 1, 1-2 (fig. 1-4): ice, 240 real water molecules; melts from the surface
    07-salt/           ch. 1, 1-3 (figs. 1-6, 1-7): salt crystal dissolving in water; ions wrapped in water
    08-burning/        ch. 1, 1-4 (fig. 1-8): carbon burning in oxygen; a match starts a fire that feeds itself
    09-violets/        ch. 1, 1-4 (figs. 1-9, 1-10): the smell of violets; alpha-irone zig-zagging through air to the nose
```

The engine only grows when a chapter needs a new piece, so you never read code ahead of the physics
that explains it.

The rule: `engine/` never imports Three.js. A sim builds a `World` from the engine,
steps it, and hands the bodies to `render/` to draw.

## Adding a sim

1. Copy `src/sims/00-hello-3d` to a new folder, e.g. `src/sims/09-orbit`.
   Prefix the folder with the lecture chapter so they sort in reading order.
2. Change the title and text in its `index.html`, and the physics in its `main.ts`.
3. Give its `index.html` a `<meta name="description">` saying what the page shows.
4. Add a link to it in the root `index.html`.
5. Run `npm run shots` and look at its screenshots before pushing.

Any folder in `src/sims` with an `index.html` is picked up as a page automatically,
in dev and in the build.
