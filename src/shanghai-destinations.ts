import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, ShapeGeometry,
} from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';
import type { LandmarkFootprint } from './shanghai-landmarks';

const silver = 0xc5cdcb;
const white = 0xe3e5d9;
const concrete = 0x9e9f97;
const darkGlass = 0x445a61;
const blueGlass = 0x648997;
const poolBlue = 0x479aa8;

type Point3 = readonly [x: number, y: number, z: number];

function bounds(ring: readonly Point[]) {
  const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
  const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...zs), south = Math.max(...zs);
  return { x: (west + east) / 2, z: (north + south) / 2, width: east - west, depth: south - north };
}

function slab(mesh: SceneMesh, color: number, rings: Rings, bottom: number, top: number) {
  mesh.add(color, new ExtrudeGeometry(polygonShape(rings), { depth: top - bottom, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, bottom, 0));
}

function surface(rings: Rings, height: (x: number, z: number) => number, underside = false) {
  const geometry = new ShapeGeometry(polygonShape(rings)).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    position.setY(index, height(position.getX(index), position.getZ(index)));
  }
  if (underside) {
    const index = geometry.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i);
      index.setX(i, index.getX(i + 2));
      index.setX(i + 2, first);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

function panels(mesh: SceneMesh, color: number, vertices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  // Match the attributes of the primitive geometries in the same material batch.
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  geometry.computeVertexNormals();
  mesh.add(color, geometry);
}

function shellBand(mesh: SceneMesh, color: number, outside: readonly Point3[], inside: readonly Point3[]) {
  const vertices: number[] = [];
  for (let i = 0; i < outside.length; i++) {
    const j = (i + 1) % outside.length;
    vertices.push(...outside[i]!, ...inside[j]!, ...outside[j]!, ...outside[i]!, ...inside[i]!, ...inside[j]!);
  }
  panels(mesh, color, vertices);
}

function beam(mesh: SceneMesh, color: number, a: Point3, b: Point3, width: number, height: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  mesh.add(color, new BoxGeometry(Math.hypot(dx, dy, dz), height, width)
    .rotateZ(Math.atan2(dy, Math.hypot(dx, dz))).rotateY(Math.atan2(-dz, dx))
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
}

function normalizedRing(ring: readonly Point[]): readonly Point[] {
  const area = ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!;
    return sum + x * v - u * z;
  }, 0);
  return area >= 0 ? ring : [...ring].reverse();
}

function createSilverArena({ rings }: LandmarkFootprint, longPool: boolean) {
  const model = new SceneMesh();
  const outer = normalizedRing(rings[0]!);
  const { x, z, width, depth } = bounds(outer);
  // The major arches run across the hall. Keep their curved ends visible from the river.
  const profile = (u: number) => Math.sqrt(Math.max(0, 1 - (2 * (u - x) / width) ** 2));
  const sections = longPool ? 12 : 10;
  const eave = longPool ? 6 : 9;
  const rise = longPool ? 24 : 34;
  const perimeter = outer.flatMap((a, index) => {
    const b = outer[(index + 1) % outer.length]!;
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7);
    return Array.from({ length: count }, (_, i): Point => [
      a[0] + (b[0] - a[0]) * i / count, a[1] + (b[1] - a[1]) * i / count,
    ]);
  });
  const contour = (scale: number, lift: number): Point3[] => perimeter.map(([u, v]) =>
    [x + (u - x) * scale, lift + rise * profile(u), z + (v - z) * scale]);
  slab(model, concrete, rings, -0.25, eave);
  shellBand(model, darkGlass, perimeter.map(([u, v]) => [u, eave, v]), contour(1, eave));
  shellBand(model, silver, contour(1, eave), contour(1.015, eave + 1.8));
  const split = (edge: number) => {
    const intersections: number[] = [];
    for (let i = 0; i < outer.length; i++) {
      const [ax, az] = outer[i]!, [bx, bz] = outer[(i + 1) % outer.length]!;
      if ((edge < az) === (edge < bz)) continue;
      intersections.push(ax + (bx - ax) * (edge - az) / (bz - az));
    }
    return [Math.min(...intersections), Math.max(...intersections)] as const;
  };
  const ribs: number[] = [], roofPanels: number[] = [];
  const roofPoint = (u: number, v: number): Point3 =>
    [x + (u - x) * 1.015, eave + 1.8 + rise * profile(u), z + (v - z) * 1.015];
  // Rectangles between successive cross-sections sample a continuous roof instead of one large flat face.
  for (let i = 0; i < sections; i++) {
    for (let strip = 0; strip < 4; strip++) {
      const along = i + strip / 4;
      const near = z - depth / 2 + 0.04 + (depth - 0.08) * along / sections;
      const far = z - depth / 2 + 0.04 + (depth - 0.08) * (along + 0.25) / sections;
      const [left, right] = split(near), [endLeft, endRight] = split(far);
      const strips = 24;
      for (let k = 0; k < strips; k++) {
        const t = k / strips, next = (k + 1) / strips;
        const at = (a: number, b: number, value: number) => a + (b - a) * value;
        const a = roofPoint(at(left, right, t), near), b = roofPoint(at(left, right, next), near);
        const c = roofPoint(at(endLeft, endRight, next), far), d = roofPoint(at(endLeft, endRight, t), far);
        (strip === 0 ? ribs : roofPanels).push(...a, ...c, ...b, ...a, ...d, ...c);
      }
    }
  }
  panels(model, silver, ribs);
  panels(model, white, roofPanels);
  for (let i = 1; i < sections; i++) {
    const v = z - depth / 2 + depth * i / sections;
    const [left, right] = split(v);
    const at = (k: number): Point3 => {
      const u = left + (right - left) * k / 20;
      return [u, eave + 2.8 + rise * profile(u), v];
    };
    for (let k = 0; k < 20; k++) beam(model, silver, at(k), at(k + 1), 1.2, 0.85);
  }
  if (!longPool) {
    for (const [u, v] of perimeter.filter((_, i) => i % 2 === 0)) {
      const top = eave + 1.8 + rise * profile(u);
      const lower: Point3 = [x + (u - x) * 1.025, eave + 1, z + (v - z) * 1.025];
      const upper: Point3 = [x + (u - x) * 1.018, top, z + (v - z) * 1.018];
      beam(model, white, lower, upper, 1.55, 1.8);
    }
  }
  return model.build();
}

