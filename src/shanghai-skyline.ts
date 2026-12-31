import { BoxGeometry, Color, CylinderGeometry, ExtrudeGeometry, ShapeGeometry } from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { VertexColorMesh } from './scene-mesh';

const profiles = {
  'sky-glass':    [0x526f84, 0x9ab1b7, 0x697c84, 7.2, 0.91, 0.73],
  'sky-silver':   [0x637d89, 0xc1c4be, 0x8b9697, 5.0, 0.93, 0.79],
  'sky-blue':     [0x476c89, 0x9ab8c2, 0x7d999f, 8.9, 0.95, 0.68],
  'sky-dark':     [0x344f60, 0x829ba5, 0x5d7177, 6.2, 0.86, 0.81],
  'sky-bocom-high': [0x546a77, 0xa6b4b4, 0x7e9094, 5.8, 0.87, 0.70],
  'sky-bocom-low':  [0x637784, 0xa6b4b4, 0x7e9094, 5.8, 0.87, 0.70],
  'sky-banded':   [0x53737d, 0xa4b5b1, 0x768989, 10, 0.90, 0.83],
  'sky-paired':   [0x608490, 0xa5bfc1, 0x86979a, 7.8, 0.96, 0.81],
  'sky-ifc':      [0x648797, 0xbdcbd0, 0x798b91, 7.3, 1, 1],
  'sky-stone-grid': [0x395362, 0xe1e1d8, 0xbfc2b9, 4.3, 1, 1],
  'sky-warm':     [0x776d60, 0xc5b478, 0x9f956c, 7.0, 0.88, 0.76],
  'sky-hotel':    [0x6a8493, 0xcac2ac, 0x8c8274, 5.8, 0.89, 0.78],
  'sky-mansard':  [0x938778, 0xc3b6a0, 0x57646a, 5.1, 0.84, 0.72],
  'sky-home':     [0x687d83, 0xd0c4aa, 0xa09e91, 5.6, 0.96, 0.88],
  'sky-bronze':   [0x4d4d48, 0xb58b5c, 0x827564, 4.4, 0.97, 0.77],
  'sky-podium':   [0x747f82, 0xb8b9ac, 0x8b9595, 5.5, 0.90, 0.82],
  'sky-podium-retail': [0x8c8275, 0xd1c7ae, 0xa49e8e, 7.0, 0.87, 0.79],
  'sky-podium-stone':  [0xa29681, 0xd1c4ab, 0x8e897d, 4.4, 0.92, 0.80],
  'sky-pavilion': [0x526c65, 0x98a098, 0x52625b, 3.8, 0.84, 0.77],
} as const;

export type SkylineFinish = keyof typeof profiles;
export function isSkylineFinish(value: unknown): value is SkylineFinish {
  return typeof value === 'string' && Object.hasOwn(profiles, value);
}

export function isSlopedSkyline(finish: SkylineFinish) {
  return finish === 'sky-bocom-high' || finish === 'sky-bocom-low' || finish === 'sky-ifc';
}

function inset(rings: Rings, scale: number): Rings {
  const outer = rings[0]!;
  if (rings.length !== 1) return rings;
  // Scale about the centre only for convex footprints. Concave podiums retain their exact outlines.
  let direction = 0;
  for (let i = 0; i < outer.length; i++) {
    const [x, z] = outer[i]!;
    const [ax, az] = outer[(i + 1) % outer.length]!;
    const [bx, bz] = outer[(i + 2) % outer.length]!;
    const turn = (ax - x) * (bz - az) - (az - z) * (bx - ax);
    if (Math.abs(turn) < 0.03) continue;
    if (direction && Math.sign(turn) !== direction) return rings;
    direction = Math.sign(turn);
  }
  const [cx, cz] = outer.reduce<Point>(([x, z], [px, pz]) => [x + px / outer.length, z + pz / outer.length], [0, 0]);
  return [outer.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale])];
}

