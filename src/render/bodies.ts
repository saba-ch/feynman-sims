import * as THREE from "three";
import type { Body } from "../engine";

/**
 * Draws engine bodies as spheres. Call `sync()` after each physics update to
 * copy positions from the engine into the meshes. The engine never knows
 * about Three.js; this is the only bridge between the two.
 */
export class BodyMeshes {
  private meshes = new Map<string, THREE.Mesh>();

  constructor(
    private scene: THREE.Scene,
    private colors: Record<string, THREE.ColorRepresentation> = {},
  ) {}

  sync(bodies: readonly Body[]): void {
    for (const body of bodies) {
      let mesh = this.meshes.get(body.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(body.radius, 32, 16),
          new THREE.MeshStandardMaterial({
            color: this.colors[body.id] ?? 0xe6edf3,
            roughness: 0.4,
          }),
        );
        this.scene.add(mesh);
        this.meshes.set(body.id, mesh);
      }
      mesh.position.set(body.position.x, body.position.y, body.position.z);
    }
  }
}
