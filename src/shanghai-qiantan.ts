import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Float32BufferAttribute, ShapeGeometry,
  SphereGeometry, Vector3,
} from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';
import type { LandmarkFootprint } from './shanghai-landmarks';

type Point3 = readonly [x: number, y: number, z: number];
type Finish = readonly [number, number];
const aluminium = 0xc4c9c7;
const limestone = 0xd8d2c1;
const tintedGlass = 0x486675;
const darkGlass = 0x344d57;
const roofStone = 0x96988b;
const planted = 0x718151;
const wood = 0x745a49;

function slab(mesh: SceneMesh, rings: Rings, finish: number, bottom: number, top: number): void {
  mesh.add(finish, new ExtrudeGeometry(polygonShape(rings), { depth: top - bottom, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, bottom, 0));
}

function panels(mesh: SceneMesh, finish: number, vertices: number[]): void {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  geometry.computeVertexNormals();
  mesh.add(finish, geometry);
}

function face(vertices: number[], a: Point3, b: Point3, c: Point3, d: Point3): void {
  vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
}

function beam(mesh: SceneMesh, finish: number, a: Point3, b: Point3, width: number, depth: number): void {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  mesh.add(finish, new BoxGeometry(Math.hypot(dx, dy, dz), depth, width)
    .rotateZ(Math.atan2(dy, Math.hypot(dx, dz)))
    .rotateY(Math.atan2(-dz, dx))
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
}

function positiveRing(ring: readonly Point[]): readonly Point[] {
  const area = ring.reduce((sum, [x, z], index) => {
    const [u, v] = ring[(index + 1) % ring.length]!;
    return sum + x * v - u * z;
  }, 0);
  return area > 0 ? ring : [...ring].reverse();
}

function edgeSections(ring: readonly Point[], spacing: number) {
  return positiveRing(ring).flatMap((start, i, ring) => {
    const end = ring[(i + 1) % ring.length]!;
    const [dx, dz] = [end[0] - start[0], end[1] - start[1]];
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return [];
    const count = Math.max(1, Math.ceil(length / spacing));
    return Array.from({ length: count }, (_, index) => ({
      length,
      start: (x: number, y: number, depth: number): Point3 => [
        start[0] + dx * (index + x) / count + dz * depth / length, y,
        start[1] + dz * (index + x) / count - dx * depth / length,
      ],
      bay: index,
      count,
    }));
  });
}

function roof(mesh: SceneMesh, rings: Rings, finish: number, level: (x: number, z: number) => number): void {
  const surface = new ShapeGeometry(polygonShape(rings)).rotateX(-Math.PI / 2);
  const points = surface.getAttribute('position');
  for (let index = 0; index < points.count; index++) {
    points.setY(index, level(points.getX(index), points.getZ(index)));
  }
  surface.computeVertexNormals();
  mesh.add(finish, surface);
}

function roundCorners(ring: readonly Point[], radius: number): Point[] {
  return ring.flatMap(([x, z], i) => {
    const before = ring[(i + ring.length - 1) % ring.length]!;
    const after = ring[(i + 1) % ring.length]!;
    const distance = (other: Point) => Math.hypot(other[0] - x, other[1] - z);
    const rounding = Math.min(radius, distance(before) / 3, distance(after) / 3);
    const trim = (other: Point, weight: number) => rounding * weight / distance(other);
    return [0, 1 / 3, 2 / 3, 1].map((t): Point => {
      const edgeA = trim(before, (1 - t) ** 2), edgeB = trim(after, t ** 2);
      return [x + (before[0] - x) * edgeA + (after[0] - x) * edgeB,
        z + (before[1] - z) * edgeA + (after[1] - z) * edgeB];
    });
  });
}

function createCentre({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const facade = rings[0]!;
  slab(model, rings, darkGlass, -0.5, 5.5);
  let floor = 5.5;
  for (const y of [27, 70, 126, 178, 224, 255]) {
    slab(model, rings, tintedGlass, floor, y - 0.7);
    slab(model, rings, darkGlass, y - 0.7, y + 0.65);
    floor = y + 0.65;
  }
  slab(model, rings, tintedGlass, floor, 266);
  slab(model, rings, darkGlass, 266, 270.3);
  const centre = facade.reduce(([x, z], [u, v]): Point => [x + u / facade.length, z + v / facade.length], [0, 0]);
  const crownScreen = rings.map(ring => ring.map(([x, z]): Point => [
    centre[0] + (x - centre[0]) * 0.95, centre[1] + (z - centre[1]) * 0.95,
  ]));
  slab(model, crownScreen, darkGlass, 270.3, 278.4);
  for (const { length, start: at, bay, count } of edgeSections(facade, 3)) {
    if (length < 5) continue;
    beam(model, aluminium, at(0.5, 3, 0.24), at(0.5, 225, 0.24), 0.44, 0.27);
    const steps = [225, 232, 239, 246, 253, 260, 267, 274, 279.65];
    const shift = Math.min(bay, count - bay - 1) > 1 ? 0.78 : 0.31;
    const amplitude = bay % 2 === 0 ? shift : -shift;
    const fin = (i: number) => at(0.5 + amplitude * Math.sin((i / (steps.length - 1)) * 2.35 * Math.PI), steps[i]!, 0.29);
    for (let i = 1; i < steps.length; i++) {
      beam(model, aluminium, fin(i - 1), fin(i), 0.55, 0.39);
    }
  }
  // The narrow gap above the inner screen reveals the rim from oblique flight views.
  for (const { start: at } of edgeSections(facade, 7)) {
    beam(model, darkGlass, at(0, 278.7, -0.09), at(1, 278.7, -0.09), 0.6, 0.45);
  }
  return model.build();
}

function createShangriLa({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const facade = rings[0]!;
  slab(model, rings, darkGlass, -0.5, 103.5);
  const waves = edgeSections(facade, 4);
  for (const y of [6, 11, 17, 23, 27, 33, 39, 45, 51, 57, 63, 69, 75, 81, 87, 93, 99, 104.8]) {
    const rise = y > 95 ? 1.4 : 0.27;
    for (const { length, start: at, bay, count } of waves) {
      const wave = (part: number) => length > 12 ? rise * Math.sin(Math.PI * 2.8 * (bay + part) / count) : 0;
      beam(model, aluminium, at(0, y + wave(0), 0.14), at(1, y + wave(1), 0.14), 0.39, y > 100 ? 0.93 : 0.66);
    }
  }
  slab(model, rings, tintedGlass, 103.5, 106);
  roof(model, rings, roofStone, () => 106.05);
  for (const { start: at } of waves) {
    beam(model, limestone, at(0, 106.9, 0), at(1, 106.9, 0), 0.25, 1.05);
  }
  return model.build();
}

function createCrystal({ rings }: LandmarkFootprint, height: number, reverse: boolean) {
  const model = new SceneMesh();
  const facade = positiveRing(rings[0]!);
  const edge = facade.map(([x]) => x);
  const left = Math.min(...edge);
  const width = Math.max(...edge) - left;
  const parapet = (x: number) => height - 9 * (reverse ? (x - left) / width : 1 - (x - left) / width);
  slab(model, rings, limestone, -0.45, 8.4);
  roof(model, rings, roofStone, parapet);
  const shade: number[] = [], lit: number[] = [];
  for (let i = 0; i < facade.length; i++) {
    const [x, z] = facade[i]!;
    const [u, v] = facade[(i + 1) % facade.length]!;
    const highA: Point3 = [x, parapet(x), z], highB: Point3 = [u, parapet(u), v];
    const footA: Point3 = [x, 8.4, z], footB: Point3 = [u, 8.4, v];
    const inset: Point3 = [(x + u) / 2 - (v - z) * 0.035, 9.8, (z + v) / 2 + (u - x) * 0.035];
    shade.push(...footA, ...highA, ...inset, ...inset, ...highB, ...footB);
    lit.push(...inset, ...highA, ...highB);
    beam(model, aluminium, highA, inset, 0.92, 1.03);
    beam(model, aluminium, inset, highB, 0.92, 1.03);
    beam(model, aluminium, highA, highB, 0.75, 0.75);
  }
  panels(model, darkGlass, shade);
  panels(model, 0x6c8589, lit);
  for (const { start: at, bay } of edgeSections(facade, 6.5)) {
    const [x] = at(0.5, 0, 0);
    if (bay % 2 === 0) beam(model, tintedGlass, at(0.5, 13, -0.07), at(0.5, parapet(x) - 0.3, -0.07), 0.34, 0.18);
  }
  return model.build();
}

function mallBlock(model: SceneMesh, layout: LandmarkFootprint, [wall, bands]: Finish): void {
  const rings = layout.rings.map(ring => roundCorners(ring, 3.2));
  const outline = rings[0]!;
  const bays = edgeSections(outline, 6);
  slab(model, rings, wall, -0.75, 2);
  let floor = 2;
  for (const [bottom, top] of [[4.6, 6.1], [9, 10.55], [13.5, 15.05], [18, 19.7]] as const) {
    slab(model, rings, darkGlass, floor, bottom);
    slab(model, rings, bands, bottom, top);
    floor = top;
    for (const { start: at } of bays) {
      beam(model, bands, at(0, bottom + 0.4, 0.35), at(1, bottom + 0.4, 0.35), 0.78, 0.82);
      if (top < 19) beam(model, wall, at(0.31, top + 0.1, 0.15), at(0.31, top + 2.65, 0.15), 0.24, 0.23);
    }
  }
  slab(model, rings, roofStone, 19.7, 20);
  for (const { start: at } of bays) {
    beam(model, bands, at(0, 20.28, 0), at(1, 20.28, 0), 0.27, 0.57);
  }
}

function ribbon(model: SceneMesh, points: readonly Point[], y: number, width: number, finish: number, closed: boolean,
  supports: readonly Point[] = []): void {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, y, z)), closed);
  const resolution = Math.ceil(curve.getLength() / 3.2);
  const surface: number[] = [], sides: number[] = [], rails: number[] = [];
  const centerline = curve.getSpacedPoints(resolution);
  const edges = centerline.map((point, index) => {
    const tangent = curve.getTangentAt(index / resolution);
    return [-1, 1].map(sign => [
      point.x - tangent.z * sign * width / 2, y, point.z + tangent.x * sign * width / 2,
    ] as const) as [Point3, Point3];
  });
  const below = ([x, y, z]: Point3): Point3 => [x, y - 0.75, z];
  const rail = ([x, y, z]: Point3, rise: number): Point3 => [x, y + rise, z];
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = edges[i - 1]!, [c, d] = edges[i]!;
    face(surface, a, b, d, c);
    face(sides, a, c, below(c), below(a));
    face(sides, b, below(b), below(d), d);
    face(rails, rail(a, 0.75), rail(c, 0.75), rail(c, 0.96), rail(a, 0.96));
    face(rails, rail(b, 0.75), rail(b, 0.96), rail(d, 0.96), rail(d, 0.75));
    if (i % 3 === 1) {
      for (const post of [a, b]) beam(model, aluminium, post, rail(post, 0.83), 0.08, 0.08);
    }
  }
  panels(model, finish, surface);
  panels(model, limestone, sides);
  panels(model, aluminium, rails);
  for (const [x, z] of supports) {
    const guide = new Vector3(x, y, z);
    const nearest = centerline.reduce((best, point) =>
      point.distanceToSquared(guide) < best.distanceToSquared(guide) ? point : best);
    const bottom = -2.3;
    const top = y - 0.75;
    model.box(limestone, [nearest.x, (top + bottom) / 2, nearest.z], [1.25, top - bottom, 1.25]);
    model.box(limestone, [nearest.x, top - 0.6, nearest.z], [3, 1.2, 3]);
  }
}

