import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, ShapeGeometry,
} from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';
import type { LandmarkFootprint } from './shanghai-landmarks';

type Point3 = readonly [x: number, y: number, z: number];

const stone = 0xc3bdad;
const lightStone = 0xd9d8cc;
const roof = 0xa4a8a4;
const glass = 0x607f84;
const darkGlass = 0x344b55;
const concrete = 0x93928a;
const tau = Math.PI * 2;

function slab(model: SceneMesh, color: number, rings: Rings, base: number, top: number) {
  model.add(color, new ExtrudeGeometry(polygonShape(rings), { depth: top - base, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, base, 0));
}

function panel(model: SceneMesh, color: number, vertices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  geometry.computeVertexNormals();
  model.add(color, geometry);
}

function quad(vertices: number[], a: Point3, b: Point3, c: Point3, d: Point3) {
  vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
}

function beam(model: SceneMesh, color: number, start: Point3, end: Point3, width: number, height: number) {
  const dx = end[0] - start[0], dy = end[1] - start[1], dz = end[2] - start[2];
  model.add(color, new BoxGeometry(Math.hypot(dx, dy, dz), height, width)
    .rotateZ(Math.atan2(dy, Math.hypot(dx, dz))).rotateY(Math.atan2(-dz, dx))
    .translate((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2));
}

function edges(ring: readonly Point[]) {
  return ring.map((point, index) => [point, ring[(index + 1) % ring.length]!] as const);
}

function bounds(ring: readonly Point[]) {
  const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
  const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...zs), south = Math.max(...zs);
  return { x: (west + east) / 2, z: (north + south) / 2, rx: (east - west) / 2, rz: (south - north) / 2 };
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function perimeter(ring: readonly Point[], spacing: number) {
  const ordered = edges(ring).reduce((area, [[x, z], [u, v]]) => area + x * v - u * z, 0) >= 0
    ? ring : [...ring].reverse();
  return edges(ordered).flatMap(([a, b]) => {
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing);
    return Array.from({ length: count }, (_, i) => lerp(a, b, i / count));
  });
}

function band(model: SceneMesh, color: number, lower: readonly Point3[], upper: readonly Point3[]) {
  const vertices: number[] = [];
  for (let i = 0; i < lower.length; i++) {
    const next = (i + 1) % lower.length;
    quad(vertices, lower[i]!, upper[i]!, upper[next]!, lower[next]!);
  }
  panel(model, color, vertices);
}

function wallBays(model: SceneMesh, ring: readonly Point[], from: number, to: number, profile: {
  width: number; color: number; size: number;
}) {
  for (const [a, b] of edges(ring)) {
    const bays = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / profile.width);
    for (let i = 1; i < bays; i++) {
      const [x, z] = lerp(a, b, i / bays);
      model.box(profile.color, [x, (from + to) / 2, z], [profile.size, to - from, profile.size]);
    }
  }
}

