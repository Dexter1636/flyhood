import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute } from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';
import type { LandmarkFootprint } from './shanghai-landmarks';

type Point3 = readonly [number, number, number];
const fullTurn = Math.PI * 2;
const roofSilver = 0xc1c7c2;
const roofGlass = 0xb5c3c1;
const ribSilver = 0x99a6a6;
const fascia = 0xd2d5cb;
const metal = 0x7e8988;
const concrete = 0x9e9c8f;
const glazing = 0x465f68;

function quads(mesh: SceneMesh, color: number, vertices: number[]) {
  if (!vertices.length) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  geometry.computeVertexNormals();
  mesh.add(color, geometry);
}

function quad(vertices: number[], a: Point3, b: Point3, c: Point3, d: Point3) {
  vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
}

function slab(mesh: SceneMesh, color: number, rings: Rings, low: number, high: number) {
  mesh.add(color, new ExtrudeGeometry(polygonShape(rings), { depth: high - low, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, low, 0));
}

function beam(mesh: SceneMesh, color: number, a: Point3, b: Point3, width: number, thickness: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  mesh.add(color, new BoxGeometry(Math.hypot(dx, dy, dz), thickness, width)
    .rotateZ(Math.atan2(dy, Math.hypot(dx, dz))).rotateY(Math.atan2(-dz, dx))
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
}

function shellFrame(ring: readonly Point[]) {
  const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const points = ring.map(([u, v]): Point => [u - x, v - z]);
  const angles = points.map(([u, v]) => (Math.atan2(v, u) + fullTurn) % fullTurn);
  return { x, z, points, angles };
}

function cylinder(mesh: SceneMesh, color: number, x: number, z: number, low: number, high: number, radius: number) {
  mesh.add(color, new CylinderGeometry(radius, radius, high - low, 10).translate(x, (low + high) / 2, z));
}

function addBusShelters(mesh: SceneMesh, x: number, z: number) {
  // Mapped South Square bus islands, in the station frontage's coordinates.
  const islands = [
    { centre: [199, 228], bearing: 0.90, length: 35, ground: -0.9 },
    { centre: [151, 181], bearing: 0.81, length: 25, ground: -1.1 },
  ] as const;
  for (const { centre, bearing, length, ground } of islands) {
    const u = x + centre[0], v = z + centre[1];
    const at = (along: number, across: number, y: number): Point3 => [
      u + Math.cos(bearing) * along - Math.sin(bearing) * across, y,
      v + Math.sin(bearing) * along + Math.cos(bearing) * across,
    ];
    const top = ground + 3.05;
    beam(mesh, fascia, at(-length / 2, 0, top), at(length / 2, 0, top), 3.0, 0.18);
    beam(mesh, metal, at(-length / 2, 0, top - 0.18), at(length / 2, 0, top - 0.18), 2.5, 0.18);
    for (let along = -length / 2 + 2; along < length / 2; along += 6) {
      const [px, , pz] = at(along, 0.9, top);
      cylinder(mesh, metal, px, pz, ground - 0.65, top, 0.14);
    }
  }
}

/** The railway remains open below the concourse, with solid rooms on either side. */
export function southstationGroundFootprints({ rings }: LandmarkFootprint): Rings[] {
  const { x, z } = shellFrame(rings[0]!);
  const room: Point[] = [[-66, 76], [66, 76], [62, 89], [42, 97], [18, 104], [-18, 104], [-42, 97], [-62, 89]];
  return [-1, 1].map(sign => [room.map(([u, v]): Point => [x + u, z + sign * v])]);
}

function createSouthStation(footprint: LandmarkFootprint) {
  const mesh = new SceneMesh();
  const { x, z, points, angles } = shellFrame(footprint.rings[0]!);
  const segments = 96;
  const a = (part: number) => part * fullTurn / segments;
  const outlineAngles = [...new Set([...angles, ...Array.from({ length: segments }, (_, i) => a(i))])].sort((p, q) => p - q);

  // Use the frozen roof outline rather than an independent circle. A ray from the
  // centre crosses one edge of this convex footprint.
  function point(angle: number, fraction: number, height: number): Point3 {
    const u = Math.cos(angle), v = Math.sin(angle);
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i]!, [qx, qz] = points[(i + 1) % points.length]!;
      const dx = qx - px, dz = qz - pz;
      const determinant = u * dz - v * dx;
      if (Math.abs(determinant) < 1e-5) continue;
      const along = (px * v - pz * u) / determinant;
      const distance = (px * dz - pz * dx) / determinant;
      if (distance > 0 && along >= -1e-8 && along <= 1 + 1e-8) {
        return [x + fraction * distance * u, height, z + fraction * distance * v];
      }
    }
    throw new Error('Shanghai South Station roof point is outside its outline.');
  }

  // A shallow tent profile with a raised circular lantern and a thin, open eave.
  const height = (r: number) => 17.8 + 26.1 * (1 - r ** 1.28);
  const roof = (angle: number, radius: number, lift = 0) => point(angle, radius, height(radius) + lift);
  const skins: [number, number[]][] = [[roofSilver, []], [0xc6cbc4, []], [roofGlass, []]];
  const glazingFaces: number[] = [], perimeterFaces: number[] = [], seams: number[] = [];
  const radialBreaks = [0.053, 0.10, 0.15, 0.22, 0.30, 0.39, 0.49, 0.60, 0.71, 0.81, 0.90, 0.96, 0.985];
  for (let i = 0; i < outlineAngles.length; i++) {
    const start = outlineAngles[i]!;
    const end = outlineAngles[i + 1] ?? outlineAngles[0]! + fullTurn;
    const sector = Math.floor((start + end) / 2 / fullTurn * 48);
    for (let j = 1; j < radialBreaks.length; j++) {
      const inner = radialBreaks[j - 1]!, outer = radialBreaks[j]!;
      const surface = skins[j === 1 || j === 9 && sector % 6 === 0 ? 2 : sector % 5 === 1 ? 1 : 0]![1];
      quad(surface, roof(start, inner), roof(end, inner), roof(end, outer), roof(start, outer));
      if (j > 1) {
        quad(seams, roof(start, inner - 0.0011, 0.075), roof(end, inner - 0.0011, 0.075),
          roof(end, inner + 0.0011, 0.075), roof(start, inner + 0.0011, 0.075));
      }
    }
    quad(perimeterFaces, roof(start, 0.985), roof(end, 0.985), roof(end, 1), roof(start, 1));
    quad(perimeterFaces, roof(start, 1, -0.7), roof(start, 1), roof(end, 1), roof(end, 1, -0.7));
    quad(perimeterFaces, roof(start, 0.985, -0.8), roof(start, 1, -0.7),
      roof(end, 1, -0.7), roof(end, 0.985, -0.8));
    quad(glazingFaces, point(start, 0.84, 8), point(start, 0.84, 19.8),
      point(end, 0.84, 19.8), point(end, 0.84, 8));
  }
  for (let i = 0; i < segments; i++) {
    const angle = a(i);
    const width = i % 2 ? 0.17 : 0.32;
    for (let j = 1; j < radialBreaks.length; j++) {
      const inner = radialBreaks[j - 1]!, outer = radialBreaks[j]!;
      const innerWidth = width / Math.max(7, inner * 137);
      const outerWidth = width / (outer * 137);
      quad(seams, roof(angle - innerWidth, inner, 0.14), roof(angle + innerWidth, inner, 0.14),
        roof(angle + outerWidth, outer, 0.14), roof(angle - outerWidth, outer, 0.14));
    }
    if (i % 2 === 0) {
      const [u, , v] = point(angle, 0.845, 0);
      beam(mesh, fascia, [u, 8, v], [u, 19.8, v], 0.69, 0.69);
      beam(mesh, metal, roof(angle, 0.84, -0.95), roof(angle, 0.985, -0.90), 0.56, 0.62);
      // The diagonal roof grid reads from oblique flight views.
      for (let j = 2; j < radialBreaks.length - 1; j += 2) {
        const inner = radialBreaks[j - 1]!, outer = radialBreaks[j + 1]!;
        const start = roof(angle + 0.0005, inner, 0.11);
        const midRadius = (inner + outer) / 2;
        const middle = roof(angle + a(1), midRadius, 0.11);
        const end = roof(angle + a(2), outer, 0.11);
        const w = 0.0015;
        quad(seams, start, roof(angle + w, inner, 0.11), roof(angle + a(1) + w, midRadius, 0.11), middle);
        quad(seams, middle, roof(angle + a(1) + w, midRadius, 0.11), roof(angle + a(2) + w, outer, 0.11), end);
      }
    }
  }
  for (const [color, vertices] of skins) quads(mesh, color, vertices);
  quads(mesh, ribSilver, seams);
  quads(mesh, fascia, perimeterFaces);
  quads(mesh, glazing, glazingFaces);

  const parapet = (fraction: number): Point[] => outlineAngles.map(angle => {
    const [u, , v] = point(angle, fraction, 0);
    return [u, v];
  });
  slab(mesh, concrete, [parapet(0.86)], 6.8, 8);
  slab(mesh, metal, [parapet(0.844), parapet(0.834)], 14.7, 15.15);
  for (const room of southstationGroundFootprints(footprint)) slab(mesh, concrete, room, -0.45, 6.8);
  cylinder(mesh, glazing, x, z, height(0.053) - 0.6, 44.7, 7.3);
  mesh.add(fascia, new CylinderGeometry(7.05, 7.5, 1.2, 48).translate(x, 45.1, z));

  // Low colonnades and two concourse fronts leave the tracks visible at both ends.
  for (const sign of [-1, 1]) {
    for (let bay = -5; bay <= 5; bay++) {
      const u = bay * 13.7;
      const v = sign * (110 - 0.0027 * u ** 2);
      cylinder(mesh, concrete, x + u, z + v, -0.3, 7.7, 0.56);
    }
    const nameColor = 0x9d4240;
    const signFace = z + sign * 118.8;
    mesh.box(fascia, [x, 18.8, signFace], [26.8, 4.65, 0.25]);
    for (const u of [-11, 11]) beam(mesh, metal, [x + u, 19, signFace], [x + u, 23.4, signFace], 0.24, 0.24);
    const strokes = [
      [[-0.8, 0.12, 0.8, 0.12], [-0.06, 0.12, -0.06, 0.94], [-0.06, 0.62, 0.58, 0.62]],
      [[-0.77, 0.90, -0.56, 0.70], [-0.82, 0.65, -0.63, 0.52], [-0.8, 0.24, -0.51, 0.47],
        [-0.25, 0.64, 0.02, 0.96], [-0.03, 0.83, 0.71, 0.83], [-0.2, 0.63, 0.58, 0.63],
        [0.58, 0.63, 0.43, 0.21], [-0.24, 0.27, 0.44, 0.27], [-0.24, 0.27, -0.12, 0.63],
        [-0.37, 0.47, 0.76, 0.47], [0.18, 0.62, 0.12, 0.26]],
      [[-0.78, 0.82, 0.78, 0.82], [0, 0.99, 0, 0.65], [-0.62, 0.61, 0.62, 0.61],
        [-0.62, 0.61, -0.62, 0.14], [0.62, 0.61, 0.62, 0.14], [-0.38, 0.4, 0.38, 0.4],
        [-0.47, 0.29, 0.47, 0.29], [0, 0.42, 0, 0.15], [-0.28, 0.53, -0.2, 0.41], [0.28, 0.53, 0.2, 0.41]],
      [[-0.61, 0.98, -0.46, 0.84], [-0.84, 0.78, -0.14, 0.78], [-0.76, 0.65, -0.66, 0.35],
        [-0.22, 0.67, -0.35, 0.37], [-0.88, 0.23, -0.11, 0.33], [0.28, 0.99, 0.28, 0.55],
        [0.28, 0.78, 0.82, 0.78], [-0.06, 0.55, 0.73, 0.55], [0.73, 0.55, 0.73, 0.16],
        [0.73, 0.16, -0.06, 0.16], [-0.06, 0.16, -0.06, 0.55]],
    ];
    for (const [index, glyph] of strokes.entries()) {
      const u = (index - 1.5) * 5.3;
      for (const [ax, ay, bx, by] of glyph) {
        beam(mesh, nameColor, [x + sign * (u + ax! * 2.0), 17 + ay! * 4, z + sign * 119],
          [x + sign * (u + bx! * 2.0), 17 + by! * 4, z + sign * 119], 0.4, 0.29);
      }
    }
  }
  addBusShelters(mesh, x, z);
  return mesh.build();
}

