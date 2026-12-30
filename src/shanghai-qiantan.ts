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
    const count = Math.ceil(length / spacing);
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

export const qiantanLandmarks = {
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
} satisfies Record<keyof typeof qiantanLandmarks, number>;
