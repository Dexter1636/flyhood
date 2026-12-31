import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, Mesh, MeshStandardMaterial, ShapeGeometry, SphereGeometry, Vector3,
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
      edge: i,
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
const theatreArcade = ellipse(-12.5, -73.5, 45.7, 26.7, theatreYaw);
const theatreHall = ellipse(-14, -76, 43, 25.6, theatreYaw);
const theatreCanopy = ellipse(-14, -76, 44, 26.5, theatreYaw);
const hotelPodium = roundCorners([[-41, -2], [39, -2], [48, -8], [50, -18], [43, -25],
  [34, -30], [23, -42], [-11, -47], [-39, -30]], 5.5);
const hotelTower = roundCorners(rectangularRing(-1, -18, 63, 24), 1.4);
const southGallery = roundCorners([[-103, -17.9], [-52, -11.8], [-41, -4], [-35, -29],
  [-46, -32], [-77, -40], [-102, -38.3]], 3.8);
const officePodium = roundCorners([[-140, -125], [-111, -134], [-101, -133], [-94, -121],
  [-87, -109], [-83, -95], [-84, -80], [-88, -70], [-103, -67], [-125, -66]], 5);
const theatrePlaza = [[-107, -29], [-41, -16], [-38, -44], [-56, -66], [-61, -97],
  [-48, -122], [-65, -151], [-117, -158], [-131, -130], [-111, -94], [-109, -59]] as const;
const plazaLevel = 5.65;
const retailTerrace = 16.7;

function ribbonOutline(path: readonly Point[], width: number): Point[] {
  const sides = path.map(([x, z], index) => {
    const before = path[Math.max(0, index - 1)]!;
    const after = path[Math.min(path.length - 1, index + 1)]!;
    const dx = after[0] - before[0], dz = after[1] - before[1];
    const scale = width / (2 * Math.hypot(dx, dz));
    return [[x - dz * scale, z + dx * scale], [x + dz * scale, z - dx * scale]] as const;
  });
  return [...sides.map(([left]) => left), ...sides.reverse().map(([, right]) => right)];
}

function deckOutline(points: readonly Point[], width: number): Point[] {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
  const sections = Math.max(10, Math.ceil(curve.getLength() / 2.3));
  return ribbonOutline(curve.getSpacedPoints(sections).map(({ x, z }) => [x, z]), width);
}

const northBridge = deckOutline([[-111, -130], [-100, -133], [-91, -133.7], [-81, -139]], 8.4);
const courtyardStairs = { x: -91, z: -62, width: 4.7, run: 10.5 };
const theatrePromenade = deckOutline([[-72, -129], [-68, -122], [-62, -113], [-56, -103],
  [-59, -94], [-61, -81], [-57, -68], [-48, -56], [-32, -48], [-19, -37]], 6.1);
const officeTerrace = deckOutline([[-98, -123], [-89, -110], [-83, -95], [-83, -81],
  [-86, -72], [-91, -65], [courtyardStairs.x, courtyardStairs.z]], courtyardStairs.width);
const linkPiers = [
  [-102.5, -134.2, 1.15], [-94, -136.3, 1.1], [-66.5, -118, 0.9],
  [-59.7, -104.5, 0.96], [-49, -59.5, 0.75], [-84, -93, 0.74],
  [-86, -76, 0.74], [-89.4, -66, 0.74],
] as const;

function galleryGlass(glass: SceneMesh, color: number, ring: readonly Point[], bottom: number, top: number): void {
  const vertices: number[] = [];
  for (const { edge, start: at } of edgeSections(ring, Infinity)) {
    if ((edge + 1) % (ring.length / 2) === 0) continue;
    face(vertices, at(0, bottom, 0.04), at(1, bottom, 0.04), at(1, top, 0.04), at(0, top, 0.04));
  }
  panels(glass, color, vertices);
}

