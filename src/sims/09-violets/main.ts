// 09 · The smell of violets (Feynman Vol. I, ch. 1, section 1-4, figures 1-9 and 1-10)
//
// A violet gives off a few big molecules (alpha-irone, src/engine/violets.ts)
// into the air. Nothing pushes them toward your nose: they are knocked about
// by the air molecules at random, and every so often one wanders up to the
// nose. This file: 1) the physics set-up, 2) the flower and the nose,
// 3) drawing, 4) graphs and controls, 5) the loop.

import * as THREE from "three";
import { IRONE, IRONE_BONDS, KIND, MolecularSystem, Probe, Random, RattleVerlet, Vec3, World, type Molecule, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: a 3 x 6 x 3 nm column of air above the flower (36 N2, 11 O2 and
// 4 water molecules, at 300 K and about 40 times normal air pressure, see
// the page), settled for 4 ps (scratch code). The sides wrap around.
const START = start as unknown as Snapshot;
const [X, H, Z] = START.size;
const ROOM = 300; // K
const NOSE = H - 1; // a smell molecule whose middle gets above this has reached the nose
const SLOTS = 4; // at most this many smell molecules in the air at once
const RELEASE_EVERY = 5; // ps

let sys: MolecularSystem;
const integrator = new RattleVerlet(() => sys.constraints);
const world = new World([], integrator, null, 0.002); // 2 fs steps
const rnd = new Random(3);
let withAir = true;

/** One smell molecule we are following, from the flower to the nose. */
interface Smell {
  m: Molecule;
  born: number; // ps
  trail: Vec3[]; // where its middle has been, every 0.1 ps (inside the box)
  walked: number; // nm of zig-zag path so far
  last: Vec3;
}
let slots: (Smell | null)[] = [];
let smelled = 0;
let lastTrip: { time: number; walked: number } | null = null;
const trips: number[] = [];
let lastRelease = 0;

function restart() {
  // Without air: the same box with the air molecules taken out.
  const snap: Snapshot = withAir ? START : { ...START, molecules: START.molecules.filter(([name]) => name === IRONE.name) };
  sys = MolecularSystem.fromSnapshot(snap);
  // Smell molecules ignore each other (see the page): in real air they are so
  // few that two almost never meet, but here several share a tiny box.
  sys.letPassThroughEachOther(IRONE);
  world.time = 0;
  moleculesChanged();
  slots = new Array(SLOTS).fill(null);
  smelled = 0;
  lastTrip = null;
  trips.length = 0;
  steps = 0;
  probeHeight.clear();
  probeNose.clear();
  release();
}

function moleculesChanged() {
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  integrator.reset();
}

// The air stays at room temperature: the box's walls nudge the air
// molecules' speeds toward 300 K (gently, over about 2 ps). The smell
// molecules are left alone; they warm or cool only by bumping into air.
world.afterStep = () => {
  const air = sys.molecules.filter((m) => m.recipe !== IRONE);
  const now = sys.temperature(air);
  if (now > 0) sys.scaleVelocities(air, Math.sqrt(1 + (world.dt / 2) * (ROOM / now - 1)));
};

// ---------------------------------------------------------------------------
// 2) The flower and the nose
// ---------------------------------------------------------------------------

/** The flower (the floor) gives off one smell molecule, at a random spot, with room-temperature jiggling. */
function release() {
  const slot = slots.indexOf(null);
  if (slot < 0) return;
  for (let tries = 0; tries < 30; tries++) {
    const m = sys.addRandomlyTurned(IRONE, new Vec3(rnd.next() * X, 0.75, rnd.next() * Z), rnd, 0.33);
    if (!m) continue;
    sys.thermalize([m], ROOM, rnd);
    moleculesChanged();
    const c = sys.centerOf(m);
    slots[slot] = { m, born: world.time, trail: [c], walked: 0, last: c };
    lastRelease = world.time;
    return;
  }
}

/** Smell molecules that got up to the nose are "smelled": taken out, and their trip is recorded. */
function checkNose() {
  const gone = new Set<Molecule>();
  slots.forEach((s, k) => {
    if (s && sys.centerOf(s.m).y > NOSE) {
      gone.add(s.m);
      smelled++;
      lastTrip = { time: world.time - s.born, walked: s.walked };
      trips.push(lastTrip.time);
      slots[k] = null;
    }
  });
  if (gone.size) {
    sys.remove(gone);
    moleculesChanged();
  }
}

/** Every 0.1 ps: add a point to each smell molecule's trail and count the path it walked. */
function followTrails() {
  for (const s of slots) {
    if (!s) continue;
    const c = sys.centerOf(s.m);
    let dx = c.x - s.last.x, dz = c.z - s.last.z;
    dx -= X * Math.round(dx / X); dz -= Z * Math.round(dz / Z); // across a wrapped side it only moved a little
    s.walked += Math.hypot(dx, c.y - s.last.y, dz);
    s.last = c;
    s.trail.push(c);
    if (s.trail.length > 800) s.trail.shift(); // keep the last 80 ps
  }
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [X / 2 + 4.5, H / 2 + 1.2, Z / 2 + 8.5], target: [X / 2, H / 2 - 0.2, Z / 2],
  });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(X, H, Z)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.4 }),
);
box.position.set(X / 2, H / 2, Z / 2);
stage.scene.add(box);