function canopySpan(ring: readonly Point[], z: number) {
  const intersections: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [left, near] = ring[i]!, [right, far] = ring[(i + 1) % ring.length]!;
    if ((z < near) !== (z < far)) intersections.push(left + (right - left) * (z - near) / (far - near));
  }
  return [Math.min(...intersections), Math.max(...intersections)] as const;
}

function createPlatformCanopy({ rings }: LandmarkFootprint, north: boolean) {
  const mesh = new SceneMesh();
  const ring = rings[0]!;
  const zs = ring.map(([, z]) => z);
  const near = Math.min(...zs), far = Math.max(...zs);
  const centres = north ? [0.079, 0.212, 0.379, 0.542, 0.751, 0.904] : [0.077, 0.216, 0.384, 0.548, 0.761, 0.920];
  const transitions = [0, ...centres.slice(1).map((c, i) => (c + centres[i]!) / 2), 1];
  const at = (part: number) => near + (far - near) * part;
  const bandEnds = transitions.slice(1);
  const crest = (part: number) => {
    const band = bandEnds.findIndex(end => part <= end);
    const peak = centres[band]!, first = transitions[band]!, last = transitions[band + 1]!;
    const offset = (part - peak) / (part < peak ? peak - first : last - peak);
    return 7.05 + 1.45 * Math.sqrt(Math.max(0, 1 - offset ** 2));
  };

  const strips = [...new Set([
    ...zs.map(z => (z - near) / (far - near)),
    ...Array.from({ length: 85 }, (_, i) => i / 84), ...transitions, ...centres,
  ])].sort((left, right) => left - right);
  const skins = [[], [], []] as number[][];
  const bottom: number[] = [], edge: number[] = [];
  let last: [Point3, Point3] | undefined;
  const underneath = ([x, y, z]: Point3): Point3 => [x, y - 0.52, z];
  for (const fraction of strips) {
    const z = Math.max(near + 0.0001, Math.min(far - 0.0001, at(fraction)));
    const [west, east] = canopySpan(ring, z);
    const left: Point3 = [west, crest(fraction), z], right: Point3 = [east, crest(fraction), z];
    if (last) {
      const [previousLeft, previousRight] = last;
      const finish = transitions.some(band => Math.abs(band - fraction) < 0.011) ? 2
        : centres.some(band => Math.abs(band - fraction) < 0.014) ? 1 : 0;
      quad(skins[finish]!, previousLeft, left, right, previousRight);
      quad(bottom, underneath(previousLeft), underneath(previousRight), underneath(right), underneath(left));
      quad(edge, underneath(previousLeft), underneath(left), left, previousLeft);
      quad(edge, underneath(previousRight), previousRight, right, underneath(right));
    } else {
      quad(edge, underneath(left), left, right, underneath(right));
    }
    last = [left, right];
  }
  if (last) quad(edge, underneath(last[0]), underneath(last[1]), last[1], last[0]);
  quads(mesh, roofSilver, skins[0]!);
  quads(mesh, fascia, skins[1]!);
  quads(mesh, metal, skins[2]!);
  quads(mesh, metal, bottom);
  quads(mesh, fascia, edge);

  // The columns follow the station's six mapped platforms. Platform 1 narrows
  // along the siding, so the southwest columns follow the verified curb offsets.
  for (const [index, fraction] of centres.entries()) {
    if (!north && index === 0) {
      const z = near + 7.7;
      for (const x of [-99, -78, -42, -21, 0, 21, 42, 63, 84]) {
        cylinder(mesh, concrete, x, z, -0.25, crest(7.7 / (far - near)) - 0.52, 0.47);
      }
      continue;
    }
    const z = at(fraction), [west, east] = canopySpan(ring, z);
    for (let x = west + 12; x < east - 8; x += 23) {
      cylinder(mesh, concrete, x, z, -0.25, crest(fraction) - 0.52, 0.47);
    }
  }
  return mesh.build();
}

export const southstationLandmarks = {
  'shanghai-south-station': createSouthStation,
  'south-station-canopy-north': (footprint: LandmarkFootprint) => createPlatformCanopy(footprint, true),
  'south-station-canopy-south': (footprint: LandmarkFootprint) => createPlatformCanopy(footprint, false),
};
