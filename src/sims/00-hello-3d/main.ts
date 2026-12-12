import { Vec3, World, createBody } from "../../engine";
import { BodyMeshes, createStage, type Stage } from "../../render";

// A few bodies at rest. No forces and no integrator yet: this page only proves
// the engine -> renderer pipeline works. Real physics starts with the next sims.
const world = new World([
  createBody({ id: "sun", mass: 10, radius: 0.5, position: new Vec3(0, 0.5, 0) }),
  createBody({ id: "a", position: new Vec3(3, 0.5, 0) }),
  createBody({ id: "b", position: new Vec3(0, 1.5, -2.5), radius: 0.3 }),
  createBody({ id: "c", position: new Vec3(-2, 0.5, 2), radius: 0.15 }),
]);

const readout = document.getElementById("readout")!;

let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!);
} catch (err) {
  // Most often: WebGL is turned off or unavailable in this browser.
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}
const meshes = new BodyMeshes(stage.scene, {
  sun: 0xffb000,
  a: 0x58a6ff,
  b: 0x3fb950,
  c: 0xf778ba,
});

stage.run((dt) => {
  world.advance(dt);
  meshes.sync(world.bodies);
  readout.textContent = `t = ${world.time.toFixed(2)} s · ${world.bodies.length} bodies`;
});