// Terrace path positions follow the two visible loops; all are expressed relative
// to the southern mall wing's frontage so the layout follows the city projection.
const skyLoop: readonly Point[] = [
  [39.89, -200.56], [58.94, -190.04], [68.05, -170.02], [65.23, -148.58], [52.47, -131.16],
  [37.51, -116.26], [27.41, -110.35], [30.66, -101.84], [50.38, -92.83], [67.8, -73.76],
  [67.36, -57.69], [52.82, -47.39], [26.32, -44.61], [4.85, -46.72], [-3.42, -57.25],
  [-3.29, -73.88], [3.13, -91.02], [1.13, -106.01], [-5.71, -119.42], [7.91, -150.71], [24.78, -182.54],
];
const scenicBridge: readonly Point[] = [[-5.17, -126.43], [14.8, -118.8], [32.98, -112.5], [54.35, -112.74], [74.64, -118.25]];
const terraceSupports: readonly Point[] = [[59.6, -141.2], [43.6, -122.2], [-2.1, -110.5], [5.1, -144.4], [17.8, -170.0]];

const stoneFinish: Finish = [roofStone, limestone];
const woodFinish: Finish = [wood, 0x8b7663];

function terracePlanting(model: SceneMesh, garden: Rings, trees: readonly Point[]): void {
  slab(model, garden, limestone, 20, 20.5);
  slab(model, garden, planted, 20.5, 20.7);
  for (const [x, z] of trees) {
    model.box(wood, [x, 21.45, z], [0.25, 1.5, 0.25]);
    model.add(0x687e56, new SphereGeometry(1, 9, 6).scale(1.9, 1.35, 1.7).translate(x, 22.45, z));
  }
}