function withGalleryGlass(model: SceneMesh, glass: SceneMesh) {
  const group = model.build();
  const glazing = glass.build();
  for (const mesh of glazing.children) {
    if (mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial) {
      mesh.material.transparent = true;
      mesh.material.opacity = 0.37;
      mesh.material.depthWrite = false;
      mesh.material.side = DoubleSide;
    }
  }
  group.add(glazing);
  return group;
}

function guardedDeck(model: SceneMesh, glass: SceneMesh, outline: readonly Point[], level: number,
  fascia: number): void {
  slab(model, [outline], 0x536572, level - fascia, level);
  roof(model, [outline], 0xa5aaa5, () => level + 0.018);
  galleryGlass(glass, 0x95bdc6, outline, level + 0.12, level + 1.31);
  for (const { edge, start: at } of edgeSections(outline, 2.7)) {
    if ((edge + 1) % (outline.length / 2) === 0) continue;
    beam(model, paleMetal, at(0, level + 0.12, 0.07), at(1, level + 0.12, 0.07), 0.1, 0.16);
    beam(model, paleMetal, at(0, level + 1.31, 0.07), at(1, level + 1.31, 0.07), 0.13, 0.12);
    beam(model, aluminium, at(0.5, level, 0.07), at(0.5, level + 1.31, 0.07), 0.11, 0.11);
  }
}

function buildQiantanConnections(model: SceneMesh, glass: SceneMesh): void {
  // The north entrance is under two glazed levels and an open roof walk.
  for (const level of [plazaLevel, 11.15]) slab(model, [northBridge], 0x475663, level - 0.82, level);
  guardedDeck(model, glass, northBridge, retailTerrace, 0.69);
  galleryGlass(glass, 0x82afc5, northBridge, plazaLevel, retailTerrace - 0.69);
  for (const { edge, start: at } of edgeSections(northBridge, 1.75)) {
    if ((edge + 1) % (northBridge.length / 2) === 0) continue;
    beam(model, 0x758a91, at(0.5, plazaLevel - 0.08, 0.15), at(0.5, retailTerrace, 0.15), 0.18, 0.18);
    for (const y of [plazaLevel, 8.05, 11.15, 13.9, retailTerrace - 0.66]) {
      beam(model, 0x829398, at(0, y, 0.15), at(1, y, 0.15), 0.12, 0.14);
    }
  }
  // The theatre entrance bridge and the returns along both inner facades are open air.
  for (const ring of [theatrePromenade, officeTerrace]) {
    guardedDeck(model, glass, ring, plazaLevel, 0.76);
  }
  const { x, z, width, run } = courtyardStairs;
  const steps = 31, tread = run / steps;
  for (let i = 0; i < steps; i++) {
    const y = plazaLevel * (steps - i) / steps;
    model.box(limestone, [x, y / 2, z + (i + 0.5) * tread], [width, y, tread + 0.01]);
  }
  for (const side of [-1, 1]) {
    const edge = x + side * (width / 2 - 0.14);
    beam(model, paleMetal, [edge, plazaLevel + 1.05, z], [edge, 1.05, z + run], 0.11, 0.11);
    for (let i = 0; i < 5; i++) {
      const height = plazaLevel * (1 - i / 4);
      beam(model, paleMetal, [edge, height, z + run * i / 4], [edge, height + 1.06, z + run * i / 4], 0.09, 0.09);
    }
  }
  for (const [x, z, radius] of linkPiers) {
    model.add(0x838e90, new CylinderGeometry(radius, radius, plazaLevel - 0.45, 12).translate(x, 2.6, z));
  }
}

function glazedGallery(model: SceneMesh, ring: readonly Point[], base: number, top: number): void {
  slab(model, [ring], qiantan31Glass, base, top);
  for (const { start: at } of edgeSections(ring, 3)) {
    beam(model, paleMetal, at(0.5, base, 0.18), at(0.5, top, 0.18), 0.23, 0.19);
    beam(model, paleMetal, at(0, top - 0.1, 0.16), at(1, top - 0.1, 0.16), 0.24, 0.38);
  }
}