// The flower: a violet petal along the floor. The nose: a pink band at the top.
const petal = new THREE.Mesh(new THREE.PlaneGeometry(X, Z), new THREE.MeshStandardMaterial({ color: 0x6f42c1, emissive: 0x2a1250, side: THREE.DoubleSide }));
petal.rotation.x = -Math.PI / 2;
petal.position.set(X / 2, 0.02, Z / 2);
stage.scene.add(petal);
const nose = new THREE.Mesh(
  new THREE.BoxGeometry(X, H - NOSE, Z),
  new THREE.MeshBasicMaterial({ color: 0xf778ba, transparent: true, opacity: 0.12, depthWrite: false }),
);
nose.position.set(X / 2, (H + NOSE) / 2, Z / 2);
stage.scene.add(nose);

const COLORS = { nitrogen: 0x6e9cff, oxygen: 0xff6b6b, hydrogen: 0xf0f0f0, smell: 0xb392f0, smellO: 0xff6b6b };
const TRAIL_COLORS = [0xd2a8ff, 0xf778ba, 0x79c0ff, 0x7ee787];
const SMELL_CARBON = new Set<number>([KIND.ch3, KIND.ch2, KIND.ch, KIND.cBare, KIND.chDouble, KIND.cDouble, KIND.cKetone]);
const nitrogens = new InstancedSpheres(stage.scene, 200, 0.12, COLORS.nitrogen);
const oxygens = new InstancedSpheres(stage.scene, 200, 0.12, COLORS.oxygen); // O2, and water's oxygen
const hydrogens = new InstancedSpheres(stage.scene, 50, 0.06, COLORS.hydrogen);
// Smell molecules as balls and sticks, like Feynman's figure 1-10 (the balls
// are drawn smaller than the molecule's real size so you can see its shape).
const smellC = new InstancedSpheres(stage.scene, 15 * SLOTS, 0.065, COLORS.smell);
const smellO = new InstancedSpheres(stage.scene, SLOTS, 0.075, COLORS.smellO);
const sticks = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.03, 0.03, 1, 8),
  new THREE.MeshStandardMaterial({ color: 0xd8c8f5 }),
  IRONE_BONDS.length * SLOTS,
);
stage.scene.add(sticks);
const UP = new THREE.Vector3(0, 1, 0), stickMatrix = new THREE.Matrix4(), turn = new THREE.Quaternion();
const from = new THREE.Vector3(), to = new THREE.Vector3(), mid = new THREE.Vector3(), along = new THREE.Vector3(), size = new THREE.Vector3();
function drawSticks() {
  let n = 0;
  for (const s of slots) {
    if (!s) continue;
    const atoms = sys.atomsOf(s.m);
    for (const [a, b] of IRONE_BONDS) {
      const p = atoms[a].position, q = atoms[b].position;
      from.set(p.x, p.y, p.z); to.set(q.x, q.y, q.z);
      along.subVectors(to, from);
      // A cylinder 1 long standing along y, stretched to the bond's length, turned to point along it, centred between the atoms.
      turn.setFromUnitVectors(UP, along.clone().normalize());
      stickMatrix.compose(mid.addVectors(from, to).multiplyScalar(0.5), turn, size.set(1, along.length(), 1));
      sticks.setMatrixAt(n++, stickMatrix);
    }
  }
  sticks.count = n;
  sticks.instanceMatrix.needsUpdate = true;
}

