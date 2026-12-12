import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export interface StageOptions {
  /** Size of the floor grid in world units. */
  gridSize?: number;
  /** Starting camera position. */
  cameraPosition?: [number, number, number];
  /** Point the camera orbits around. Default: the origin. */
  target?: [number, number, number];
  /** Which plane the floor grid lies in. "xz" is the floor (y up); "xy" faces the camera. */
  gridPlane?: "xz" | "xy" | "none";
  /** Length of the x/y/z axis lines; 0 hides them. Default: half the grid. */
  axesLength?: number;
}

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** Calls `frame(dtSeconds)` every animation frame, then renders. */
  run(frame: (dtSeconds: number) => void): void;
}

/**
 * Sets up a 3D view inside `container`: camera, lights, a grid with x/y/z
 * axes, and mouse orbit controls (drag to rotate, scroll to zoom, right-drag
 * to pan). Rendering only: no physics happens here.
 */
export function createStage(container: HTMLElement, opts: StageOptions = {}): Stage {
  const { gridSize = 10, cameraPosition = [6, 5, 8], target = [0, 0, 0], gridPlane = "xz" } = opts;
  const axesLength = opts.axesLength ?? gridSize / 2;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1117);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5000);
  camera.position.set(...cameraPosition);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  // The canvas always fills its container in CSS pixels. We resize its drawing
  // buffer ourselves below (setSize with updateStyle = false), so without these
  // styles a Retina screen (devicePixelRatio 2) would show the canvas at twice
  // the window size and the scene would end up in the bottom-right corner.
  Object.assign(renderer.domElement.style, { display: "block", width: "100%", height: "100%" });
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(...target);

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(5, 10, 7);
  scene.add(sun);

  if (gridPlane !== "none") {
    const grid = new THREE.GridHelper(gridSize, gridSize, 0x444c56, 0x2a2f37);
    if (gridPlane === "xy") grid.rotation.x = Math.PI / 2;
    scene.add(grid);
  }
  // Red = x, green = y, blue = z.
  if (axesLength > 0) scene.add(new THREE.AxesHelper(axesLength));

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();

  const clock = new THREE.Clock();

  return {
    scene,
    camera,
    renderer,
    controls,
    run(frame) {
      renderer.setAnimationLoop(() => {
        // Cap dt so a hidden tab does not cause one giant jump when it comes back.
        const dt = Math.min(clock.getDelta(), 0.1);
        frame(dt);
        controls.update();
        renderer.render(scene, camera);
      });
    },
  };
}
