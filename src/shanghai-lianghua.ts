import { BoxGeometry, type BufferGeometry, ExtrudeGeometry, PlaneGeometry, ShapeGeometry } from 'three';
import { polygonShape, type Point, type Rings } from './map-shape.ts';
import { VertexColorMesh } from './scene-mesh.ts';

const finishes = ['lianghua-east', 'lianghua-west', 'xinhong-sports', 'xinhong-library', 'xinhong-annex'] as const;
export type LianghuaFinish = typeof finishes[number];

export function isLianghuaFinish(value: unknown): value is LianghuaFinish {
  return finishes.some(finish => finish === value);
}

// Roof outlines in metres east and south of the corresponding footprint bounds.
const westCrescent: Point[] = [
  [86.7, 40.9], [81.3, 44.5], [75, 50.2], [69.1, 57.1], [64.8, 64.5], [61.4, 73.1],
  [59.2, 81.7], [58.6, 90.4], [59.7, 99.9], [62.9, 109.4], [66.9, 117.7], [73, 125.6],
  [80.4, 132.3], [88.2, 137], [90.5, 145.3], [81.4, 144.3], [68.3, 137.5], [58.1, 128.3],
  [49.1, 116.6], [43.5, 104.6], [41.2, 90.9], [42.7, 78.2], [47, 66.3], [53.8, 55.7],
  [62.6, 46.7], [73.5, 38.2],
];
const westGarden: Point[] = [
  [65.8, 56.7], [61.5, 64], [57.6, 73.4], [55.5, 81.7], [55.3, 90.7], [56.4, 99.8],
  [59.6, 108.5], [63.2, 116.4], [68.9, 123.9], [75.8, 130.2], [81.2, 131.5], [77, 136],
  [71.6, 134.3], [62.6, 127.5], [55.3, 117.5], [49.3, 105.5], [46.6, 93.1], [47.6, 83.2],
  [50.2, 73.3], [55.7, 62.7], [63.3, 53.3], [69.2, 46.8], [72.1, 49.7],
];
const westWings = [
  { ring: [[36.1, 44.2], [51.1, 42], [68.3, 29.1], [65.2, 12.5], [51.2, 8.5]], top: 17.8, floors: 3 },
  { ring: [[40.1, 82.7], [47.4, 65.4], [58.9, 48.7], [49.8, 43.6], [34.5, 47.3], [21.4, 77.9]], top: 27.6, floors: 5 },
  { ring: [[15.8, 124.7], [39.8, 127.6], [53.7, 142.6], [46.8, 160.3], [20, 148.3], [11, 141.6]], top: 24, floors: 4 },
] as const;
const eastNorth: Point[] = [
  [53.5, 67.4], [76.4, 56.2], [83.8, 38.6], [3.8, 11.4], [4, 20.3], [7.4, 38],
  [18.6, 43.5], [26.8, 50.4], [32, 59.4], [33.2, 64.4],
];
const eastSouth: Point[] = [
  [23.4, 109.4], [26.8, 135], [38.3, 141.3], [52.7, 116.4], [67.5, 72.5],
  [35.8, 78.5], [34.9, 90.1], [29, 103.1],
];
const sportsNorth: Point[] = [[29.1, 30.5], [59.5, 23.2], [57.7, 2.5], [17.3, 8.1], [10.6, 24.1]];
const sportsSouth: Point[] = [[32.4, 32.7], [63.6, 26.9], [79.1, 125.7], [64.5, 128.4], [58.4, 67.7], [29.2, 51.2]];

const stone = 0xd3cec1;
const pale = 0xe0ddd5;
const trim = 0xbdb6a7;
const dark = 0x424e50;
const glass = 0x627c83;
const darkGlass = 0x4c626a;
const roofGray = 0x656861;