const createMall = (finish: Finish, upperGarden?: Rings, trees: readonly Point[] = []) => (layout: LandmarkFootprint) => {
  const model = new SceneMesh();
  mallBlock(model, layout, finish);
  if (upperGarden) terracePlanting(model, upperGarden, trees);
  return model.build();
};

function createCentralWalk(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  mallBlock(model, layout, stoneFinish);
  ribbon(model, scenicBridge, 15.5, 6.8, roofStone, false);
  ribbon(model, skyLoop, 20.64, 5.5, 0xa76550, true, terraceSupports);
  return model.build();
}

const crystalProfiles = {
  'qiantan-crystal-west': [72, false],
  'qiantan-crystal-north-west': [86, true],
  'qiantan-crystal-north-east': [94, false],
  'qiantan-crystal-east': [76, true],
  'qiantan-crystal-south-east': [68, false],
  'qiantan-crystal-south-west': [61, true],
} as const;

const shunTakHeight = 152;
const theatreCrown = 36.5;
const hotelHeight = 83;
const campusHeight = 43;
const qiantan31Glass = 0x526b7d;
const windowShade = 0x3a5363;
const paleMetal = 0xaab6b7;

function rectangularRing(x: number, z: number, width: number, depth: number): Point[] {
  return [
    [x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2],
    [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2],
  ];
}