function createMuseum({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  slab(model, concrete, rings, -0.65, 0.65);
  // Roof limits in the OSM frontage frame. Three independent gallery volumes wrap the lobby.
  const galleries: readonly (readonly Point[])[] = [
    [[-15.17, 0], [15.17, 0], [18.5, 46.73], [-13.34, 44.76]],
    [[-25.36, 50.25], [4.2, 55.1], [-2.63, 102.79], [-31.45, 98.01]],
    [[-3.42, 62.4], [37.62, 54.16], [51, 94.62], [10.06, 108.31]],
  ];
  const atrium = [[-13.34, 44.76], [18.5, 46.73], [44.66, 46.16], [50.01, 71.43],
    [43.73, 72.88], [4.0, 81.45], [-3.42, 62.4], [-25.36, 50.25]] as const;

  slab(model, glass, [atrium], 0.65, 11.8);
  slab(model, lightStone, [atrium], 11.8, 13);
  wallBays(model, atrium, 0.7, 11.9, { width: 4.5, color: lightStone, size: 0.32 });
  const canopy = [[28, 51.4], [44.1, 47.8], [50.9, 74.5], [36.8, 77.7]] as const;
  slab(model, lightStone, [canopy], 6.35, 7.3);
  for (const [x, z] of [[47.5, 72.4], [43.2, 54.6]] as const) {
    model.add(lightStone, new CylinderGeometry(0.8, 0.9, 6.3, 12).translate(x, 3.5, z));
  }
  for (const [index, gallery] of galleries.entries()) {
    const top = [17.3, 15.9, 17.8][index]!;
    slab(model, 0xb6c4c3, [gallery], 0.65, top);
    slab(model, lightStone, [gallery], top, top + 0.5);
    const { x, z } = bounds(gallery);
    const inset = gallery.map(([u, v]): Point => [x + (u - x) * 0.94, z + (v - z) * 0.94]);
    slab(model, index === 0 ? 0x849197 : 0xa9ada5, [inset], top + 0.5, top + 0.58);
    wallBays(model, gallery, 0.8, top, { width: 3.65, color: 0xdce0da, size: 0.24 });
    for (const [a, b] of edges(gallery)) {
      for (const y of [3.3, 6.6, 9.9, 13.2]) {
        beam(model, 0xcad1cb, [a[0], y, a[1]], [b[0], y, b[1]], 0.15, 0.13);
      }
      beam(model, lightStone, [a[0], top + 0.52, a[1]], [b[0], top + 0.52, b[1]], 0.45, 0.45);
    }
  }
  for (let row = 0; row < 4; row++) model.box(0x8ea3a5, [14 + 5.2 * row, 13.12, 54.9], [2.9, 0.24, 11.5]);
  return model.build();
}

function createTheatre({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const outline = rings[0]!;
  const ring = perimeter(outline, 3.5);
  const { x, z, rx, rz } = bounds(outline);
  const cap = (u: number, v: number) => {
    const west = Math.max(0, (x - u) / rx);
    const north = Math.max(0, (z - v) / rz);
    return 21 + 2 * west + 17 * west * north ** 2;
  };
  const width = (u: number, v: number, t: number) => {
    // River-facing windows interrupt the wrapping stone bands.
    const projection = t === 0 ? 0 : ((u - x) / rx * 0.8 + 0.6) * (0.8 + Math.sin(t * 17) * 0.45);
    return [u + (u - x) / rx * projection, v + (v - z) / rz * projection] as const;
  };
  const edgeAt = (t: number) => ring.map(([u, v]): Point3 => {
    const [px, pz] = width(u, v, t);
    return [px, 0.5 + (cap(u, v) - 0.5) * t, pz];
  });

  slab(model, concrete, rings, -0.65, 0.5);
  const levels = [0, 0.2, 0.27, 0.44, 0.48, 0.54, 0.72, 0.77, 0.82, 0.97, 1];
  for (let i = 0; i < levels.length - 1; i++) {
    const color = i === 0 || i === 3 || i === 6 ? glass : i % 2 ? lightStone : stone;
    band(model, color, edgeAt(levels[i]!), edgeAt(levels[i + 1]!));
  }
  const rooftop = new ShapeGeometry(polygonShape([edgeAt(1).map(([u, , v]): Point => [u, v])]))
    .rotateX(-Math.PI / 2);
  const position = rooftop.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, cap(position.getX(i), position.getZ(i)));
  rooftop.computeVertexNormals();
  model.add(roof, rooftop);
  const crest = edgeAt(1);
  for (const [i, a] of crest.entries()) beam(model, lightStone, a, crest[(i + 1) % crest.length]!, 0.58, 0.75);
  wallBays(model, outline, 0.5, 4.5, { width: 3.5, color: lightStone, size: 0.38 });
  for (const [u, v] of ring) {
    if (u > x + rx * 0.45) {
      for (const level of [0.2, 0.45, 0.74]) {
        const y = cap(u, v) * level;
        model.box(lightStone, [u, y + 0.8, v], [0.45, 1.6, 0.45]);
      }
    }
  }
  return model.build();
}

function createDome({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z, rx, rz } = bounds(rings[0]!);
  slab(model, concrete, rings, -1, 2.0);
  slab(model, darkGlass, rings, 2.0, 5.1);
  wallBays(model, rings[0]!, 2, 5.4, { width: 3.5, color: stone, size: 0.68 });
  const sectors = 36, rows = 9;
  const cover = [0x526c80, 0x5d7b91, 0x6b899d, 0x7895a3];
  const faces = cover.map((): number[] => []);
  const at = (row: number, sector: number): Point3 => {
    const angle = tau * (sector + (row % 2) * 0.5) / sectors;
    const phi = Math.PI / 2 * row / rows;
    return [x + rx * 0.992 * Math.cos(phi) * Math.cos(angle),
      5.1 + 22 * Math.sin(phi), z + rz * 0.992 * Math.cos(phi) * Math.sin(angle)];
  };
  for (let row = 0; row < rows; row++) {
    for (let sector = 0; sector < sectors; sector++) {
      const a = at(row, sector), b = at(row, sector + 1);
      const higher = row % 2 === 0 ? sector : sector + 1;
      const c = at(row + 1, higher), d = at(row + 1, row % 2 === 0 ? sector + 1 : sector);
      faces[(sector + 3 * row) % 4]!.push(...a, ...c, ...b);
      if (row < rows - 1) {
        if (row % 2 === 0) faces[(3 * sector + row) % 4]!.push(...b, ...c, ...d);
        else faces[(3 * sector + row) % 4]!.push(...a, ...d, ...c);
      }
      // Keep the triangular steel grid readable in an oblique flight view.
      beam(model, 0xa5b7bd, a, b, 0.2, 0.16);
      beam(model, 0xa5b7bd, a, at(row + 1, row % 2 === 0 ? sector - 1 : sector), 0.2, 0.16);
      beam(model, 0xa5b7bd, a, c, 0.2, 0.16);
    }
  }
  for (const [index, vertices] of faces.entries()) panel(model, cover[index]!, vertices);
  return model.build();
}

function cylinder(model: SceneMesh, color: number, x: number, z: number, lower: number, upper: number,
  radius: number, topRadius = radius) {
  model.add(color, new CylinderGeometry(topRadius, radius, upper - lower, 40)
    .translate(x, (lower + upper) / 2, z));
}

function createTank({ rings }: LandmarkFootprint, height: number, skylight: boolean) {
  const model = new SceneMesh();
  const { x, z, rx, rz } = bounds(rings[0]!);
  const radius = (rx + rz) / 2;
  cylinder(model, concrete, x, z, -0.65, 0.75, radius * 1.007);
  cylinder(model, 0xc8c9bc, x, z, 0.75, height, radius);
  for (const fraction of [0.25, 0.48, 0.71, 0.94]) {
    cylinder(model, 0xb2b5ab, x, z, fraction * height, fraction * height + 0.16, radius + 0.09);
  }
  cylinder(model, lightStone, x, z, height - 0.12, height + 0.24, radius + 0.34);
  cylinder(model, 0xb6bcb9, x, z, height + 0.24, height + (skylight ? 2.7 : 1.45), radius, skylight ? 4.1 : 1.1);
  if (skylight) cylinder(model, glass, x, z, height + 2.68, height + 2.95, 4.05);
  return model.build();
}

function createTankTerrace({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  slab(model, 0xa7a597, rings, -0.85, 1.65);
  slab(model, 0x718365, rings, 1.65, 1.87);
  // The fifth tank is the open-air ring in the western terrace.
  const x = -0.7, z = -30.3, radius = 12.2;
  const circle = (r: number, reverse = false): Point[] => Array.from({ length: 36 }, (_, i) => {
    const angle = tau * i / 36 * (reverse ? -1 : 1);
    return [x + r * Math.cos(angle), z + r * Math.sin(angle)];
  });
  slab(model, 0xa8aa9c, [circle(radius), circle(radius - 0.9, true)], 1.87, 4.65);
  slab(model, 0xd9dbd0, [circle(radius + 0.2), circle(radius - 1.05, true)], 4.65, 4.95);
  return model.build();
}

function createOrbit({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const { x, z, rx, rz } = bounds(rings[0]!);
  const radius = (rx + rz) / 2;
  cylinder(model, concrete, x, z, -0.6, 1, radius * 0.98);
  cylinder(model, darkGlass, x, z, 1, 11.4, radius * 0.84);
  cylinder(model, glass, x, z, 11.4, 22.0, radius * 0.7);
  cylinder(model, darkGlass, x, z, 22, 24.0, radius * 0.55);
  cylinder(model, roof, x, z, 24.0, 24.5, radius * 0.57);
  for (const [bottom, top, scale] of [[1, 11.4, 0.84], [11.4, 22.0, 0.7], [22.0, 24.0, 0.55]] as const) {
    for (let i = 0; i < 40; i++) {
      const angle = tau * i / 40;
      model.box(0x535758, [x + scale * radius * Math.cos(angle), (bottom + top) / 2,
        z + scale * radius * Math.sin(angle)], [0.34, top - bottom, 0.34]);
    }
  }

  for (const [base, scale, phase] of [[6.0, 0.98, 0], [13.3, 0.88, 1.82], [20.8, 0.72, 3.64]] as const) {
    const rim = (i: number, radial: number, offset: number): Point3 => {
      const angle = tau * i / 60;
      const y = base + 4.3 * Math.sin(angle + phase) + 0.75 * Math.sin(2 * angle + phase);
      const r = radius * scale + radial;
      return [x + r * Math.cos(angle), y + offset, z + r * Math.sin(angle)];
    };
    const deck: number[] = [], edge: number[] = [];
    for (let index = 0; index < 60; index++) {
      const next = index + 1;
      quad(deck, rim(index, -3.2, 0.4), rim(next, -3.2, 0.4),
        rim(next, 0.05, 0.4), rim(index, 0.05, 0.4));
      quad(edge, rim(index, 0.05, -0.9), rim(index, 0.05, 0.43),
        rim(next, 0.05, 0.43), rim(next, 0.05, -0.9));
      if (index % 2 === 0) beam(model, 0x8b8d86, rim(index, 0, 0.44), rim(index, 0, 1.4), 0.12, 0.12);
      beam(model, lightStone, rim(index, 0.14, -0.47), rim(next, 0.14, -0.47), 0.28, 0.17);
      beam(model, lightStone, rim(index, 0.14, -0.03), rim(next, 0.14, -0.03), 0.25, 0.16);
      beam(model, 0xa5a8a0, rim(index, 0, 1.39), rim(next, 0, 1.39), 0.14, 0.12);
    }
    panel(model, stone, deck);
    panel(model, 0xb1a48c, edge);
  }
  return model.build();
}

function createMediaTower({ rings }: LandmarkFootprint, height: number, hotel: boolean) {
  const model = new SceneMesh();
  const ring = rings[0]!;
  const { x, z } = bounds(ring);
  const levels = hotel ? [0.02, 0.42, 0.78, 0.956, 1] : [0.03, 0.28, 0.77, 0.97, 1];
  const scale = hotel ? [0.97, 1, 0.93, 0.84, 0.81] : [0.97, 0.99, 1, 0.9, 0.88];
  const colors = hotel ? [0x536d79, 0x627b87, 0x5e7480, 0x8b9da5] : [0x567682, 0x6b8992, 0x597480, 0x8ba1aa];
  const outlineAt = (layer: number): Point[] => ring.map(([u, v]) =>
    [x + (u - x) * scale[layer]!, z + (v - z) * scale[layer]!]);
  slab(model, concrete, rings, -0.45, height * levels[0]!);
  for (let layer = 0; layer < levels.length - 1; layer++) {
    const lower = outlineAt(layer), upper = outlineAt(layer + 1);
    const bottom = height * levels[layer]!, top = height * levels[layer + 1]!;
    const lowerOrdered = perimeter(lower, 100);
    const upperOrdered = perimeter(upper, 100);
    band(model, colors[layer]!, lowerOrdered.map(([u, v]) => [u, bottom, v]),
      upperOrdered.map(([u, v]) => [u, top, v]));
    for (const [i, [a, b]] of edges(lower).entries()) {
      const [c, d] = edges(upper)[i]!;
      const bays = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5.2);
      for (let j = 0; j < bays; j++) {
        const fraction = j / bays;
        const [u, v] = lerp(a, b, fraction), [p, q] = lerp(c, d, fraction);
        beam(model, 0x809aa4, [u, bottom, v], [p, top, q], 0.45, 0.45);
      }
      for (let y = bottom + 7.6; y < top - 2.0; y += 7.6) {
        const t = (y - bottom) / (top - bottom);
        const [u, v] = lerp(a, c, t), [p, q] = lerp(b, d, t);
        beam(model, 0x7b9198, [u, y, v], [p, y, q], 0.26, 0.28);
      }
    }
  }
  slab(model, roof, [outlineAt(levels.length - 1)], height, height + 0.22);
  return model.build();
}

function ridge(model: SceneMesh, x: number, length: number, near: number, far: number,
  eave: number, crest: number, color: number) {
  const left = x - length / 2, right = x + length / 2, middle = (near + far) / 2;
  const vertices: number[] = [];
  quad(vertices, [left, eave, near], [left, crest, middle], [right, crest, middle], [right, eave, near]);
  quad(vertices, [left, crest, middle], [left, eave, far], [right, eave, far], [right, crest, middle]);
  vertices.push(left, eave, near, left, eave, far, left, crest, middle,
    right, eave, near, right, crest, middle, right, eave, far);
  panel(model, color, vertices);
  beam(model, 0x8e9c9f, [left, crest, middle], [right, crest, middle], 0.7, 0.32);
}

function createArtCentre({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const ring = rings[0]!;
  const { x, z, rx, rz } = bounds(ring);
  slab(model, concrete, rings, -0.65, 2.6);
  slab(model, 0x525a5b, rings, 2.6, 10.4);
  wallBays(model, ring, 2.6, 10.5, { width: 6.25, color: 0x9da7a6, size: 0.4 });
  for (let bay = 0; bay < 3; bay++) {
    const near = z - rz + 2 * rz * bay / 3, far = near + 2 * rz / 3;
    ridge(model, x, 2 * rx - 0.8, near + 0.2, far - 0.2, 10.4, 13.25, 0x475259);
    model.box(0x71858d, [x, 13.1, (near + far) / 2], [2 * rx * 0.8, 0.4, 1.65]);
  }
  return model.build();
}

function createDreamHall({ rings }: LandmarkFootprint, concourse: boolean) {
  const model = new SceneMesh();
  const outline = rings[0]!;
  const ring = perimeter(outline, 5);
  const { x, z, rx, rz } = bounds(outline);
  const height = concourse ? 14 : 12.75;
  slab(model, concrete, rings, -0.65, 0.6);
  slab(model, concourse ? darkGlass : glass, rings, 0.6, height * 0.48);
  slab(model, concourse ? 0x716b60 : lightStone, rings, height * 0.48, height - 2.7);
  slab(model, 0x81928e, rings, height - 2.7, height - 2.35);
  const span = concourse ? [0.53, 0.67] : [0.69, 0.89];
  model.box(roof, [x, height - 2.05, z], [rx * span[0]! * 2, 0.6, rz * span[1]! * 2]);
  ridge(model, x, rx * span[0]! * 2, z - rz * span[1]!, z + rz * span[1]!,
    height - 1.75, height, concourse ? 0x645d51 : 0xa4ada7);
  wallBays(model, outline, 0.7, height * 0.72, { width: 4.2, color: stone, size: 0.35 });
  for (const [a, b] of edges(ring)) {
    beam(model, lightStone, [a[0], height - 2.2, a[1]], [b[0], height - 2.2, b[1]], 0.38, 0.83);
  }
  return model.build();
}

function createLongMuseum({ rings }: LandmarkFootprint) {
  const model = new SceneMesh();
  const outer = rings[0]!.map(([x, z]): Point => [Math.min(x, 35.85), z]);
  const building = [outer, ...rings.slice(1)];
  slab(model, concrete, building, -0.8, 2.15);
  slab(model, 0xa7aaa3, building, 2.15, 11.0);
  slab(model, 0x777e7b, building, 11, 11.4);
  const shell: number[] = [];
  const ordered = perimeter(outer, 150);
  for (const [a, b] of edges(ordered)) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz), bays = Math.round(length / 15);
    if (length < 5 || bays === 0) continue;
    const at = (t: number, y: number): Point3 =>
      [a[0] + dx * t + dz / length * 0.06, y, a[1] + dz * t - dx / length * 0.06];
    for (const [base, eave, rise] of [[1.0, 3.25, 2.2], [5.65, 8.0, 2.75]] as const) {
      for (let bay = 0; bay < bays; bay++) {
        for (let i = 0; i < 10; i++) {
          const t = i / 10, u = (i + 1) / 10;
          const near = (bay + 0.045 + 0.91 * t) / bays;
          const far = (bay + 0.045 + 0.91 * u) / bays;
          const apex = (s: number) => eave + Math.sqrt(1 - (2 * s - 1) ** 2) * rise;
          quad(shell, at(near, base), at(near, apex(t)), at(far, apex(u)), at(far, base));
          if (i % 2 === 1) beam(model, 0x6f7471, at(near, base), at(near, apex(t)), 0.25, 0.25);
        }
      }
    }
  }
  panel(model, 0x596169, shell);
  // Roof bays and retained coal-loading gallery frame the two open courts.
  for (const [x, length, front, rear, rise] of [
    [-14.25, 43.2, 1.0, 14.3, 0.55], [24.5, 15, 1.0, 14.3, 0.42],
    [-25.45, 18.6, 14.9, 48.7, 0.5], [1.75, 19.0, 15.1, 47.8, 0.7],
    [28.85, 10.0, 15.7, 47.8, 0.42], [-29.95, 12.1, 49.5, 84.2, 0.4],
    [19.95, 26.6, 71.7, 84.4, 0.5],
  ] as const) {
    const left = x - length / 2, right = x + length / 2;
    const vertices: number[] = [];
    function profile(i: number) {
      const t = i / 12;
      return [front + (rear - front) * t, 11.42 + rise * (1 - Math.sqrt(1 - (2 * t - 1) ** 2))] as const;
    }
    for (let i = 0; i < 12; i++) {
      const [a, ay] = profile(i), [b, by] = profile(i + 1);
      quad(vertices, [left, ay, a], [left, by, b], [right, by, b], [right, ay, a]);
      quad(vertices, [left, 11.4, a], [left, 11.4, b], [left, by, b], [left, ay, a]);
      quad(vertices, [right, 11.4, a], [right, ay, a], [right, by, b], [right, 11.4, b]);
    }
    panel(model, 0xb8b8ad, vertices);
  }
  const oldConcrete = 0x8c7f69;
  model.box(oldConcrete, [47.2, 6.15, 59.5], [22.8, 2.2, 9.25]);
  for (const x of [38.2, 43.9, 49.6, 55.3, 58.0]) {
    for (const z of [55.9, 63.05]) model.box(oldConcrete, [x, 2.6, z], [1.6, 5.2, 1.6]);
  }
  return model.build();
}

export const westBundLandmarks = {
  'west-bund-museum': createMuseum,
  'west-bund-theatre': createTheatre,
  'west-bund-dome': createDome,
  'west-bund-orbit': createOrbit,
  'west-bund-art-centre': createArtCentre,
  'west-bund-long-museum': createLongMuseum,
  'west-bund-dream-concourse': (layout: LandmarkFootprint) => createDreamHall(layout, true),
  'west-bund-dream-hall': (layout: LandmarkFootprint) => createDreamHall(layout, false),
  'west-bund-tank-east': (layout: LandmarkFootprint) => createTank(layout, 14.8, true),
  'west-bund-tank-north': (layout: LandmarkFootprint) => createTank(layout, 13.2, false),
  'west-bund-tank-west': (layout: LandmarkFootprint) => createTank(layout, 12.5, false),
  'west-bund-tank-middle': (layout: LandmarkFootprint) => createTank(layout, 14.0, true),
  'west-bund-tank-terrace': createTankTerrace,
  'west-bund-media-tower': (layout: LandmarkFootprint) => createMediaTower(layout, 248, false),
  'west-bund-mgm-tower': (layout: LandmarkFootprint) => createMediaTower(layout, 279, true),
};

export const westBundObstacleHeights: Record<string, number> = {
  'west-bund-art-centre': 13.42,
  'west-bund-dome': 27.19,
  'west-bund-dream-concourse': 14.16,
  'west-bund-dream-hall': 12.91,
  'west-bund-long-museum': 12.12,
  'west-bund-media-tower': 248.22,
  'west-bund-mgm-tower': 279.22,
  'west-bund-museum': 18.55,
  'west-bund-orbit': 26.44,
  'west-bund-tank-east': 17.75,
  'west-bund-tank-middle': 16.95,
  'west-bund-tank-north': 14.65,
  'west-bund-tank-terrace': 1.87,
  'west-bund-tank-west': 13.95,
  'west-bund-theatre': 34.84,
};