function createDivingPool({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const outer = rings[0]!;
  const { x, z } = bounds(outer);
  slab(model, concrete, rings, -0.2, 3);
  const top = (u: number, v: number) => 8 + 12 * Math.max(0, 1 - Math.abs(v - z) / 67) + (u - x) * 0.07;
  const perimeter = normalizedRing(outer);
  shellBand(model, blueGlass, perimeter.map(([u, v]) => [u, 3, v]),
    perimeter.map(([u, v]) => [u, top(u, v) - 1, v]));
  model.add(white, surface(rings, top));
  const poolYaw = -0.08;
  for (const [offset, length, width] of [[-21, 49, 22], [-42, 23, 17]] as const) {
    model.add(concrete, new BoxGeometry(width + 4, 0.8, length + 4).rotateY(poolYaw)
      .translate(x + offset, 0.38, z + 2));
    model.add(poolBlue, new BoxGeometry(width, 0.15, length).rotateY(poolYaw)
      .translate(x + offset, 0.84, z + 2));
  }
  model.box(white, [x - 49, 3.7, z - 3], [2.5, 7.4, 3]);
  model.box(white, [x - 46, 7.1, z - 3], [7.5, 0.9, 3]);
  return model.build();
}

function createHongqiaoStation({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z, width, depth } = bounds(rings[0]!);
  slab(model, concrete, rings, -0.25, 7);
  slab(model, darkGlass, rings, 7, 22);
  const roof = (u: number, v: number) => 26 + 11 * Math.max(0, 1 - ((v - z) / (depth / 2)) ** 2) + 2 * Math.cos((u - x) / width * Math.PI);
  const outside = normalizedRing(rings[0]!);
  shellBand(model, silver, outside.map(([u, v]) => [u, 22, v]), outside.map(([u, v]) => [u, roof(u, v), v]));
  // The long parallel roof seams follow the concourse across the platforms.
  for (let i = 0; i < 26; i++) {
    const near = z + (i / 26 - 0.5) * (depth - 1);
    const far = near + (depth - 1) / 26;
    const halfWidth = i < 5 || i > 18 ? 184 : 187;
    const panel: Rings = [[[x - halfWidth, near], [x + halfWidth, near], [x + halfWidth, far], [x - halfWidth, far]]];
    model.add(i % 5 === 3 ? 0x90aeb3 : white, surface(panel, roof));
  }
  model.add(silver, surface(rings, (u, v) => roof(u, v) - 1.1));
  for (let bay = -11; bay <= 11; bay++) {
    for (const side of [-1, 1]) {
      model.box(silver, [x + bay * 16, 14.5, z + side * (depth / 2 - 0.1)], [1.05, 15, 1.2]);
    }
  }
  return model.build();
}

function canopySpan(ring: readonly Point[], x: number) {
  const intersections: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [a, near] = ring[i]!;
    const [b, far] = ring[(i + 1) % ring.length]!;
    if ((a <= x && x < b) || (b <= x && x < a)) {
      intersections.push(near + (far - near) * (x - a) / (b - a));
    }
  }
  return [Math.min(...intersections), Math.max(...intersections)] as const;
}