export function createLianghuaBuildingGeometry(rings: Rings, height: number, base: number,
  finish: LianghuaFinish): BufferGeometry {
  const mesh = new VertexColorMesh();
  const outer = rings[0]!;
  const west = Math.min(...outer.map(([x]) => x));
  const north = Math.min(...outer.map(([, z]) => z));
  const locate = (profile: readonly Point[]): Point[] => profile.map(([x, z]) => [x + west, z + north]);

  function volume(outline: Rings, bottom: number, top: number, color: number): void {
    mesh.add(color, new ExtrudeGeometry(polygonShape(outline), { depth: top - bottom, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, base + bottom, 0));
  }

  function surface(ring: readonly Point[], y: number, color: number): void {
    mesh.add(color, new ShapeGeometry(polygonShape([ring])).rotateX(-Math.PI / 2).translate(0, base + y, 0));
  }

  function rail(from: Point, to: Point, y: number, rise: number, width: number, color: number): void {
    const dx = to[0] - from[0], dz = to[1] - from[1];
    mesh.add(color, new BoxGeometry(Math.hypot(dx, dz) + width * 0.25, rise, width)
      .rotateY(Math.atan2(-dz, dx)).translate((from[0] + to[0]) / 2, base + y, (from[1] + to[1]) / 2));
  }

  function rim(ring: readonly Point[], y: number, color: number): void {
    for (const [i, point] of ring.entries()) rail(point, ring[(i + 1) % ring.length]!, y, 0.38, 0.32, color);
  }

  function windows(ring: readonly Point[], bottom: number, top: number, floors: number,
    bayWidth: number, coverage: number, color: number): void {
    const area = ring.reduce((sum, [x, z], i) => {
      const [endX, endZ] = ring[(i + 1) % ring.length]!;
      return sum + x * endZ - z * endX;
    }, 0);
    const outward = area < 0 ? 1 : -1;
    const floorHeight = (top - bottom) / floors;
    for (const [i, [x, z]] of ring.entries()) {
      const [endX, endZ] = ring[(i + 1) % ring.length]!;
      const dx = endX - x, dz = endZ - z;
      const length = Math.hypot(dx, dz);
      if (length < 1.25) continue;
      const panes = Math.max(1, Math.round(length / bayWidth));
      const spacing = length / panes;
      const rotation = Math.atan2(-dz, dx) + (outward < 0 ? Math.PI : 0);
      for (let pane = 0; pane < panes; pane++) {
        const fraction = (pane + 0.5) / panes;
        const px = x + dx * fraction - outward * dz / length * 0.035;
        const pz = z + dz * fraction + outward * dx / length * 0.035;
        for (let floor = 0; floor < floors; floor++) {
          mesh.add(color, new PlaneGeometry(spacing * coverage, floorHeight * 0.70).rotateY(rotation)
            .translate(px, base + bottom + (floor + 0.52) * floorHeight, pz));
        }
      }
    }
  }

  function flatRoof(ring: readonly Point[], top: number, color: number): void {
    surface(ring, top + 0.015, color);
    rim(ring, top + 0.19, trim);
  }

  function roundEnd(center: Point, radius: number, podium: number, top: number): void {
    const [x, z] = center;
    const circle = (r: number): Point[] => Array.from({ length: 24 }, (_, index) => {
      const theta = index * Math.PI / 12;
      return [x + r * Math.cos(theta), z + r * Math.sin(theta)];
    });
    const ring = circle(radius);
    volume([ring], podium, top, glass);
    const floors = 4;
    for (let i = 0; i < floors; i++) {
      const level = podium + (top - podium) * i / floors;
      volume([circle(radius + 0.26)], level, level + 0.52, pale);
    }
    windows(ring, podium, top, floors, 2, 0.84, darkGlass);
    volume([circle(radius + 0.32)], top, top + 0.72, pale);
    surface(circle(radius * 0.77), top + 0.74, roofGray);
  }

  if (finish === 'lianghua-west') {
    const podium = 8.6;
    volume(rings, -0.45, podium, stone);
    flatRoof(outer, podium, trim);
    windows(outer, 0.25, podium - 0.1, 2, 4.1, 0.76, glass);
    const crescent = locate(westCrescent);
    const crescentTop = 20.2;
    volume([crescent], podium, crescentTop, pale);
    flatRoof(crescent, crescentTop, stone);
    surface(locate(westGarden), crescentTop + 0.03, 0x758c74);
    for (const path of [[[52.9, 68], [59.7, 70.1]], [[47.5, 85.7], [55.6, 87.4]],
      [[48.2, 104.1], [57.6, 103.5]], [[56.2, 118.6], [64.5, 117.8]], [[69.5, 131.4], [75.4, 129.7]]] as const) {
      const [from, to] = locate(path);
      rail(from!, to!, crescentTop + 0.045, 0.035, 1.1, stone);
    }
    windows(crescent, podium, crescentTop, 3, 3.4, 0.71, darkGlass);
    for (const wing of westWings) {
      const ring = locate(wing.ring);
      volume([ring], podium, wing.top, pale);
      flatRoof(ring, wing.top, wing.top > 25 ? roofGray : stone);
      windows(ring, podium, wing.top, wing.floors, 3.1, 0.68, darkGlass);
    }
    const [northEnd, southEnd] = locate([[67.7, 12.6], [85.6, 171.2]]);
    roundEnd(northEnd!, 7.3, 1.2, 20.6);
    roundEnd(southEnd!, 8.3, 1.2, 20.6);
    // Two covered walkways cross Shenbin Road from the west podium.
    const crossings = [
      [[84.3, 38.4], [95.1, 35.3], [106.3, 34.2], [124.1, 34.1]],
      [[94.2, 146.2], [109.1, 148], [129.9, 145.9], [144.5, 140.3]],
    ] as const;
    for (const crossing of crossings) {
      const nodes = locate(crossing);
      const halfWidth = 2.75;
      const sides = [-halfWidth, halfWidth].map(offset => nodes.map(([x, z], i): Point => {
        const before = nodes[Math.max(0, i - 1)]!, after = nodes[Math.min(nodes.length - 1, i + 1)]!;
        const dx = after[0] - before[0], dz = after[1] - before[1];
        const length = Math.hypot(dx, dz);
        return [x - dz * offset / length, z + dx * offset / length];
      }));
      const deck = [...sides[0]!, ...sides[1]!.reverse()];
      volume([deck], 6.7, 7.2, trim);
      volume([deck], 7.2, 9.75, glass);
      volume([deck], 9.75, 10.2, pale);
      windows(deck, 7.2, 9.75, 1, 3, 0.81, darkGlass);
    }
  } else if (finish === 'lianghua-east') {
    const podium = 10.4;
    volume(rings, -0.45, podium, stone);
    flatRoof(outer, podium, stone);
    windows(outer, 0.3, podium - 0.1, 2, 4.3, 0.73, glass);
    const volumes = [
      { ring: locate(eastNorth), top: height - 0.38, roof: 0xafab9b, floors: 3 },
      { ring: locate(eastSouth), top: 19.3, roof: 0x92887a, floors: 2 },
    ];
    for (const part of volumes) {
      volume([part.ring], podium, part.top, pale);
      flatRoof(part.ring, part.top, part.roof);
      windows(part.ring, podium, part.top, part.floors, 4.8, 0.64, dark);
    }
    const lights = [
      { ring: [[34.1, 37.4], [55, 47.6], [48.8, 60.4], [28.7, 54.9]], top: height - 0.34, width: 4.2 },
      { ring: [[32.9, 110.8], [44.9, 113.8], [39.3, 126.9], [29, 123.5]], top: 19.34, width: 3.4 },
    ] as const;
    for (const light of lights) {
      const ring = locate(light.ring);
      surface(ring, light.top, glass);
      rim(ring, light.top + 0.15, trim);
      const [a, b, c, d] = ring as [Point, Point, Point, Point];
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / light.width);
      for (let i = 1; i < count; i++) {
        const t = i / count;
        rail([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
          [d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t], light.top + 0.07, 0.14, 0.21, trim);
      }
    }
    const entrance = locate([[35.3, 143.8], [46.6, 136.9], [40.2, 152.9], [30.6, 156.9]]);
    volume([entrance], podium, podium + 1.5, pale);
  } else if (finish === 'xinhong-sports') {
    const podium = 8.6;
    volume(rings, -0.45, podium, 0xb8a89a);
    flatRoof(outer, podium, trim);
    windows(outer, 0.4, podium - 0.1, 2, 4.1, 0.73, glass);
    for (const [outline, top] of [[sportsNorth, height - 0.38], [sportsSouth, 11.5]] as const) {
      const ring = locate(outline);
      volume([ring], podium, top, stone);
      flatRoof(ring, top, roofGray);
      windows(ring, podium, top, 1, 4.8, 0.65, dark);
    }
    for (const z of [77, 88, 99, 110, 121]) {
      const x = (z - 68) * 0.14;
      const [from, to] = locate([[60 + x, z + 1.1], [70.2 + x, z - 1.1]]);
      rail(from!, to!, 11.57, 0.11, 0.58, 0x7d7c73);
    }
  } else {
    const library = finish === 'xinhong-library';
    const wallTop = height - 0.38;
    volume(rings, -0.45, 0.95, 0x938777);
    volume(rings, 0.95, wallTop, library ? 0xd3c8b7 : 0xbab1a0);
    flatRoof(outer, wallTop, library ? 0x555851 : 0x867867);
    windows(outer, 0.95, wallTop, library ? 3 : 2, library ? 3.7 : 3.1, 0.66, darkGlass);
  }
  return mesh.build();
}