function glazedTower(model: SceneMesh, ring: readonly Point[], levels: number, crown: number, office: boolean): void {
  const lobby = office ? 9.7 : 8.4;
  const finish = office ? qiantan31Glass : 0x475c65;
  const sill = crown - 6.7;
  const floor = (sill - lobby) / levels;
  slab(model, [ring], windowShade, -0.6, lobby);
  slab(model, [ring], finish, lobby, sill);
  for (const { start: at, bay } of edgeSections(ring, office ? 2.15 : 2.5)) {
    beam(model, 0x75888e, at(0.5, lobby, 0.15), at(0.5, sill + 6.1, 0.15), 0.27, 0.17);
    if (office && bay % 4 === 0) {
      beam(model, paleMetal, at(0.5, sill, 0.24), at(0.5, crown - 0.24, 0.24), 0.34, 0.31);
    }
    beam(model, paleMetal, at(0.5, 0.05, 0.28), at(0.5, lobby, 0.28), 0.45, 0.26);
    beam(model, paleMetal, at(0, sill + 0.16, 0.19), at(1, sill + 0.16, 0.19), 0.23, 0.37);
    beam(model, paleMetal, at(0, crown - 0.28, 0.2), at(1, crown - 0.28, 0.2), 0.23, 0.56);
  }
  // The office crown is a tall, open perimeter screen above a recessed service roof.
  const core = ring.reduce(([x, z], p): Point => [x + p[0] / ring.length, z + p[1] / ring.length], [0, 0]);
  const inner = ring.map(([x, z]): Point => [core[0] + (x - core[0]) * 0.77, core[1] + (z - core[1]) * 0.72]);
  slab(model, [inner], roofStone, sill, crown - 2.2);
  const horizontal: number[] = [];
  for (const { start: at } of edgeSections(ring, Infinity)) {
    for (let level = 0; level < levels; level++) {
      const y = lobby + floor * level;
      face(horizontal, at(1, y, 0.085), at(0, y, 0.085), at(0, y + 0.32, 0.085), at(1, y + 0.32, 0.085));
    }
  }
  panels(model, windowShade, horizontal);
}

function createShunTak({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const tower = rings[0]!.filter((point, i, ring) => {
    const next = ring[(i + 1) % ring.length]!;
    return Math.hypot(point[0] - next[0], point[1] - next[1]) > 0.35;
  });
  glazedTower(model, roundCorners(tower, 1.5), 29, shunTakHeight, true);
  const glazing = 0xd2d9d8;
  for (const { length, start: at } of edgeSections(tower, Infinity)) {
    if (length < 34) continue;
    const toSign = (x: number, y: number) => at(0.5 - x / length, shunTakHeight - 6.05 + y, 0.42);
    beam(model, glazing, toSign(-8.5, 2.8), toSign(8.5, 2.8), 0.25, 5.4);
    const digits = [
      [[-7.5, 4.5], [-6.1, 5], [-4, 4.6], [-3.9, 3.5], [-5.2, 2.9], [-3.9, 2.4], [-4, 1.2], [-6.1, 0.7], [-7.5, 1.2]],
      [[-2.6, 4.25], [-1.5, 4.9], [-1.5, 0.9]],
    ] as const;
    for (const line of digits) {
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!;
        beam(model, 0xb14b3c, toSign(ax, ay), toSign(bx, by), 0.32, 0.68);
      }
    }
    for (const y of [2.05, 2.97, 3.89]) beam(model, windowShade, toSign(0.2, y), toSign(7.3, y), 0.21, 0.29);
  }
  model.box(0xb1b8b8, [1, 6.9, 1], [28, 0.67, 7]);
  model.box(0xb6b1a2, [1, 0.14, 0.8], [30, 0.3, 7.8]);
  for (const x of [-10.5, 12.5]) model.box(paleMetal, [x, 3.4, 3.7], [0.62, 6.8, 0.62]);
  return model.build();
}

function ellipse(x: number, z: number, major: number, minor: number, yaw: number): Point[] {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return Array.from({ length: 64 }, (_, i): Point => {
    const phi = 2 * Math.PI * i / 64;
    const a = major * Math.cos(phi), b = minor * Math.sin(phi);
    return [x + a * cos - b * sin, z + a * sin + b * cos];
  });
}

