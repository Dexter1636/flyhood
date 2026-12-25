import {
  BoxGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Fog, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { runway } from './scenarios';
import type { FlightState } from './dynamics';

function makeTrainer() {
  const aircraft = new Group();
  const ivory = new MeshStandardMaterial({ color: 0xefe8ce, roughness: 0.52 });
  const green = new MeshStandardMaterial({ color: 0x246864, roughness: 0.5 });
  const amber = new MeshStandardMaterial({ color: 0xde9e54, roughness: 0.52 });
  const glass = new MeshStandardMaterial({ color: 0x284c59, roughness: 0.25, metalness: 0.25 });
  const dark = new MeshStandardMaterial({ color: 0x242927, roughness: 0.82 });

  function pod(x: number, y: number, z: number, width: number, height: number, length: number, material: MeshStandardMaterial) {
    const mesh = new Mesh(new SphereGeometry(1, 20, 12), material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width / 2, height / 2, length / 2);
    aircraft.add(mesh);
    return mesh;
  }

  pod(0, 0.05, -0.55, 1.48, 1.64, 4.65, ivory);
  pod(0, 0.12, 1.63, 1.02, 0.86, 4.9, ivory).rotation.x = -0.09;
  pod(0, -0.26, -0.4, 1.5, 0.49, 4.85, green);
  pod(0, 0.46, -0.66, 1.51, 0.85, 2.38, glass);
  pod(0, 0.13, -2.40, 1.03, 0.99, 1.56, green);
  pod(0, 0.13, -3.15, 0.42, 0.42, 0.57, amber);
  pod(0, 0.87, 3.34, 0.18, 1.65, 1.71, green).rotation.x = -0.41;
  pod(0, 0.34, 3.44, 3.55, 0.14, 1.17, ivory);

  for (const side of [-1, 1]) {
    pod(2.57 * side, 0.92, -0.66, 5.85, 0.23, 1.74, ivory);
    pod(5.11 * side, 0.9, -0.62, 0.72, 0.21, 0.76, amber);
    const strut = new Mesh(new CylinderGeometry(0.034, 0.034, 2.75, 8), green);
    strut.position.set(1.83 * side, 0.28, -0.39);
    strut.rotation.z = -side * 1.12;
    aircraft.add(strut);
  }

  for (const [x, z, radius] of [[-1.08, 0.1, 0.29], [1.08, 0.1, 0.29], [0, -2.3, 0.23]] as const) {
    const leg = new Mesh(new CylinderGeometry(0.045, 0.045, 0.79, 8), green);
    leg.position.set(x * 0.77, -0.62, z);
    leg.rotation.z = x * 0.57;
    const wheel = new Mesh(new CylinderGeometry(radius, radius, 0.22, 14), dark);
    wheel.position.set(x, -1.18 + radius, z);
    wheel.rotation.z = Math.PI / 2;
    aircraft.add(leg, wheel);
  }

  const propeller = new Group();
  propeller.position.set(0, 0.13, -3.16);
  const blade = new Mesh(new BoxGeometry(0.13, 1.83, 0.05), dark);
  propeller.add(blade);
  aircraft.add(propeller);
  return { aircraft, propeller };
}

export function createFlightScene(viewport: HTMLElement, measure: boolean) {
  const haze = new Color(0xb9d6dd);
  const scene = new Scene();
  scene.background = haze;
  scene.fog = new Fog(haze, 1200, 8600);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(measure ? 1 : Math.min(devicePixelRatio, 1.75));
  viewport.append(renderer.domElement);
  const camera = new PerspectiveCamera(58, 1, 0.4, 12000);
  const sun = new DirectionalLight(0xffe6c4, 2.1);
  sun.position.set(-300, 620, -220);
  scene.add(sun, new HemisphereLight(0xeaf8ff, 0xa29f74, 2.05));

  function surface(width: number, length: number, color: number, x: number, y: number, z: number) {
    const mesh = new Mesh(new PlaneGeometry(width, length), new MeshStandardMaterial({ color, roughness: 1 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }

  surface(150000, 150000, 0x718d65, 0, 0, 0);
  surface(88, runway.length + 75, 0x8c9d72, 0, 0.012, 0);
  surface(runway.width, runway.length, 0x4c5659, 0, 0.025, 0);
  const paint = 0xe2e6d5;
  for (const x of [-12.7, 12.7]) surface(0.28, runway.length - 8, paint, x, 0.06, 0);
  for (let z = -800; z <= 800; z += 64) surface(0.45, 21, paint, 0, 0.06, z);
  for (const end of [-1, 1]) {
    for (const x of [-9, -6, -3, 3, 6, 9]) surface(1.15, 22, paint, x, 0.06, end * 865);
  }

  // Sparse strips establish scale and motion when turning away from the runway.
  for (let x = -5000; x <= 5000; x += 500) {
    if (x === 0) continue;
    surface(210, 10000, x % 1000 === 0 ? 0x7d9367 : 0x819776, x, 0.01, 0);
  }

  const shadow = new Mesh(
    new CircleGeometry(1, 20),
    new MeshBasicMaterial({ color: 0x242f2b, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(4.7, 2.35, 1);
  const { aircraft, propeller } = makeTrainer();
  scene.add(shadow, aircraft);

  const cameraGoal = new Vector3();
  const focus = new Vector3();
  const yaw = new Quaternion();
  const vertical = new Vector3(0, 1, 0);

  function resize(): void {
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    camera.aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
    camera.updateProjectionMatrix();
  }

  window.addEventListener('resize', resize);
  resize();

  return {
    metrics() {
      return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    render(state: FlightState, elapsed: number, simulated: number, snap: boolean) {
      aircraft.position.set(...state.position);
      aircraft.rotation.set(state.pitch, -state.heading, -state.bank, 'YXZ');
      propeller.rotation.z += simulated * state.power * 132;
      shadow.position.set(state.position[0], 0.085, state.position[2]);
      shadow.rotation.z = -state.heading;
      shadow.material.opacity = 0.28 * Math.max(0, 1 - state.position[1] / 34);
      shadow.visible = shadow.material.opacity > 0;

      yaw.setFromAxisAngle(vertical, -state.heading);
      cameraGoal.set(0, 5.4, 15.5).applyQuaternion(yaw).add(aircraft.position);
      focus.set(0, 0.4, -11).applyQuaternion(yaw).add(aircraft.position);
      const cameraStep = Math.min(0.15, Math.max(elapsed, simulated));
      camera.position.lerp(cameraGoal, snap ? 1 : 1 - Math.exp(-cameraStep * 7));
      camera.lookAt(focus);
      renderer.render(scene, camera);
    },
  };
}
