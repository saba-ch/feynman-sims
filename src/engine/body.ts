import { Vec3 } from "./vec3";

/** A point mass: the basic thing the engine moves around. */
export interface Body {
  /** Stable id, handy for matching bodies to meshes. */
  id: string;
  mass: number;
  position: Vec3;
  velocity: Vec3;
  /** Only used for drawing; the engine treats bodies as points. */
  radius: number;
  /** What sort of atom this is (0, 1, 2, ...), for sims with more than one kind. */
  kind: number;
}

export function createBody(init: Partial<Body> & { id: string }): Body {
  return {
    mass: 1,
    position: Vec3.zero(),
    velocity: Vec3.zero(),
    radius: 0.2,
    kind: 0,
    ...init,
  };
}
