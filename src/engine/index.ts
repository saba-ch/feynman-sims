// The physics engine: plain TypeScript math, no rendering and no libraries.
// It grows one piece at a time, as the chapters need it.
export { Vec3 } from "./vec3";
export { createBody, type Body } from "./body";
export type { AccelerationFn, Integrator } from "./integrator";
export { World } from "./world";
// Added for chapter 1:
export { Random } from "./random";
export { euler, VelocityVerlet } from "./integrators";
export { bounceInBox, type WallHits } from "./box";
export { kineticEnergy } from "./energy";
export { Probe } from "./probe";
// Added for chapter 1, part 2 (atoms that stick):
export { forEachClosePair } from "./neighbours";
export {
  type LennardJones,
  ljPairEnergy,
  ljPairForce,
  lennardJonesForces,
  lennardJonesEnergy,
  averageNeighbours,
} from "./lennardJones";
export { temperatureOf, applyThermostat } from "./thermostat";
// Chapter 1 section 1-3: real molecules.
export { RattleVerlet, removeBondVelocities, type Constraint } from "./rattle";
export {
  K_B, COULOMB, KIND, ATOM_KINDS, WATER, N2, O2, NA, CL, CO, COAL, MolecularSystem, freedoms, randomRotation, rotate,
  type AtomKind, type Recipe, type Molecule, type Rotation, type Snapshot,
} from "./molecules";
export { forEachClosePairIn } from "./neighbours";
export { EvaporationCounter, findClusters } from "./evaporation";
export { ICE_A, ICE_C, iceCrystal, iceLikeness, type IceWater } from "./ice";
export { SALT_SPACING, addSaltCrystal, saltPieces, watersTouchingIons } from "./salt";
export { Burner, GRAPHITE_A, GRAPHITE_LAYER, addCoal, coalSize, type BurnSettings } from "./burning";
export { IRONE, IRONE_BONDS } from "./violets";