const theatreYaw = 0.52;
const theatreLobby = ellipse(-13, -73, 49, 30, theatreYaw);
const theatreHall = ellipse(-14, -76, 43, 25.6, theatreYaw);
const theatreCanopy = ellipse(-14, -76, 44, 26.5, theatreYaw);
const hotelPodium = roundCorners(rectangularRing(-1, -17.8, 79, 33), 3);
const hotelTower = roundCorners(rectangularRing(-1, -18, 63, 24), 1.4);
const southGallery = [[-103, -17.9], [-49, -11.8], [-45.5, -33], [-101.7, -38.3]] as const;
const theatreLink = [[-74, -126], [-66, -127], [-47, -91], [-54.8, -86.3]] as const;
const theatrePlaza = [[-101, -34], [-49, -34], [-48, -50], [-63, -76], [-62, -104],
  [-68, -123], [-82, -137], [-93, -119], [-92, -94], [-102, -62]] as const;

function glazedGallery(model: SceneMesh, ring: readonly Point[], base: number, top: number): void {
  slab(model, [ring], qiantan31Glass, base, top);
  for (const { start: at } of edgeSections(ring, 3)) {
    beam(model, paleMetal, at(0.5, base, 0.18), at(0.5, top, 0.18), 0.23, 0.19);
    beam(model, paleMetal, at(0, top - 0.1, 0.16), at(1, top - 0.1, 0.16), 0.24, 0.38);
  }
}

function createTheatre() {
  const model = new SceneMesh();
  slab(model, [theatrePlaza], 0xa8a294, -0.65, 0.16);
  slab(model, [theatreLobby], 0xa09682, -0.6, 5.4);
  slab(model, [theatreLobby], 0x677d88, 5.4, 23);
  slab(model, [theatreHall], qiantan31Glass, 23, 34.4);
  roof(model, [theatreLobby, theatreHall], 0x6d7b67, () => 23.04);
  roof(model, [theatreHall], 0x455e5a, () => 34.45);
  for (const { start: at, bay } of edgeSections(theatreLobby, 3.4)) {
    beam(model, paleMetal, at(0.5, 5.5, 0.23), at(0.5, 22.8, 0.23), 0.62, 0.22);
    for (const y of [5.55, 9.3, 22.8]) {
      beam(model, aluminium, at(0, y, 0.26), at(1, y, 0.26), 0.48, 0.43);
    }
    if (bay === 0) {
      beam(model, 0x536b78, at(0, 17.3, 0.09), at(1, 17.3, 0.09), 0.15, 0.36);
    }
  }
  // Tall arches are recessed visually into the stone arcade under the inner-plaza entrance.
  const glazing: number[] = [];
  for (const [i, { start: at }] of edgeSections(theatreLobby, 3.2).entries()) {
    if (i % 2 !== 0 || at(0.5, 0, 0)[0] > -31) continue;
    const bottom = at(0.05, 0.15, 0.15), right = at(1.95, 0.15, 0.15);
    face(glazing, right, bottom, at(0.05, 2.85, 0.15), at(1.95, 2.85, 0.15));
    const head = (a: number) => at(1 - Math.cos(a) * 0.95, 2.85 + Math.sin(a) * 1.3, 0.15);
    for (let step = 0; step < 8; step++) {
      glazing.push(...at(1, 2.85, 0.15), ...head(step * Math.PI / 8), ...head((step + 1) * Math.PI / 8));
    }
  }
  panels(model, 0x3f4038, glazing);
  for (const { start: at } of edgeSections(theatreCanopy, 3)) {
    beam(model, paleMetal, at(0, theatreCrown - 0.25, 0.1), at(1, theatreCrown - 0.25, 0.1), 0.34, 0.44);
    beam(model, paleMetal, at(0.5, 34, 0.15), at(0.5, theatreCrown - 0.35, 0.15), 0.29, 0.28);
  }
  for (const { start: at } of edgeSections(theatreHall, 4)) {
    beam(model, 0x66818a, at(0.5, 23.05, 0.17), at(0.5, 34.4, 0.17), 0.24, 0.2);
    beam(model, aluminium, at(0, 23.3, 0.16), at(1, 23.3, 0.16), 0.23, 0.45);
  }
  // Fit the exposed roof lattice to an ellipse instead of filling the rim with a flat slab.
  const roofPoint = (u: number, v: number): Point3 => [
    -14 + u * Math.cos(theatreYaw) - v * Math.sin(theatreYaw), theatreCrown - 0.43,
    -76 + u * Math.sin(theatreYaw) + v * Math.cos(theatreYaw),
  ];
  for (let u = -40; u <= 40; u += 4) {
    const span = 26.4 * Math.sqrt(1 - (u / 43.9) ** 2);
    beam(model, paleMetal, roofPoint(u, -span), roofPoint(u, span), 0.23, 0.24);
  }
  for (let v = -24; v <= 24; v += 3) {
    const span = 43.9 * Math.sqrt(1 - (v / 26.4) ** 2);
    beam(model, paleMetal, roofPoint(-span, v), roofPoint(span, v), 0.23, 0.24);
  }
  glazedGallery(model, southGallery, -0.6, 9.8);
  glazedGallery(model, theatreLink, 5.4, 10.3);
  for (const [x, z] of [[-65, -112], [-73, -110.5]] as const) {
    model.box(0x9c9b95, [x, 2.7, z], [0.75, 5.4, 0.75]);
  }
  for (const [x, z, a, b] of [[-76, -55, 7, 3], [-83, -83, 6.4, 3], [-85.5, -102, 4.5, 2.5]] as const) {
    slab(model, [ellipse(x, z, a, b, -0.3)], 0x728554, 0.15, 0.52);
    model.add(0x71854f, new SphereGeometry(2.4, 9, 6).translate(x, 3.8, z));
    model.box(wood, [x, 1.1, z], [0.32, 2.2, 0.32]);
  }
  slab(model, [hotelPodium], 0x63747a, -0.6, 12.4);
  roof(model, [hotelPodium, hotelTower], 0x778266, () => 12.44);
  glazedTower(model, hotelTower, 17, hotelHeight, false);
  return model.build();
}

