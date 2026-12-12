import * as THREE from "three";
import type { Vec3 } from "../engine";

/**
 * Draws many small spheres in one go (one draw call for all of them), for
 * sims with hundreds of particles. Call `update()` each frame with the
 * positions; `setColor()` tints one sphere.
 */
export class InstancedSpheres {
  readonly mesh: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();

  constructor(scene: THREE.Scene, maxCount: number, radius: number, color: THREE.ColorRepresentation = 0xe6edf3) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(radius, 12, 8),
      new THREE.MeshStandardMaterial({ roughness: 0.5 }),
      maxCount,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < maxCount; i++) this.mesh.setColorAt(i, this.color.set(color));
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** Shows the first `positions.length` spheres at these positions. */
  update(positions: readonly Vec3[]): void {
    positions.forEach((p, i) => {
      this.matrix.makeTranslation(p.x, p.y, p.z);
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.count = positions.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  setColor(i: number, color: THREE.ColorRepresentation): void {
    this.mesh.setColorAt(i, this.color.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