function createStationCanopy({ rings }: LandmarkFootprint, side: 'north' | 'south') {
  const model = new SceneMesh();
  const outside = normalizedRing(rings[0]!);
  const roof = 11.2;
  const underside = roof - 0.85;
  model.add(0x657b84, surface(rings, () => roof));
  model.add(silver, surface(rings, () => underside, true));
  shellBand(model, silver, outside.map(([u, v]) => [u, underside, v]),
    outside.map(([u, v]) => [u, roof, v]));

  // The parallel roof ribs and column rows follow the mapped platforms.
  // Coordinates use the unmodified OSM anchor, shared with the trimmed roof outline.
  const platforms = [-142, -119, -98, -77, -55, -35, -13, 9, 32, 54, 75, 96, 117, 138, 159, 180];
  const columnRows = side === 'north' ? [-77, -123] : [69, 120];
  for (const u of platforms) {
    const [nearLeft, farLeft] = canopySpan(outside, u - 0.6);
    const [nearRight, farRight] = canopySpan(outside, u + 0.6);
    const near = Math.max(nearLeft, nearRight) + 0.8;
    const far = Math.min(farLeft, farRight) - 0.8;
    if (far <= near) continue;
    model.box(white, [u, roof + 0.05, (near + far) / 2], [1.2, 0.18, far - near]);
    for (const v of columnRows) {
      if (v > near + 0.6 && v < far - 0.6) {
        model.box(concrete, [u, underside / 2, v], [1.1, underside, 1.1]);
      }
    }
  }
  return model.build();
}

function createExhibitionCentre({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z, width, depth } = bounds(rings[0]!);
  slab(model, concrete, rings, -0.3, 9);
  slab(model, blueGlass, rings, 9, 21);
  slab(model, silver, rings, 21, 26);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Four lighter stepped roofs reveal the petals from above.
      for (let band = 0; band < 6; band++) {
        const far = Math.abs(band - 2.5) / 2.5;
        model.box(white, [x + sx * (width * 0.276), 27.5 + (1 - far) * 1.5,
          z + sz * depth * 0.268 + (band - 2.5) * 26], [252 - 63 * far, 2.4, 24.9]);
      }
      model.box(blueGlass, [x + sx * width * 0.276, 30, z + sz * depth * 0.268], [251, 0.35, 3.1]);
    }
  }
  model.add(blueGlass, new CylinderGeometry(66, 71, 8, 48).translate(x, 26, z));
  model.add(white, new CylinderGeometry(58, 67, 5, 48).translate(x, 31, z));
  model.add(0xb4c8c9, new CylinderGeometry(27, 49, 4, 32).translate(x, 35, z));
  for (let bay = -4; bay <= 4; bay++) {
    model.box(white, [x + bay * 8, 13, z + depth * 0.4], [1.5, 24, 2]);
  }
  model.box(silver, [x, 25.5, z + depth * 0.32], [77, 3.5, depth * 0.32]);
  return model.build();
}