function plazaShops(model: SceneMesh, ring: readonly Point[], top: number): void {
  slab(model, [ring], 0x495b62, -0.6, plazaLevel - 0.18);
  slab(model, [ring], qiantan31Glass, plazaLevel - 0.18, top);
  const shopfronts: number[] = [];
  const windows: number[] = [];
  const floors = [plazaLevel, 11.15, top].filter(y => y <= top);
  for (const { start: at, bay, length } of edgeSections(ring, 2.8)) {
    if (length < 0.35) continue;
    face(shopfronts, at(1, 0.14, 0.13), at(0, 0.14, 0.13), at(0, 3.85, 0.13), at(1, 3.85, 0.13));
    beam(model, 0xa8b9b9, at(0.03, 0.1, 0.23), at(0.03, top, 0.23), 0.14, 0.14);
    beam(model, 0x899e9e, at(0, 4.25, 0.66), at(1, 4.25, 0.66), 1.33, 0.28);
    for (const y of floors) {
      beam(model, 0x60747d, at(0, y - 0.22, 0.18), at(1, y - 0.22, 0.18), 0.25, 0.57);
      if (y > plazaLevel && bay % 3 !== 1) {
        face(windows, at(0.92, y - 3.28, 0.135), at(0.08, y - 3.28, 0.135),
          at(0.08, y - 0.76, 0.135), at(0.92, y - 0.76, 0.135));
      }
    }
  }
  panels(model, 0x687167, shopfronts);
  panels(model, 0x789299, windows);
}