function createQiantanRetail({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  glazedGallery(model, rings[0]!, -0.6, 7.3);
  glazedGallery(model, rings[0]!, 7.3, 13.5);
  return model.build();
}

type CampusVolume = { outline: readonly Point[]; base: number; top: number };
const campusPoint = ([east, south]: Point): Point => [south - 77, -east];
const campusRing = (outline: readonly Point[]) => outline.map(campusPoint);
const campusRect = (east: number, south: number, width: number, depth: number) =>
  campusRing(rectangularRing(east, south, width, depth));

// Campus coordinates follow the street grid from the north-west corner. Each wing steps
// in two-storey groups, leaving four entrances below the upper circulation ring.
const campusVolumes: CampusVolume[] = [
  { outline: [[7, 7], [84, 7], [84, 30], [7, 30]], base: -0.6, top: 8.9 },
  { outline: [[5, 7], [86, 7], [86, 33], [5, 33]], base: 8.9, top: 17.7 },
  { outline: [[8, 7], [90, 7], [90, 32], [8, 32]], base: 17.7, top: 26.5 },
  { outline: [[14, 8], [89, 8], [89, 28], [14, 28]], base: 26.5, top: 35.3 },
  { outline: [[20, 10], [80, 10], [80, 22], [20, 22]], base: 35.3, top: campusHeight },
  { outline: [[98, 8], [129, 8], [129, 32], [136, 32], [136, 74], [95, 74], [95, 29], [98, 29]], base: -0.6, top: 8.9 },
  { outline: [[92, 7], [133, 7], [133, 23], [136, 23], [136, 80], [103, 80], [103, 65], [92, 65]], base: 8.9, top: 17.7 },
  { outline: [[103, 7], [136, 7], [136, 80], [104, 80]], base: 17.7, top: 26.5 },
  { outline: [[109, 8], [132, 8], [132, 80], [109, 80]], base: 26.5, top: 35.3 },
  { outline: [[117, 10], [129, 10], [129, 74], [117, 74]], base: 35.3, top: 41.9 },
  { outline: [[1, 69.5], [29, 69.5], [29, 92], [42, 97], [43, 121.5], [7, 132], [1, 125]], base: -0.6, top: 8.9 },
  { outline: [[0, 57], [33, 57], [33, 94], [44, 98], [44, 122], [7, 132], [0, 124]], base: 8.9, top: 17.7 },
  { outline: [[1, 54], [29, 54], [29, 95], [39, 99], [39, 122.5], [4, 131], [1, 124]], base: 17.7, top: 26.5 },
  { outline: [[1, 53], [24, 53], [24, 102], [31, 105], [31, 125], [5, 132], [1, 125]], base: 26.5, top: 35.3 },
  { outline: [[3, 56], [17, 56], [17, 106], [24, 107], [24, 123], [6, 128], [3, 123]], base: 35.3, top: 41.4 },
  { outline: [[51, 91], [125, 76], [134, 80], [134, 98], [107, 104], [107, 97], [81, 104], [81, 111], [55, 118]], base: -0.6, top: 8.9 },
  { outline: [[44, 92], [135, 70], [135, 98], [52, 120]], base: 8.9, top: 17.7 },
  { outline: [[38, 96], [133, 73], [133, 97], [45, 120]], base: 17.7, top: 26.5 },
  { outline: [[38, 100], [130, 77], [130, 96], [44, 118]], base: 26.5, top: 35.3 },
  { outline: [[45, 103], [70, 97], [73, 109], [48, 116]], base: 35.3, top: 41.2 },
  { outline: [[103, 88], [127, 82], [127, 93], [105, 99]], base: 35.3, top: 41.2 },
  { outline: [[8, 26], [23, 26], [23, 67], [8, 67]], base: 9.15, top: 17.68 },
  { outline: [[9, 29], [23, 29], [23, 59], [9, 59]], base: 17.7, top: 26.47 },
  { outline: [[83, 14], [102, 14], [102, 26], [83, 26]], base: 8.9, top: 17.68 },
  { outline: [[87, 15], [106, 15], [106, 28], [87, 28]], base: 17.7, top: 26.48 },
];

function campusWing(model: SceneMesh, { outline, base, top }: CampusVolume): void {
  const ring = campusRing(outline);
  const frame = 0xd6d0c1;
  slab(model, [ring], 0x526574, base, top - 0.37);
  slab(model, [ring], frame, top - 0.55, top);
  roof(model, [ring], 0x918f85, () => top + 0.025);
  for (const { start: at } of edgeSections(ring, 3.15)) {
    const [x, , z] = at(0.5, 0, 0);
    const [nx, , nz] = at(0.5, 0, 1);
    const facesCourt = (-28 - x) * (nx - x) + (-69 - z) * (nz - z) > 0;
    beam(model, facesCourt ? 0xae9b80 : frame, at(0, base + 0.47, 0.25), at(1, base + 0.47, 0.25), 0.55, 0.77);
    beam(model, frame, at(0.92, base + 0.4, 0.35), at(0.92, top - 0.28, 0.35), facesCourt ? 0.4 : 0.87, 0.42);
    const middle = (Math.max(base, 0) + top) / 2;
    beam(model, facesCourt ? 0x9da6a3 : 0x817f75, at(0, middle, 0.1), at(1, middle, 0.1), 0.22, 0.39);
    beam(model, paleMetal, at(0.44, base + 0.63, 0.16), at(0.44, top - 0.4, 0.16), 0.17, 0.15);
  }
}

function createNyu() {
  const model = new SceneMesh();
  const court = campusRing([[0, 4], [136, 4], [138, 97], [8, 132], [0, 125]]);
  slab(model, [court], 0x9b9990, -0.58, 0.13);
  for (const volume of campusVolumes) campusWing(model, volume);
  for (const [e, s, w, d] of [[65, 46, 35, 18], [34, 43, 15, 14], [68, 70, 22, 13], [106, 83, 20, 4]] as const) {
    slab(model, [campusRect(e, s, w, d)], 0x6d8650, 0.13, 0.37);
  }
  // Stone paths along the lawn and the glazed pavilion in the lower courtyard.
  for (const [e, s, w, d] of [[43, 46, 2.6, 31], [84.5, 53, 3.5, 41], [59, 57.5, 54, 2.9], [70, 83, 29, 2.4]] as const) {
    roof(model, [campusRect(e, s, w, d)], 0xbab9aa, () => 0.19);
  }
  for (const e of [56, 59.5, 63]) {
    roof(model, [campusRect(e, 46, 0.6, 18)], 0xbab9aa, () => 0.39);
  }
  // Planters and screened equipment break up the roof terraces in oblique flight views.
  for (const [e, s, w, d, top] of [[37, 24.5, 34, 3, 35.3], [112, 52, 3.1, 26, 35.3],
    [7.6, 80, 4, 32, 41.4], [44, 16, 32, 3.5, 43], [68, 108, 6.5, 3.2, 41.2],
    [121, 59, 4.1, 12, 41.9]] as const) {
    slab(model, [campusRect(e, s, w, d)], 0x746f60, top, top + 0.55);
    slab(model, [campusRect(e, s, w - 0.4, d - 0.4)], planted, top + 0.55, top + 0.7);
  }
  for (const [e, s, y, w, d] of [[34, 15, 43, 14, 5.5], [16, 111, 41.4, 6.5, 11],
    [123, 20, 41.9, 5, 12], [120, 89, 41.2, 7, 5]] as const) {
    slab(model, [campusRect(e, s, w, d)], 0x777b73, y, y + 1);
  }
  const trees = [[33, 43, 5.8], [46, 37, 2.9], [54, 56, 2.1], [79, 37.5, 2.5],
    [81, 55, 2.3], [77, 72, 2.4], [56, 71, 3.1], [3, 31, 2.0], [4, 85, 2.6], [3, 112, 2.5]] as const;
  for (const [e, s, radius] of trees) {
    const [x, z] = campusPoint([e, s]);
    const trunk = 1 + radius * 0.67;
    model.box(wood, [x, trunk / 2, z], [radius * 0.18, trunk, radius * 0.18]);
    model.add(planted, new SphereGeometry(radius, 9, 6)
      .scale(1, 0.82, 0.92).translate(x, trunk + radius * 0.41, z));
  }
  // West entrance signage and the white portal under the 39.5 m bridge.
  for (const e of [10, 21.2]) {
    const [x, z] = campusPoint([e, 30.1]);
    model.box(limestone, [x, 4.55, z], [0.52, 8.8, 0.95]);
  }
  const [x, z] = campusPoint([8, 66.6]);
  model.box(0x664379, [x, 3.6, z], [3.25, 3.2, 0.21]);
  return model.build();
}

function createCampusPavilion({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  glazedGallery(model, rings[0]!, 0.16, 4.5);
  return model.build();
}

export function qiantanComplexPrisms(id: string): readonly { rings: Rings; base: number; roof: number }[] | undefined {
  if (id === 'qiantan-nyu') {
    return campusVolumes.map(({ outline, base, top }) => ({ rings: [campusRing(outline)], base: Math.max(0, base), roof: top }));
  }
  if (id === 'qiantan-31-theatre') {
    return [
      { rings: [theatreLobby], base: 0, roof: 23 },
      { rings: [theatreHall], base: 23, roof: theatreCrown },
      { rings: [hotelPodium], base: 0, roof: 12.4 },
      { rings: [hotelTower], base: 12.4, roof: hotelHeight },
      { rings: [southGallery], base: 0, roof: 9.8 },
      { rings: [theatreLink], base: 5.4, roof: 10.3 },
    ];
  }
  return undefined;
}

export const qiantanLandmarks = {
  'qiantan-shun-tak': createShunTak,
  'qiantan-31-theatre': createTheatre,
  'qiantan-31-retail': createQiantanRetail,
  'qiantan-nyu': createNyu,
  'qiantan-nyu-pavilion': createCampusPavilion,
  'qiantan-centre': createCentre,
  'qiantan-shangri-la': createShangriLa,
  'qiantan-taikoo-north': createMall(woodFinish),
  'qiantan-taikoo-north-east': createMall(woodFinish, [[[-32, -23], [24, -21], [26, -9], [-29, -9]]],
    [[-22, -17], [0, -16], [19, -16]]),
  'qiantan-taikoo-north-west': createMall(woodFinish),
  'qiantan-taikoo-wood': createMall(woodFinish, [[[-8, -22], [13, -22], [24, -13], [4, -8], [-11, -10]]],
    [[-4, -15], [8, -14], [17, -15]]),
  'qiantan-taikoo-stone': createMall(stoneFinish,
    [[[29.94, -62.81], [10.78, -58.48], [-9.13, -44.75], [-7.6, -33.14], [7.31, -23.99], [30.98, -26.15], [36.19, -35.63]]],
    [[27, -51.14], [-1.89, -39.49], [18.34, -33.11]]),
  'qiantan-taikoo-south-west': createCentralWalk,
  'qiantan-taikoo-south-east': createMall(stoneFinish, [[[-23, -23], [22, -22], [14, -9], [-23, -8]]],
    [[-18, -16], [-4, -17], [12, -15]]),
  'qiantan-crystal-west': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-west']),
  'qiantan-crystal-north-west': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-north-west']),
  'qiantan-crystal-north-east': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-north-east']),
  'qiantan-crystal-east': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-east']),
  'qiantan-crystal-south-east': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-south-east']),
  'qiantan-crystal-south-west': (layout: LandmarkFootprint) => createCrystal(layout, ...crystalProfiles['qiantan-crystal-south-west']),
};

export const qiantanObstacleHeights = {
  'qiantan-shun-tak': shunTakHeight,
  'qiantan-31-retail': 13.5,
  'qiantan-nyu-pavilion': 4.5,
  'qiantan-centre': 280,
  'qiantan-shangri-la': 108,
  'qiantan-taikoo-north': 20,
  'qiantan-taikoo-north-east': 20,
  'qiantan-taikoo-north-west': 20,
  'qiantan-taikoo-wood': 20,
  'qiantan-taikoo-stone': 20,
  'qiantan-taikoo-south-west': 20,
  'qiantan-taikoo-south-east': 20,
  'qiantan-crystal-west': crystalProfiles['qiantan-crystal-west'][0],
  'qiantan-crystal-north-west': crystalProfiles['qiantan-crystal-north-west'][0],
  'qiantan-crystal-north-east': crystalProfiles['qiantan-crystal-north-east'][0],
  'qiantan-crystal-east': crystalProfiles['qiantan-crystal-east'][0],
  'qiantan-crystal-south-east': crystalProfiles['qiantan-crystal-south-east'][0],
  'qiantan-crystal-south-west': crystalProfiles['qiantan-crystal-south-west'][0],
} satisfies Record<Exclude<keyof typeof qiantanLandmarks, 'qiantan-nyu' | 'qiantan-31-theatre'>, number>;