function createCastle({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z } = bounds(rings[0]!);
  const cream = 0xe5cab1, pink = 0xd6a492, blue = 0x526b91, ivory = 0xf0d9bf, gold = 0xcfa663;
  slab(model, 0xb79990, rings, -0.2, 3);
  slab(model, pink, rings, 3, 13);
  function tower(u: number, v: number, base: number, eave: number, tip: number, radius: number) {
    model.add(pink, new CylinderGeometry(radius * 0.88, radius, eave - base, 10)
      .translate(x + u, (eave + base) / 2, z + v));
    model.add(ivory, new CylinderGeometry(radius * 1.06, radius * 1.03, 0.75, 10)
      .translate(x + u, eave - 0.5, z + v));
    const crown = eave + (tip - eave) * 0.46;
    model.add(blue, new CylinderGeometry(radius * 0.43, radius * 1.12, crown - eave, 12)
      .translate(x + u, (eave + crown) / 2, z + v));
    model.add(blue, new CylinderGeometry(0.28, radius * 0.43, tip - crown, 12)
      .translate(x + u, (crown + tip) / 2, z + v));
    model.add(gold, new CylinderGeometry(0.16, 0.38, 1.7, 8).translate(x + u, tip + 0.75, z + v));
    model.box(darkGlass, [x + u, eave - 3, z + v + radius * 0.89], [0.9, 2.25, 0.4]);
  }
  model.box(cream, [x - 2, 18, z - 3], [25, 19, 28]);
  model.box(pink, [x + 2, 30, z - 8], [14, 13, 15]);
  model.box(ivory, [x + 2, 36.4, z - 8], [15, 1.65, 16]);
  model.add(blue, new CylinderGeometry(1.65, 13.5, 12, 4).rotateY(Math.PI / 4).scale(1, 1, 1.13)
    .translate(x - 2, 31, z - 2));
  for (const specs of [
    [-16, 12, 3, 24, 34, 4.4], [16, 12, 3, 26, 39, 4.7], [-15, -10, 8, 31, 42, 4.7],
    [13, -12, 11, 33, 48, 4.2], [-5, -11, 20, 39, 53, 4.2], [2, -7, 28, 45, 59, 4.9],
    [-10, 8, 13, 26, 34, 2.9], [7, 7, 15, 30, 38, 3.3],
  ] as const) {
    const [u, v, base, eave, tip, radius] = specs;
    tower(u, v, base, eave, tip, radius);
  }
  model.box(cream, [x + 0.5, 7, z + 20], [18, 14, 6.5]);
  model.box(0x554a4d, [x + 0.5, 3, z + 23.3], [7.1, 6, 0.16]);
  model.add(0x554a4d, new CylinderGeometry(3.55, 3.55, 0.18, 16).rotateX(Math.PI / 2).translate(x + 0.5, 6, z + 23.3));
  return model.build();
}

