import {
  BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group,
  HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { createGround } from '../map';
import type { MapStream } from '../map-stream';
import type { Airport } from '../airport';
import { createAirportApron, createAirportTower, createJetBridges } from './airport-apron';
import { createAirportLighting } from './airport-lighting';
import { createAirportRunways } from './airport-scene';
import { createSky } from '../sky';
import { radians, trainer } from './aircraft';
import { createFlightCamera, type FlightView } from './camera';
import { createCockpit } from './cockpit';
import { flightElevation, flightReadings, type FlightState, type FlightSurface } from './dynamics';
import { runway } from './scenarios';

function makeTrainer() {
  const aircraft = new Group();
  const ivory = new MeshStandardMaterial({ color: 0xefe8ce, roughness: 0.52 });
  const green = new MeshStandardMaterial({ color: 0x246864, roughness: 0.5 });
  const amber = new MeshStandardMaterial({ color: 0xde9e54, roughness: 0.52 });
  const glass = new MeshStandardMaterial({ color: 0x284c59, roughness: 0.25, metalness: 0.25 });
  const dark = new MeshStandardMaterial({ color: 0x242927, roughness: 0.82 });
  const controlSurface = new MeshStandardMaterial({ color: 0xd4d8c2, roughness: 0.63 });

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

  const rudder = new Group();
  rudder.position.set(0, 0.78, 3.79);
  const rudderPanel = new Mesh(new SphereGeometry(1, 12, 8), green);
  rudderPanel.scale.set(0.059, 0.50, 0.32);
  rudderPanel.position.set(0, 0, 0.18);
  rudder.add(rudderPanel);
  aircraft.add(rudder);

  const ailerons = [-1, 1].map(side => {
    pod(2.57 * side, 0.92, -0.66, 5.85, 0.23, 1.74, ivory);
    pod(5.11 * side, 0.9, -0.62, 0.72, 0.21, 0.76, amber);
    const hinge = new Group();
    hinge.rotation.y = side * 0.14;
    hinge.position.set(side * 3.88, 0.914, 0.005);
    const aileron = new Group();
    const panel = new Mesh(new BoxGeometry(1.95, 0.038, 0.22), controlSurface);
    panel.position.z = 0.096;
    aileron.add(panel);
    hinge.add(aileron);
    aircraft.add(hinge);
    const strut = new Mesh(new CylinderGeometry(0.034, 0.034, 2.75, 8), green);
    strut.position.set(1.83 * side, 0.28, -0.39);
    strut.rotation.z = -side * 1.12;
    aircraft.add(strut);
    return { side, aileron };
  });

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
    new CircleGeometry(0.92, 48),
    new MeshBasicMaterial({ color: 0x364847, side: DoubleSide, transparent: true, depthWrite: false }),
  );
  propeller.add(blur, blade);
  function moveSurfaces(rollRate: number): void {
    const roll = rollRate / trainer.controls.maxRollRate;
    for (const { side, aileron } of ailerons) aileron.rotation.x = -side * roll * radians(17);
    rudder.rotation.y = roll * radians(8);
  }
  return { aircraft, propeller, blade, blur, moveSurfaces };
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

export function createFlightScene(viewport: HTMLElement, measure: boolean, surface: FlightSurface,
  city?: { map: MapStream; airports: readonly Airport[] }) {
  const haze = new Color(0xbad0d3);
  const scene = new Scene();
  scene.background = haze;
  scene.fog = new Fog(haze, city ? 850 : 1200, city ? 3650 : 8600);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(measure ? 1 : Math.min(devicePixelRatio, 1.75));
  viewport.append(renderer.domElement);
  const { camera, update: updateCamera, pan, center, beginLook, endLook } = createFlightCamera();
  const sun = new DirectionalLight(0xffe5c1, 1.85);
  sun.position.set(-380, 410, -650);
  const sky = createSky(haze, sun.position.clone().normalize());
  scene.add(sky, sun, new HemisphereLight(0xe2f1ff, 0xa39470, 1.75));

  function addTrainingField(): void {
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

    const markers = new InstancedMesh(
      new BoxGeometry(0.18, 0.23, 0.28), new MeshStandardMaterial({ color: 0xebddab, roughness: 0.84 }), 38,
    );
    const marker = new Object3D();
    let index = 0;
    for (const side of [-1, 1]) {
      for (let z = -864; z <= 864; z += 96) {
        marker.position.set(side * (runway.width / 2 + 0.55), 0.115, z);
        marker.updateMatrix();
        markers.setMatrixAt(index++, marker.matrix);
      }
    }

    scene.add(markers);
  }

  const backdrop = city && createGround(city.map.backdropHeight);
  const airfields = city?.airports.map(airport => {
    const tower = createAirportTower(airport);
    if (tower) city.map.obstacles?.add([], 0, 0, [tower]);
    const jetBridges = createJetBridges(airport);
    city.map.bridgeObstacles?.add([], 0, 0, [jetBridges], true);
    return { airport, tower, jetBridges, visual: undefined as ReturnType<typeof createAirfield> | undefined };
  });

  function createAirfield(airport: Airport, jetBridges: Group, tower?: Group) {
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const lighting = createAirportLighting(airport);
    const group = new Group();
    group.add(lighting.group, createAirportApron(airport, anisotropy), createAirportRunways(airport, anisotropy), jetBridges);
    if (tower) group.add(tower);
    scene.add(group);
    return { group, lighting };
  }

  if (city && backdrop) scene.add(backdrop, city.map.group);
  else addTrainingField();

  const shadow = new Mesh(
    new CircleGeometry(1, 20),
    new MeshBasicMaterial({
      color: 0x242f2b, transparent: true, opacity: 0.28, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(4.7, 2.35, 1);
  const { aircraft, propeller, blade, blur, moveSurfaces } = makeTrainer();
  const { cockpit, update: instruments } = createCockpit();
  const plane = new Group();
  plane.add(aircraft, cockpit, propeller);
  scene.add(shadow, plane);

  function resize(): void {
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    camera.aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
    camera.updateProjectionMatrix();
  }

  window.addEventListener('resize', resize);
  resize();

  return {
    canvas: renderer.domElement,
    pan, center, beginLook, endLook,
    metrics() {
      return {
        drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        eye: camera.position.toArray(), rotation: camera.quaternion.toArray(), fov: camera.fov,
      };
    },
    render(state: FlightState, elapsed: number, simulated: number, view: FlightView, snap: boolean, now: number) {
      plane.position.set(...state.position);
      plane.rotation.set(state.pitch, -state.heading, -state.bank, 'YXZ');
      aircraft.visible = view === 'chase';
      cockpit.visible = view === 'cockpit';
      const terrain = city ? city.map.terrainAt(plane.position) : 0;
      if (cockpit.visible) {
        if (terrain !== undefined) {
          const { airspeed, height } = flightReadings(state, trainer, surface);
          instruments(state, airspeed * 1.94384, height);
        }
      } else {
        moveSurfaces(state.rollRate);
      }
      const motionBlur = Math.min(1, Math.max(0, (state.power - 0.08) / 0.17));
      blade.rotation.z = snap ? 1.33 : (blade.rotation.z + simulated * state.power * 132) % (2 * Math.PI);
      blade.material.opacity = 1 - motionBlur;
      blade.visible = motionBlur < 1;
      blur.material.opacity = motionBlur * (view === 'cockpit' ? 0.055 : 0.18);
      blur.visible = motionBlur > 0;
      const ground = terrain === undefined ? undefined : flightElevation(state, trainer, surface);
      shadow.position.set(state.position[0], (ground ?? 0) + (city ? 0.085 : 0), state.position[2]);
      shadow.rotation.z = -state.heading;
      shadow.material.opacity = ground === undefined ? 0 : 0.28 * Math.max(0, 1 - (state.position[1] - ground) / 34);
      shadow.visible = shadow.material.opacity > 0;

      updateCamera(state, plane.position, plane.quaternion, view, elapsed, snap, now, city && (point => city.map.terrainAt(point)));
      if (backdrop) backdrop.position.set(camera.position.x, backdrop.position.y, camera.position.z);
      for (const field of airfields ?? []) {
        const [x, z] = field.airport.taxi[0];
        const here = Math.hypot(camera.position.x - x, camera.position.z - z) < 8500;
        if (here) {
          field.visual ??= createAirfield(field.airport, field.jetBridges, field.tower);
          field.visual.lighting.update([camera.position.x, camera.position.y, camera.position.z]);
        }
        if (field.visual) field.visual.group.visible = here;
      }
      sky.position.copy(camera.position);
      renderer.render(scene, camera);
    },
  };
}
