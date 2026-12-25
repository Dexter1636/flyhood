import {
  BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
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
  const blade = new Mesh(
    new BoxGeometry(0.13, 1.83, 0.05),
    new MeshStandardMaterial({ color: 0x242927, transparent: true, depthWrite: false }),
  );
  const blur = new Mesh(
    new CircleGeometry(0.92, 32),
    new MeshBasicMaterial({ color: 0x364847, side: DoubleSide, transparent: true, depthWrite: false }),
  );
  propeller.add(blur, blade);
  aircraft.add(propeller);
  return { aircraft, blade, blur };
}

function makeRunwayTexture(width: number, length: number, renderer: WebGLRenderer): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const paint = canvas.getContext('2d');
  if (!paint) throw new Error('Could not create runway texture');

  const scaleX = canvas.width / width;
  const scaleZ = canvas.height / length;
  paint.setTransform(scaleX, 0, 0, scaleZ, canvas.width / 2, canvas.height / 2);
  paint.fillStyle = '#8c9d72';
  paint.fillRect(-width / 2, -length / 2, width, length);
  paint.fillStyle = '#4c5659';
  paint.fillRect(-runway.width / 2, -runway.length / 2, runway.width, runway.length);

  const marking = (x: number, z: number, width: number, length: number) => {
    paint.fillRect(x - width / 2, z - length / 2, width, length);
  };
  paint.fillStyle = '#d1d8c7';
  const edge = runway.width / 2 - 1.3;
  for (const x of [-edge, edge]) marking(x, 0, 0.28, runway.length - 8);
  for (let z = -800; z <= 800; z += 64) marking(0, z, 0.45, 21);
  for (const end of [-1, 1]) {
    for (const x of [-9, -6, -3, 3, 6, 9]) marking(x, end * 865, 1.15, 22);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

export function createFlightScene(viewport: HTMLElement, measure: boolean) {
  const haze = new Color(0xb9d6dd);
  const scene = new Scene();
  scene.background = haze;
  scene.fog = new Fog(haze, 1200, 8600);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(measure ? 1 : Math.min(devicePixelRatio, 1.75));
  viewport.append(renderer.domElement);
  const camera = new PerspectiveCamera(58, 1, 1.5, 10000);
  const sun = new DirectionalLight(0xffe6c4, 2.1);
  sun.position.set(-300, 620, -220);
  scene.add(sun, new HemisphereLight(0xeaf8ff, 0xa29f74, 2.05));

  function patch(west: number, east: number, north: number, south: number, material: MeshStandardMaterial) {
    const mesh = new Mesh(new PlaneGeometry(east - west, south - north), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((west + east) / 2, 0, (north + south) / 2);
    scene.add(mesh);
  }

  const grass = new MeshStandardMaterial({ color: 0x718d65, roughness: 1 });
  const crops = [
    new MeshStandardMaterial({ color: 0x7d9367, roughness: 1 }),
    new MeshStandardMaterial({ color: 0x819776, roughness: 1 }),
  ] as const;
  const fieldEdge = 75000;
  const shoulder = 44;
  const apronEnd = (runway.length + 75) / 2;
  const runwayMaterial = new MeshStandardMaterial({
    map: makeRunwayTexture(shoulder * 2, apronEnd * 2, renderer),
    roughness: 1,
  });
  patch(-shoulder, shoulder, -apronEnd, apronEnd, runwayMaterial);
  patch(-shoulder, shoulder, -fieldEdge, -apronEnd, grass);
  patch(-shoulder, shoulder, apronEnd, fieldEdge, grass);

  // Adjacent ground patches share edges so only one surface writes depth at each point.
  for (const side of [-1, 1]) {
    function strip(start: number, end: number, material: MeshStandardMaterial): void {
      if (side < 0) patch(-end, -start, -fieldEdge, fieldEdge, material);
      else patch(start, end, -fieldEdge, fieldEdge, material);
    }
    let edge = shoulder;
    for (let x = 500; x <= 5000; x += 500) {
      strip(edge, x - 105, grass);
      strip(x - 105, x + 105, x % 1000 === 0 ? crops[0] : crops[1]);
      edge = x + 105;
    }
    strip(edge, fieldEdge, grass);
  }

  const shadow = new Mesh(
    new CircleGeometry(1, 20),
    new MeshBasicMaterial({
      color: 0x242f2b, transparent: true, opacity: 0.28, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(4.7, 2.35, 1);
  const { aircraft, blade, blur } = makeTrainer();
  scene.add(shadow, aircraft);

  const focus = new Vector3();
  let cameraHeading = 0;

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
      const motionBlur = Math.min(1, Math.max(0, (state.power - 0.08) / 0.17));
      blade.rotation.z = snap ? 0 : (blade.rotation.z + simulated * state.power * 132) % (2 * Math.PI);
      blade.material.opacity = 1 - motionBlur;
      blade.visible = motionBlur < 1;
      blur.material.opacity = motionBlur * 0.18;
      blur.visible = motionBlur > 0;
      shadow.position.set(state.position[0], 0, state.position[2]);
      shadow.rotation.z = -state.heading;
      shadow.material.opacity = 0.28 * Math.max(0, 1 - state.position[1] / 34);
      shadow.visible = shadow.material.opacity > 0;

      const delta = state.heading - cameraHeading;
      const cameraStep = Math.min(0.1, elapsed);
      cameraHeading = snap ? state.heading
        : cameraHeading + Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-cameraStep * 5));
      const east = Math.sin(cameraHeading);
      const south = -Math.cos(cameraHeading);
      camera.position.set(-15.5 * east, 5.4, -15.5 * south).add(aircraft.position);
      focus.set(11 * east, 0.4, 11 * south).add(aircraft.position);
      camera.lookAt(focus);
      renderer.render(scene, camera);
    },
  };
}