function createTronHall({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  slab(model, concrete, rings, -0.2, 9);
  slab(model, darkGlass, rings, 9, 20);
  slab(model, 0x798c93, rings, 20, 22);
  return model.build();
}

function createTronCanopy({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z, depth } = bounds(rings[0]!);
  const roof = (u: number, v: number) => 14 + 11 * Math.cos((v - z) / depth * Math.PI) +
    2.8 * Math.sin((u - x) * 0.09);
  model.add(white, surface(rings, roof));
  const outer = normalizedRing(rings[0]!);
  shellBand(model, 0x84b7c4, outer.map(([u, v]) => [u, roof(u, v) - 1.4, v]),
    outer.map(([u, v]) => [u, roof(u, v), v]));
  model.add(silver, surface(rings, (u, v) => roof(u, v) - 1.4, true));
  for (const [u, v] of [[-21, -57], [-20, -12], [22, 2], [-21, 20], [7, 30]] as const) {
    beam(model, silver, [u + 3, -0.2, v + 7], [u, roof(u, v), v], 1.65, 1.65);
  }
  return model.build();
}

function createIndoorStadium({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const outer = normalizedRing(rings[0]!);
  const { x, z } = bounds(outer);
  const ring = (scale: number, y: number): Point3[] => outer.map(([u, v]) =>
    [x + (u - x) * scale, y, z + (v - z) * scale]);
  slab(model, concrete, rings, -0.3, 5);
  shellBand(model, blueGlass, ring(1, 5), ring(0.96, 20));
  shellBand(model, white, ring(0.96, 20), ring(1, 24));
  shellBand(model, silver, ring(1, 24), ring(0.62, 30));
  shellBand(model, white, ring(0.62, 30), ring(0.02, 32));
  model.add(silver, new CylinderGeometry(2, 2, 0.4, 20).translate(x, 32, z));
  return model.build();
}

function rayToRing(ring: readonly Point[], x: number, z: number, dx: number, dz: number): Point {
  let nearest = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const ux = bx - ax, uz = bz - az;
    const det = dx * uz - dz * ux;
    if (Math.abs(det) < 1e-6) continue;
    const t = ((ax - x) * uz - (az - z) * ux) / det;
    const along = ((ax - x) * dz - (az - z) * dx) / det;
    if (t > 0 && along >= -1e-6 && along <= 1.000001) nearest = Math.min(nearest, t);
  }
  if (!Number.isFinite(nearest)) throw new Error('Stadium contour does not surround the pitch.');
  return [x + dx * nearest, z + dz * nearest];
}

const stadiumStyles = {
  shanghai: { shade: white, facade: concrete, seats: 0x687d8a, height: 36, opening: 0.27, wave: 8 },
  pudong: { shade: silver, facade: 0xafb9b7, seats: 0x8c504a, height: 30, opening: 0.2, wave: 1.8 },
  hongkou: { shade: 0xbecbd0, facade: concrete, seats: 0x526c8a, height: 25, opening: 0.29, wave: 4 },
};

function createFootballStadium({ rings }: LandmarkFootprint, variant: keyof typeof stadiumStyles) {
  const model = new SceneMesh();
  const [outside, inside] = rings;
  if (!outside || !inside) throw new Error('Missing stadium or pitch boundary.');
  const { x, z, width, depth } = bounds(inside);
  const { shade, facade, seats, height, opening, wave } = stadiumStyles[variant];
  const samples = Array.from({ length: 88 }, (_, i) => {
    const angle = 2 * Math.PI * i / 88;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    return {
      ground: rayToRing(outside, x, z, dx, dz),
      pitch: rayToRing(inside, x, z, dx, dz), rise: Math.cos(2 * angle) * wave,
    };
  });
  const ring = (position: number, y: number, vary = 0): Point3[] => samples.map(({ ground, pitch, rise }) =>
    [pitch[0] + (ground[0] - pitch[0]) * position, y + rise * vary, pitch[1] + (ground[1] - pitch[1]) * position]);
  slab(model, facade, rings, -0.22, 5);
  shellBand(model, facade, ring(1, 5), ring(0.985, 10));
  shellBand(model, darkGlass, ring(0.985, 10), ring(0.985, 14));
  shellBand(model, facade, ring(0.985, 14), ring(0.98, height - 6, 0.75));
  const columns = ring(0.995, 6), supports = ring(0.987, height - 6, 0.75);
  for (let i = 0; i < samples.length; i += 2) beam(model, silver, columns[i]!, supports[i]!, 1.45, 1.45);
  shellBand(model, shade, ring(0.98, height - 6, 0.75), ring(1, height, 1));
  shellBand(model, shade, ring(1, height, 1), ring(opening, height - 3.4, 0.48));
  shellBand(model, silver, ring(opening, height - 3.4, 0.48), ring(opening, height - 5, 0.48));
  shellBand(model, seats, ring(0.92, 21), ring(0.46, 11));
  shellBand(model, concrete, ring(0.46, 11), ring(0.42, 9.8));
  shellBand(model, seats, ring(0.42, 9.8), ring(0.04, 2));
  model.add(0x547e50, surface([inside], () => 0.62));
  // Fit mowing bands and basic markings inside the mapped pitch opening.
  const fieldWidth = Math.min(width * 0.78, 69), fieldLength = Math.min(depth * 0.78, 105);
  for (let i = 0; i < 10; i++) {
    model.box(i % 2 === 0 ? 0x608951 : 0x56804d, [x, 0.67, z + fieldLength * ((i + 0.5) / 10 - 0.5)],
      [fieldWidth, 0.06, fieldLength / 10]);
  }
  model.box(white, [x, 0.75, z], [fieldWidth, 0.06, 0.44]);
  for (const sign of [-1, 1]) {
    model.box(white, [x + sign * (fieldWidth / 2), 0.75, z], [0.35, 0.06, fieldLength]);
    model.box(white, [x, 0.75, z + sign * (fieldLength / 2)], [fieldWidth, 0.06, 0.35]);
  }
  return model.build();
}

export const destinationLandmarks = {
  'oriental-arena': (layout: LandmarkFootprint) => createSilverArena(layout, false),
  'oriental-aquatics': (layout: LandmarkFootprint) => createSilverArena(layout, true),
  'oriental-diving-pool': createDivingPool,
  'hongqiao-station': createHongqiaoStation,
  'hongqiao-canopy-north': (footprint: LandmarkFootprint) => createStationCanopy(footprint, 'north'),
  'hongqiao-canopy-south': (footprint: LandmarkFootprint) => createStationCanopy(footprint, 'south'),
  'national-exhibition-centre': createExhibitionCentre,
  'disney-castle': createCastle,
  'disney-tron-hall': createTronHall,
  'disney-tron-canopy': createTronCanopy,
  'shanghai-stadium': (layout: LandmarkFootprint) => createFootballStadium(layout, 'shanghai'),
  'shanghai-indoor-stadium': createIndoorStadium,
  'pudong-football-stadium': (layout: LandmarkFootprint) => createFootballStadium(layout, 'pudong'),
  'hongkou-football-stadium': (layout: LandmarkFootprint) => createFootballStadium(layout, 'hongkou'),
};
