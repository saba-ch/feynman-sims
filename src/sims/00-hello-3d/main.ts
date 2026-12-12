import { Vec3, World, createBody } from "../../engine";
import { BodyMeshes, createStage } from "../../render";

// A few bodies at rest. No forces and no integrator yet: this page only proves
// the engine -> renderer pipeline works. Real physics starts with the next sims.
const world = new World([
  createBody({ id: "sun", mass: 10, radius: 0.5, position: new Vec3(0, 0.5, 0) }),
  createBody({ id: "a", position: new Vec3(3, 0.5, 0) }),
  createBody({ id: "b", position: new Vec3(0, 1.5, -2.5), radius: 0.3 }),
  createBody({ id: "c", position: new Vec3(-2, 0.5, 2), radius: 0.15 }),
]);

const stage = createStage(document.getElementById("sim")!);
const meshes = new BodyMeshes(stage.scene, {
  sun: 0xffb000,
  a: 0x58a6ff,
  b: 0x3fb950,
  c: 0xf778ba,
});

const readout = document.getElementById("readout")!;

stage.run((dt) => {
  world.advance(dt);
  meshes.sync(world.bodies);
  readout.textContent = `t = ${world.time.toFixed(2)} s · ${world.bodies.length} bodies`;
});