const trails = TRAIL_COLORS.map((color) => {
  const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  stage.scene.add(line);
  return line;
});

function draw() {
  const pick = (test: (kind: number) => boolean) => sys.bodies.filter((b) => test(b.kind)).map((b) => b.position);
  nitrogens.update(pick((k) => k === KIND.nitrogen));
  oxygens.update(pick((k) => k === KIND.oxygen || k === KIND.waterO));
  hydrogens.update(pick((k) => k === KIND.waterH));
  smellC.update(pick((k) => SMELL_CARBON.has(k)));
  smellO.update(pick((k) => k === KIND.oKetone));
  drawSticks();
  // Trails: a line from each point to the next, skipping jumps across a wrapped side.
  slots.forEach((s, k) => {
    const pts: number[] = [];
    if (s)
      for (let i = 1; i < s.trail.length; i++) {
        const a = s.trail[i - 1], b = s.trail[i];
        if (Math.abs(a.x - b.x) < X / 2 && Math.abs(a.z - b.z) < Z / 2) pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    trails[k].geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  });
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeHeight = new Probe(["1", "2", "3", "4", "nose"], 1200);
const probeNose = new Probe(["smelled"], 1200);
const heightGraph = new Graph(graphs, probeHeight, [
  ...TRAIL_COLORS.map((c, k) => ({ label: `smell molecule ${k + 1}`, color: "#" + c.toString(16).padStart(6, "0") })),
  { label: "the nose", color: "#f778ba", dash: [6, 4] },
], { title: "Height of each smell molecule (nm)", xLabel: "time (ps)", height: 170 });
const noseGraph = new Graph(graphs, probeNose, [
  { label: "smell molecules that reached the nose", color: "#d2a8ff" },
], { title: "Reached the nose", xLabel: "time (ps)", height: 130 });

const controls = document.getElementById("controls")!;
buttons(controls, [{ text: "Flower gives off one more", onClick: () => release() }]);
checkbox(controls, "Air around the flower", withAir, (v) => { withAir = v; restart(); });
const airBox = controls.querySelector<HTMLInputElement>("input[type=checkbox]");
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "Restart", onClick: () => restart() },
]);

let steps = 0;
function stepOnce() {
  world.step();
  steps++;
  if (steps % 100 === 0) sys.wrap();
  if (steps % 25 === 0) checkNose();
  if (steps % 50 === 0) {
    followTrails();
    if (world.time - lastRelease >= RELEASE_EVERY) release();
  }
  if (steps % 250 === 0) {
    probeHeight.push(world.time, ...slots.map((s) => (s ? sys.centerOf(s.m).y : null)), NOSE);
    probeNose.push(world.time, smelled);
  }
}

function simulate(ps: number) {
  const n = Math.round(ps / world.dt);
  for (let k = 0; k < n; k++) stepOnce();
}

function showNumbers() {
  const inAir = slots.filter(Boolean).length;
  const avg = trips.length ? trips.reduce((a, b) => a + b, 0) / trips.length : 0;
  readout.innerHTML =
    `time ${world.time.toFixed(0)} ps · ${withAir ? "in air at 300 K" : "no air"}<br>` +
    `${inAir} smell molecule${inAir === 1 ? "" : "s"} in the air · <b>${smelled} reached the nose</b>` +
    (trips.length ? ` (on average ${avg.toFixed(0)} ps after leaving the flower)` : "") + "<br>" +
    (lastTrip
      ? `the last one took ${lastTrip.time.toFixed(0)} ps and travelled ${lastTrip.walked.toFixed(0)} nm to get ${(NOSE - 0.75).toFixed(1)} nm up`
      : "none has reached the nose yet");
  heightGraph.refresh();
  noseGraph.refresh();
}

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
draw();

let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) {
    const t0 = performance.now();
    while (performance.now() - t0 < 12) for (let j = 0; j < 5; j++) stepOnce();
  }
  draw();
  sinceReadout += dt;
  if (sinceReadout > 0.2) {
    sinceReadout = 0;
    showNumbers();
  }
});

// For the screenshot script: jump ahead and set things from code.
Object.assign(window, {
  sim: {
    simulate: (ps: number) => { simulate(ps); draw(); showNumbers(); },
    pause: () => { paused = true; },
    release: () => release(),
    setAir: (v: boolean) => { withAir = v; if (airBox) airBox.checked = v; restart(); },
    restart: () => restart(),
  },
});