function createTheatre() {
  const model = new SceneMesh();
  const glass = new SceneMesh();
  slab(model, [theatrePlaza], 0xa9a69c, -0.65, 0.12);
  for (const [color, width, path] of [
    [0xbdb8ac, 1.5, [[-100, -147], [-99, -126], [-89, -114], [-80, -98], [-74, -78], [-75, -61], [-62, -47]]],
    [0x938d80, 0.28, [[-102, -149], [-101, -126], [-91, -113], [-82, -95], [-76, -76], [-77, -60], [-67, -47]]],
    [0xb8a679, 0.36, [[-93, -149], [-95, -128], [-86, -113], [-77, -95], [-72, -79], [-71, -61], [-59, -48]]],
    [0xb8a679, 0.32, [[-98, -120], [-82, -119], [-65, -116], [-51, -113]]],
  ] as const) {
    roof(model, [ribbonOutline(path, width)], color, () => 0.134);
  }
  const lawn = ellipse(-1, -150, 22.5, 24.8, 0.31);
  const lawnWalk = ellipse(-1, -150, 27, 30, 0.31);
  slab(model, [lawnWalk], 0xc1bbae, -0.5, 0.12);
  slab(model, [lawn], 0x778957, -0.45, 0.17);
  slab(model, [theatreArcade], 0xa09682, -0.6, plazaLevel);
  slab(model, [theatreLobby], 0x667580, 5.1, 5.4);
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
  for (const [i, { start: at }] of edgeSections(theatreArcade, 3.2).entries()) {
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
  plazaShops(model, officePodium, retailTerrace);
  roof(model, [officePodium], 0xa2a698, () => retailTerrace + 0.02);
  plazaShops(model, southGallery, 11.15);
  roof(model, [southGallery], 0x868f86, () => 11.17);
  plazaShops(model, hotelPodium, 12.4);
  roof(model, [hotelPodium, hotelTower], 0x778266, () => 12.44);
  glazedTower(model, hotelTower, 17, hotelHeight, false);
  buildQiantanConnections(model, glass);
  for (const [x, z, a, b] of [[-76, -50, 9, 4.8], [-68, -66, 6.7, 3.2],
    [-108, -137, 4.1, 2.4], [-40, -157, 6.4, 3.1], [27, -133, 5.6, 3.1]] as const) {
    slab(model, [ellipse(x, z, a, b, -0.3)], 0x778951, 0.13, 0.38);
    for (const offset of [-0.4, 0.34]) {
      const treeX = x + offset * a;
      model.box(wood, [treeX, 1.65, z], [0.22, 3.3, 0.22]);
      for (const [dx, y, dz, size, color] of [[-0.62, 4, 0, 1.18, 0x788e56], [0.55, 4.4, -0.3, 1.22, 0x6e8452],
        [0.05, 5.22, 0.43, 1.1, 0x799057]] as const) {
        model.add(color, new SphereGeometry(size, 8, 5).translate(treeX + dx, y, z + dz));
      }
    }
  }
  slab(model, [ellipse(-76.3, -83.1, 2.8, 2.1, -0.3)], 0x778951, 0.13, 0.38);
  for (const offset of [-1.25, 0, 1.25]) {
    model.add(0x71854f, new SphereGeometry(0.95, 9, 6).scale(1, 0.63, 0.95).translate(-76.3 + offset, 0.67, -83.1));
  }
  return withGalleryGlass(model, glass);
}

const retailRoundPavilion = ellipse(-1, -30, 9.7, 8.7, 0.16);
const retailDrumTop = 20.1;
const retailCanopy = [[-19.5, -10.8], [21.4, -13.8], [23.8, -3.8], [19.4, 1.8],
  [-16.2, 4.45], [-20.5, 0.1]] as const;

function retailRoofFrame(model: SceneMesh): void {
  const frame = 0x424f58;
  const ridge = ([x, z]: Point): Point3 => [x, 19.85 - 0.0017 * (x + 4) ** 2 - z * 0.018, z];
  for (let i = 0; i < retailCanopy.length; i++) {
    beam(model, frame, ridge(retailCanopy[i]!), ridge(retailCanopy[(i + 1) % retailCanopy.length]!), 0.32, 0.49);
  }
  const mix = (a: Point, b: Point, f: number): Point => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  // The street-facing shade is a curved, projecting steel grille with air below it.
  for (const fraction of [0.11, 0.31, 0.5, 0.69, 0.88]) {
    const post = mix(retailCanopy[0], retailCanopy[1], fraction);
    beam(model, paleMetal, [post[0], retailTerrace, post[1]], ridge(post), 0.25, 0.25);
  }
  for (let i = 0; i <= 24; i++) {
    const rear = mix(retailCanopy[0], retailCanopy[1], i / 24);
    const front = mix(retailCanopy[4], retailCanopy[3], i / 24);
    beam(model, frame, ridge(rear), ridge(front), 0.21, 0.24);
    if (i > 0) {
      const previousRear = mix(retailCanopy[0], retailCanopy[1], (i - 1) / 24);
      const previousFront = mix(retailCanopy[4], retailCanopy[3], (i - 1) / 24);
      for (const fraction of [0.22, 0.49, 0.75, 1]) {
        beam(model, frame, ridge(mix(previousRear, previousFront, fraction)),
          ridge(mix(rear, front, fraction)), 0.21, 0.22);
      }
    }
  }
}

function createQiantanRetail({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const retail = roundCorners(rings[0]!, 2.1);
  plazaShops(model, retail, retailTerrace);
  roof(model, [retail], 0x989f93, () => retailTerrace + 0.022);
  const garden = roundCorners([[-11.5, -12], [13, -11], [15.5, -19], [11, -29], [-8, -29]], 2.1);
  slab(model, [garden], 0x728051, retailTerrace, retailTerrace + 0.16);
  slab(model, [retailRoundPavilion], 0x725949, retailTerrace, retailDrumTop);
  roof(model, [retailRoundPavilion], 0xa98165, () => retailDrumTop + 0.02);
  for (const { start: at } of edgeSections(retailRoundPavilion, 1.13)) {
    beam(model, 0xb99579, at(0, retailDrumTop - 0.04, 0.13), at(1, retailDrumTop - 0.04, 0.13), 0.27, 0.26);
    beam(model, 0xb99579, at(0.5, retailTerrace, 0.18), at(0.5, retailDrumTop, 0.18), 0.17, 0.27);
  }
  retailRoofFrame(model);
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

const centreRoof = 22.1;
const centreBridge = deckOutline([[-55, -47], [-38, -47.5], [-14, -46], [12, -46], [35, -49], [50, -48]], 6.4);
const centreBridgeLevel = 11.2;
const centrePiers: readonly Point[] = [[-30, -47], [27, -48]];
const centrePassagePiers: readonly Point[] = [[-5.3, -4.4], [-5.3, -23], [5.3, -4.4], [5.3, -23]];
const centreAtrium: readonly Point[] = Array.from({ length: 48 }, (_, i): Point => {
  const angle = i * 2 * Math.PI / 48;
  return [24 + 12.7 * Math.cos(angle), -18.6 + 11.8 * Math.sin(angle)];
});
const centreAtriumCollar = centreAtrium.map(([x, z]): Point =>
  [24 + (x - 24) * 1.075, -18.6 + (z + 18.6) * 1.075]);
const centreRoofPavilion = roundCorners(rectangularRing(4.5, -31.5, 8, 7), 3.4);
const centreEntrances = [
  { x: -94.5, width: 27, depth: -12, pierDepth: 1.06, hotel: true,
    canopy: roundCorners(rectangularRing(-94.5, -5.75, 27, 13.5), 2) },
  { x: 77, width: 30, depth: -10.7, pierDepth: 0.69, hotel: false,
    canopy: roundCorners(rectangularRing(77, -5.6, 30, 10.85), 1.7) },
];

function centreTerrace(footprint: LandmarkFootprint): Point[] {
  // Cut back the long north edge between the two towers for the open bridge court.
  const court: Point[] = [[-38, -59.03], [-32, -48.8], [-24, -43.8], [-13, -41.5],
    [5, -41], [20, -42], [32, -46], [42, -59.48]];
  const ring = positiveRing(footprint.rings[0]!);
  return ring.flatMap((point, i) => {
    const next = ring[(i + 1) % ring.length]!;
    return point[0] < -38 && next[0] > 42 && point[1] < -55 && next[1] < -55 ? [point, ...court] : [point];
  });
}

function centrePodiumVolumes(footprint: LandmarkFootprint) {
  const terrace = centreTerrace(footprint);
  const glazedOutline = terrace.map(([x, z]): Point => [x * 0.988, -29 + (z + 29) * 0.947]);
  const hotelFront: Point[] = [[-132, -53], [-128, -57], [-39, -57], [-37, -46],
    [-8, -41], [-8, -6], [-81, -6], [-81, -12], [-108, -12], [-108, -6], [-131, -6]];
  const officeFront: Point[] = [[8, -39], [39, -44], [45, -57.5], [96, -56], [98, -49],
    [124, -47], [131, -5.4], [92, -5.4], [92, -10.7], [62, -10.7], [62, -5.4], [8, -5.4]];
  return {
    terrace,
    glazing: { rings: [glazedOutline, centreAtrium], base: 6.65, roof: centreRoof - 0.72 },
    plinths: [{ rings: [hotelFront], base: -0.4, roof: 6.65 },
      { rings: [officeFront, centreAtrium], base: -0.4, roof: 6.65 }],
    deck: { rings: [terrace, centreAtrium], base: centreRoof - 0.72, roof: centreRoof },
  };
}

function centreEntryPiers({ x, width, depth }: typeof centreEntrances[number]): Point[] {
  return [[x - width / 2 + 2.1, depth + 4.1], [x + width / 2 - 2.1, depth + 4.1]];
}

function centreEntrance(model: SceneMesh, entry: typeof centreEntrances[number]): void {
  const { canopy, x, width, depth, pierDepth, hotel } = entry;
  const trim = hotel ? 0x82715f : 0xabb5b8;
  slab(model, [canopy], aluminium, 5.42, 5.85);
  for (const [px, z] of centreEntryPiers(entry)) {
    model.box(trim, [px, 2.72, z], [0.68, 5.44, pierDepth]);
  }
  model.box(tintedGlass, [x, 2.55, depth + 0.12], [width - 1.4, 5, 0.12]);
  model.box(trim, [x, 4.65, depth + 0.21], [width - 1, 0.23, 0.26]);
  for (const offset of [-width * 0.38, -4.25, -1.36, 1.36, 4.25, width * 0.38]) {
    model.box(trim, [x + offset, 2.6, depth + 0.23], [0.16, 5.15, 0.19]);
  }
  for (const side of [-1, 1]) {
    model.box(hotel ? 0x9d9282 : 0xaab0ac, [x + side * (width / 2 - 0.9), 2.7, depth + 0.35], [1.55, 5.4, 0.7]);
  }
}

function centreRoofGarden(model: SceneMesh): void {
  const lawn = [[-125, -13], [-121, -31], [-100, -35], [-91, -30], [-84, -19],
    [-92, -12], [-108, -9]] as const;
  const raisedBeds: readonly (readonly Point[])[] = [
    [[-128, -6.8], [-114, -5.4], [-87, -6.3], [-71, -8], [-41, -7.3], [-22, -4.4],
      [8, -4.5], [12, -2.2], [-127, -2.2]],
    [[-77, -25], [-53, -23], [-45, -19], [-50, -16], [-75, -19], [-85, -24]],
    [[-48, -30], [-33, -29], [-19, -23], [-24, -19], [-42, -24]],
    [[43, -5], [52, -7.1], [67, -6.2], [92, -2.2], [43, -2.3]],
    [[99, -12], [110, -17], [124, -14], [128, -7], [119, -4], [101, -6]],
  ];
  slab(model, [roundCorners(lawn, 3)], 0x789a4b, centreRoof - 0.02, centreRoof + 0.19);
  for (const outline of raisedBeds) {
    const bed = roundCorners(outline, 1.8);
    slab(model, [bed], 0xaca999, centreRoof, centreRoof + 0.28);
    roof(model, [bed], planted, () => centreRoof + 0.29);
  }
  const terracePaving = roundCorners([[-91, -24], [-78, -35], [-52, -34], [-43, -29],
    [-49, -24], [-71, -20], [-86, -19]], 2);
  roof(model, [terracePaving], 0xb39d83, () => centreRoof + 0.025);
  for (const [x, z, radius] of [[-116, -5, 1.05], [-96, -5, 1.25], [-63, -7, 1.2],
    [-44, -6, 1], [-28, -5, 1.25], [52, -5.5, 0.9], [112, -10, 1.25]] as const) {
    model.box(wood, [x, centreRoof + 1.1, z], [0.16, 1.8, 0.16]);
    model.add(planted, new SphereGeometry(radius, 8, 5).scale(1, 0.82, 0.75)
      .translate(x, centreRoof + 2.05, z));
  }
  slab(model, [centreRoofPavilion], 0xa9b1aa, centreRoof, centreRoof + 3.35);
  roof(model, [centreRoofPavilion.map(([x, z]): Point => [4.5 + (x - 4.5) * 0.86, -31.5 + (z + 31.5) * 0.86])],
    0x789a4b, () => centreRoof + 3.37);
}

function createCentrePodium(footprint: LandmarkFootprint) {
  const model = new SceneMesh();
  const glass = new SceneMesh();
  const { terrace, glazing, plinths, deck } = centrePodiumVolumes(footprint);
  const metal = 0xc5cecc;
  const frontGlass = 0x526b75;
  for (const [i, plinth] of plinths.entries()) {
    slab(model, plinth.rings, i === 0 ? 0x837d72 : 0x6a777a, plinth.base, plinth.roof);
    for (const { start: at, length } of edgeSections(plinth.rings[0]!, 3.45)) {
      if (length < 4 || at(0.5, 0, 0)[1] < -35) continue;
      const panes: number[] = [];
      face(panes, at(0.935, 0.25, 0.045), at(0.065, 0.25, 0.045),
        at(0.065, 5.16, 0.045), at(0.935, 5.16, 0.045));
      panels(model, frontGlass, panes);
    }
  }
  slab(model, glazing.rings, frontGlass, glazing.base, glazing.roof);
  const lighterPanes: number[] = [], darkerPanes: number[] = [];
  for (const { start: at, length, bay } of edgeSections(glazing.rings[0]!, 2.37)) {
    if (length < 2.5) continue;
    for (const [floor, bottom] of [7.4, 12.1, 16.83].entries()) {
      const panes = (bay + 2 * floor) % 5 < 2 ? lighterPanes : darkerPanes;
      face(panes, at(0.965, bottom, 0.025), at(0.035, bottom, 0.025),
        at(0.035, bottom + 3.95, 0.025), at(0.965, bottom + 3.95, 0.025));
    }
  }
  panels(model, 0x627f88, lighterPanes);
  panels(model, 0x45626d, darkerPanes);
  slab(model, deck.rings, metal, deck.base, deck.roof);
  roof(model, deck.rings, 0xbfc0b1, () => centreRoof + 0.012);
  for (const { start: at, bay, count, length } of edgeSections(terrace, 2.55)) {
    const [x, , z] = at(0.5, 0, 0);
    if (length < 2.5) continue;
    const sway = z > -4 ? 0.52 * Math.sin(x * 0.095) : 0.19;
    let lower = at(0.5, 6.62, -0.03);
    for (let step = 1; step <= 5; step++) {
      const t = step / 5, curve = Math.sin(t * Math.PI);
      const next = at(0.5 + sway * curve, 6.62 + (deck.base - 6.5) * t, 0.17 * curve - 0.03);
      beam(model, metal, lower, next, 0.57, 0.25);
      lower = next;
    }
    beam(model, 0x93a4a5, at(0, 6.62, -0.06), at(1, 6.62, -0.06), 0.42, 0.38);
    beam(model, metal, at(0, centreRoof + 1.03, -0.36), at(1, centreRoof + 1.03, -0.36), 0.08, 0.11);
    if (bay % 2 === 0 || bay === count - 1) {
      beam(model, metal, at(0.5, centreRoof, -0.36),
        at(0.5, centreRoof + 1.04, -0.36), 0.08, 0.085);
    }
  }
  // The elliptical opening looks down into a lined atrium. Its raised rim is not a roof cap.
  slab(model, [centreAtriumCollar, centreAtrium], metal, centreRoof, centreRoof + 0.85);
  for (const { start: at } of edgeSections(centreAtrium, Infinity)) {
    beam(model, metal, at(0, centreRoof + 0.85, -0.03), at(1, centreRoof + 0.85, -0.03), 0.16, 0.16);
    beam(model, metal, at(0, 1.15, 0.045), at(0, centreRoof + 0.8, 0.045), 0.23, 0.23);
    for (const y of [6.58, 13.1, 19.45]) {
      beam(model, 0x859c9e, at(0, y, 0.08), at(1, y, 0.08), 0.21, 0.24);
    }
  }
  roof(model, [centreAtrium], 0x9b9c91, () => 0.065);
  centreRoofGarden(model);
  guardedDeck(model, glass, centreBridge, centreBridgeLevel, 0.67);
  for (const [x, z] of centrePiers) {
    const height = centreBridgeLevel - 0.58;
    model.box(0xa5adab, [x, height / 2, z], [1.35, height, 1.35]);
  }
  for (const entry of centreEntrances) centreEntrance(model, entry);
  const forecourt = rectangularRing(0, -2.15, 258, 4.8);
  const passage = rectangularRing(0, -30.5, 16, 60);
  roof(model, [forecourt], 0xa6a69a, () => 0.055);
  roof(model, [passage], 0xb6b4a8, () => 0.067);
  for (const [x, z] of centrePassagePiers) {
    model.box(metal, [x, 3.34, z], [0.82, 6.68, 0.82]);
  }
  return withGalleryGlass(model, glass);
}

export function qiantanComplexPrisms(id: string, footprint: LandmarkFootprint):
readonly { rings: Rings; base: number; roof: number }[] | undefined {
  if (id === 'qiantan-centre-podium') {
    const { glazing, plinths, deck } = centrePodiumVolumes(footprint);
    return [...plinths, glazing, deck,
      { rings: [centreAtriumCollar, centreAtrium], base: centreRoof, roof: centreRoof + 0.85 },
      { rings: [centreBridge], base: centreBridgeLevel - 0.67, roof: centreBridgeLevel + 1.31 },
      { rings: [centreRoofPavilion], base: centreRoof, roof: centreRoof + 3.37 },
      ...centreEntrances.flatMap(entry => [
        { rings: [entry.canopy], base: 5.42, roof: 5.85 },
        ...centreEntryPiers(entry).map(([x, z]) => ({
          rings: [rectangularRing(x, z, 0.68, entry.pierDepth)], base: 0, roof: 5.44,
        })),
      ]),
      ...centrePiers.map(([x, z]) => ({ rings: [rectangularRing(x, z, 1.35, 1.35)],
        base: 0, roof: centreBridgeLevel - 0.58 })),
      ...centrePassagePiers.map(([x, z]) => ({
        rings: [rectangularRing(x, z, 0.82, 0.82)], base: 0, roof: 6.68,
      })),
    ];
  }
  if (id === 'qiantan-nyu') {
    return campusVolumes.map(({ outline, base, top }) => ({ rings: [campusRing(outline)], base: Math.max(0, base), roof: top }));
  }
  if (id === 'qiantan-31-theatre') {
    const { x, z, width, run } = courtyardStairs;
    return [
      { rings: [theatreArcade], base: 0, roof: 5.1 },
      { rings: [theatreLobby], base: 5.1, roof: 23 },
      { rings: [theatreHall], base: 23, roof: theatreCrown },
      { rings: [hotelPodium], base: 0, roof: 12.4 },
      { rings: [hotelTower], base: 12.4, roof: hotelHeight },
      { rings: [officePodium], base: 0, roof: retailTerrace },
      { rings: [southGallery], base: 0, roof: 11.15 },
      { rings: [northBridge], base: plazaLevel - 0.82, roof: retailTerrace + 1.31 },
      ...[theatrePromenade, officeTerrace].map(ring => ({
        rings: [ring], base: plazaLevel - 0.76, roof: plazaLevel + 1.31,
      })),
      ...linkPiers.map(([x, z, radius]) => ({
        rings: [rectangularRing(x, z, radius * 1.65, radius * 1.65)], base: 0, roof: plazaLevel - 0.45,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        rings: [rectangularRing(x, z + (i + 0.5) * run / 5, width, run / 5)],
        base: 0, roof: plazaLevel * (1 - i / 5),
      })),
    ];
  }
  if (id === 'qiantan-31-retail') {
    return [
      { rings: [roundCorners(footprint.rings[0]!, 2.1)], base: 0, roof: retailTerrace },
      { rings: [retailRoundPavilion], base: retailTerrace, roof: retailDrumTop },
      { rings: [retailCanopy], base: 18.35, roof: 20.35 },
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
  'qiantan-centre-podium': createCentrePodium,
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
} satisfies Record<Exclude<keyof typeof qiantanLandmarks,
  'qiantan-nyu' | 'qiantan-31-theatre' | 'qiantan-31-retail' | 'qiantan-centre-podium'>, number>;