/** Use the same podium and rooftop setbacks for drawing and swept building contact. */
export function skylineVolumes(rings: Rings, height: number, base: number, finish: SkylineFinish) {
  const [, , , , shoulder, cap] = profiles[finish];
  if (shoulder === 1 || isSlopedSkyline(finish)) return [{ rings, base, roof: base + height }];
  const bodyTop = base + height * shoulder;
  const upper = inset(rings, finish === 'sky-bronze' ? 1 : 0.91);
  const crown = inset(rings, cap);
  if (upper === rings) return [{ rings, base, roof: base + height }];
  const crownBase = bodyTop + (base + height - bodyTop) * 0.64;
  return [
    { rings, base, roof: bodyTop },
    { rings: upper, base: bodyTop, roof: crownBase },
    { rings: crown, base: crownBase, roof: base + height },
  ];
}

export function createSkylineBuilding(rings: Rings, height: number, base: number, finish: SkylineFinish) {
  const [glass, trim, roof, pitch] = profiles[finish];
  const model = new VertexColorMesh();
  const isTall = height >= 55;
  const podium = finish === 'sky-podium' || finish === 'sky-podium-retail' || finish === 'sky-podium-stone';
  const retail = finish === 'sky-podium-retail';
  const stone = finish === 'sky-podium-stone';
  const railGlass = finish === 'sky-banded' || finish === 'sky-home';
  const softRib = new Color(trim).lerp(new Color(glass), railGlass ? 0.25 : 0.56).getHex();
  const shade = new Color(glass).multiplyScalar(0.78).getHex();
  for (const [section, volume] of skylineVolumes(rings, height, base, finish).entries()) {
    const h = volume.roof - volume.base;
    const shape = polygonShape(volume.rings);
    const solid = new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, volume.base, 0);
    model.add(section === 2 ? trim : glass, solid);
    const coping = new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, volume.roof + 0.012, 0);
    model.add(roof, coping);

    for (const ring of volume.rings) {
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i]!, [endX, endZ] = ring[(i + 1) % ring.length]!;
        const length = Math.hypot(endX - x, endZ - z);
        if (length < 3) continue;
        const angle = Math.atan2(z - endZ, endX - x);
        function strip(finishColor: number, position: number, bottom: number, width: number, rise: number, depth: number) {
          model.add(finishColor, new BoxGeometry(width, rise, depth)
            .translate(position - length / 2, bottom + rise / 2, 0)
            .rotateY(angle).translate((x + endX) / 2, volume.base, (z + endZ) / 2));
        }
        // Narrow vertical bays and larger mechanical-floor bands read clearly in motion.
        const bays = Math.max(1, Math.round(length / (finish === 'sky-bronze' ? 1.65 : pitch)));
        const spacing = length / bays;
        if (finish === 'sky-ifc' || finish === 'sky-stone-grid') {
          const grid = finish === 'sky-stone-grid';
          const story = h / Math.max(1, Math.round(h / (grid ? 4.4 : 4.1)));
          for (let y = story; y < h - 1; y += story) {
            strip(grid ? trim : softRib, length / 2, y, length, 0.52, 0.26);
          }
          for (let bay = 0; bay <= bays; bay++) {
            strip(grid ? trim : softRib, bay * spacing, 0, grid ? 0.92 : 0.18, h, 0.38);
          }
          if (!grid) {
            strip(0x405d6a, length / 2, h - 8.8, length, 8.0, 0.36);
            for (const fraction of [0.28, 0.61, 0.82]) {
              strip(0x3e6578, length / 2, h * fraction, length, 2.4, 0.30);
            }
          }
          strip(trim, length / 2, h - 0.85, length, 0.85, 0.39);
          continue;
        }
        if (podium && section === 0) {
          // Low wings need a visible ground floor and a separate roof edge at low approach angles.
          const floors = Math.max(1, Math.round(h / (retail ? 5.3 : 4.4)));
          const floorRise = h / floors;
          const plinth = Math.min(0.65, floorRise * 0.22);
          strip(roof, length / 2, 0, length, plinth, 0.23);
          for (let floor = 0; floor < floors; floor++) {
            const level = floor * floorRise;
            const sill = floor === 0 ? plinth + 0.14 : Math.min(0.70, floorRise * 0.19);
            for (let bay = 0; bay < bays; bay++) {
              const center = spacing * (bay + 0.5);
              const glazing = stone ? 0x56646a : retail && bay % 3 === 2 ? 0x607b85 : 0x466673;
              strip(glazing, center, level + sill, spacing * (stone ? 0.59 : 0.79),
                (floorRise - sill) * (floor === 0 ? 0.85 : 0.74), 0.18);
              if (!stone && (retail || floor === 0)) {
                strip(softRib, center, level + sill, Math.min(0.16, spacing * 0.05),
                  (floorRise - sill) * (floor === 0 ? 0.85 : 0.74), 0.26);
              }
            }
            if (floor > 0) strip(trim, length / 2, level - 0.13, length, retail ? 0.47 : 0.28, 0.31);
          }
          strip(trim, length / 2, h - Math.min(0.8, floorRise * 0.2), length, Math.min(0.8, floorRise * 0.2), 0.5);
          if (retail && length > 20 && floors > 1) {
            strip(0xb0b8b3, length / 2, floorRise * 0.90, length * 0.52, 0.30, 2.7);
          }
          continue;
        }
        for (let bay = 0; bay < bays; bay++) {
          const position = (bay + 0.5) * spacing;
          if (finish === 'sky-bronze' && section === 0) {
            const y = h * (0.29 + Math.abs(bay % 8 - 4) * 0.022);
            model.add(bay % 3 === 0 ? 0xa6784e : trim, new CylinderGeometry(0.32, 0.32, h * 0.87 - y, 6)
              .translate(position - length / 2, (h * 0.87 + y) / 2, 0.12)
              .rotateY(angle).translate((x + endX) / 2, volume.base, (z + endZ) / 2));
          } else if (finish === 'sky-pavilion') {
            strip(0x839692, position, h * 0.20, spacing * 0.80, h * 0.44, 0.18);
          } else {
            const isStone = finish === 'sky-home' || finish === 'sky-mansard' || finish === 'sky-hotel';
            const rib = isStone ? spacing * 0.17 : Math.min(0.49, spacing * 0.12);
            strip(isStone ? trim : softRib, position, h * 0.04, rib, h * 0.91, isStone ? 0.40 : 0.20);
            if (isTall && !isStone && section === 0 && bay % 4 === 1) {
              strip(shade, position + spacing * 0.24, h * 0.11, spacing * 0.38, h * 0.78, 0.11);
            }
          }
        }
        if (section === 0) {
          const interval = railGlass ? (isTall ? 7.2 : 5.4) : (isTall ? 11.2 : 5.8);
          for (let level = interval; level < h - 1; level += interval) {
            strip(railGlass ? trim : softRib, length / 2, level, length,
              finish === 'sky-home' ? 0.85 : 0.34, railGlass ? 0.42 : 0.29);
          }
          if (isTall && length > 8) {
            for (const level of [0.12, 0.53, 0.90]) {
              strip(shade, length / 2, h * level, length, Math.min(1.95, h * 0.026), 0.36);
            }
          }
          strip(trim, length / 2, Math.max(0.35, h - 1.1), length, 0.78, 0.46);
        }
      }
    }
  }
  const geometry = model.build();
  if (isSlopedSkyline(finish)) {
    const bearing = (finish === 'sky-ifc' ? 345 : finish === 'sky-bocom-high' ? 303.7 : 123.7) * Math.PI / 180;
    const roofRise = finish === 'sky-ifc' ? 8.5 : finish === 'sky-bocom-high' ? 35 : 25.8;
    const along = (x: number, z: number) => x * Math.sin(bearing) - z * Math.cos(bearing);
    const distances = rings[0]!.map(([x, z]) => along(x, z));
    const start = Math.min(...distances), span = Math.max(...distances) - start;
    const vertices = geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const excess = Math.max(0, vertices.getY(i) - (base + height - roofRise));
      const fraction = Math.min(1, Math.max(0, (along(vertices.getX(i), vertices.getZ(i)) - start) / span));
      vertices.setY(i, vertices.getY(i) - excess * (1 - fraction));
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}
