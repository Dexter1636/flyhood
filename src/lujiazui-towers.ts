import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Shape,
} from 'three';
import { VertexColorMesh } from './scene-mesh.ts';
import { towerGlazing } from './tower-glazing.ts';

type Point = readonly [x: number, y: number, z: number];

export function createShanghaiTower(): Mesh {
  const section = new Shape();
  section.moveTo(0, -1);
  section.bezierCurveTo(0.48, -1, 1.03, 0.12, 0.86, 0.49);
  section.bezierCurveTo(0.64, 0.94, -0.64, 0.94, -0.86, 0.49);
  section.bezierCurveTo(-1.03, 0.12, -0.48, -1, 0, -1);

  const height = 632;
  const points = section.getSpacedPoints(60);
  const stride = points.length;
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const glass = new Color(0x87a8b1), seam = new Color(0xc4d1d1);
  const service = new Color(0x596d76), lobby = new Color(0x54727c), color = new Color();
  // Narrow service bands separate the occupied zones. The upper shell rises around a recessed roof.
  const bands = [74, 140, 206, 273, 340, 407, 474, 541, 599];
  const lobbySills = [0.5, 4.4, 8.8, 13.2, 17.6, 21.8];
  const levels = [...new Set([0, ...lobbySills.flatMap(y => [y - 0.16, y, y + 0.5, y + 0.66]), 25,
    ...Array.from({ length: 50 }, (_, i) => 30 + i * 12),
    ...bands.flatMap(y => [y - 1, y, y + 3.2, y + 4.2]), 623, height])].sort((a, b) => a - b);

  function ring(y: number, inset = 0) {
    const t = y / height;
    const radius = 47 * (1 - 0.39 * t) - inset;
    const rotation = Math.PI / 8 - 2 * Math.PI / 3 * t;
    const zone = bands.some(level => y >= level && y <= level + 3.2);
    const crown = Math.max(0, (y - 574) / (height - 574));
    for (let side = 0; side < stride; side++) {
      const point = points[side]!;
      const x = radius * (point.x * Math.cos(rotation) - point.y * Math.sin(rotation));
      const z = radius * (point.x * Math.sin(rotation) + point.y * Math.cos(rotation));
      const level = y - crown * (point.y + 1) * 18;
      positions.push(x, inset ? 590 : level, z);
      const edge = Math.min(side, stride - 1 - side);
      const crease = Math.max(0, 1 - edge / 5);
      const sill = lobbySills.some(bottom => y >= bottom && y <= bottom + 0.5);
      color.copy(sill ? seam : y < 22 ? lobby : zone ? service : glass).lerp(seam, crease * 0.75);
      const reflection = Math.cos(2 * Math.PI * side / (stride - 1) - rotation - 0.8);
      color.multiplyScalar(0.93 + 0.21 * Math.max(0, reflection) ** 5);
      colors.push(color.r, color.g, color.b);
      uv.push(side / (stride - 1) * 27, level / 16.8);
    }
  }

  levels.forEach(y => ring(y));
  for (let i = 0; i < levels.length - 1; i++) {
    for (let side = 0; side < stride - 1; side++) {
      const bottom = i * stride + side;
      indices.push(bottom, bottom + stride, bottom + 1, bottom + 1, bottom + stride, bottom + stride + 1);
    }
  }
  const curtainCount = indices.length;
  const rim = (levels.length - 1) * stride;
  const roof = rim + stride;
  ring(height, 2.2);
  const center = positions.length / 3;
  positions.push(0, 590, 0);
  colors.push(0.32, 0.38, 0.41);
  uv.push(0, 0);
  for (let side = 0; side < stride - 1; side++) {
    indices.push(rim + side, roof + side, rim + side + 1, rim + side + 1, roof + side, roof + side + 1);
    indices.push(center, roof + side + 1, roof + side);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.addGroup(0, curtainCount, 0);
  geometry.addGroup(curtainCount, indices.length - curtainCount, 1);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let start = 0; start < roof + stride; start += stride) {
    const end = start + stride - 1;
    const x = normals.getX(start) + normals.getX(end);
    const y = normals.getY(start) + normals.getY(end);
    const z = normals.getZ(start) + normals.getZ(end);
    const length = Math.hypot(x, y, z) || 1;
    normals.setXYZ(start, x / length, y / length, z / length);
    normals.setXYZ(end, x / length, y / length, z / length);
  }
  return new Mesh(geometry, [
    towerGlazing({ vertexColors: true, column: 191, sill: 160, spandrel: 199, variation: 21, roughness: 0.46 }),
    new MeshStandardMaterial({ color: 0x9caaad, roughness: 0.66 }),
  ]);
}

/** Add facade quads with flat normals at edges and UVs continuous up each elevation. */
class Facade {
  private readonly positions: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];

  quad(a: Point, b: Point, c: Point, d: Point, across: 0 | 2, baySpan: number, floorSpan: number): void {
    const start = this.positions.length / 3;
    for (const point of [a, b, c, d]) {
      this.positions.push(...point);
      this.uv.push(point[across] / baySpan, point[1] / floorSpan);
    }
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

export function createWorldFinancialCenter(): Group {
  const tower = new Group();
  tower.rotation.y = -Math.PI / 4;
  const glass = new Facade(), edges = new Facade(), reveals = new Facade(), shutters = new Facade();
  const levels = [
    { y: 0, x: 30, z: 30, opening: 0 }, { y: 3, x: 30, z: 30, opening: 0 },
    { y: 19, x: 29.9, z: 29.6, opening: 0 }, { y: 162, x: 29.5, z: 26.7, opening: 0 },
    { y: 315, x: 28.5, z: 19.8, opening: 0 }, { y: 400, x: 27, z: 13.3, opening: 0 },
    { y: 426, x: 26.6, z: 10.6, opening: 15.6 }, { y: 472, x: 25.8, z: 7.9, opening: 21.2 },
    { y: 490, x: 25.1, z: 6.5, opening: 0 }, { y: 492, x: 25, z: 6.4, opening: 0 },
  ];
  const last = levels.at(-1)!;
  const corner = (level: typeof last, x: number, z: number): Point => [x * level.x, level.y, z * level.z];
  const roof = (level: typeof last) => [
    corner(level, -1, -1), corner(level, -1, 1), corner(level, 1, 1), corner(level, 1, -1),
  ] as const;
  reveals.quad(...roof(last), 0, 12, 16);
  const [baseA, baseB, baseC, baseD] = roof(levels[0]!);
  reveals.quad(baseD, baseC, baseB, baseA, 0, 12, 16);

  for (let i = 1; i < levels.length; i++) {
    const bottom = levels[i - 1]!, top = levels[i]!;
    const open = top.opening > 0 && bottom.opening > 0;
    const facade = i === 1 || top === last ? reveals : glass;
    for (const sign of [-1, 1]) {
      const at = (level: typeof last, x: number): Point => [x * -sign, level.y, sign * level.z];
      // Keep the aperture, its underside and the inner jambs in the solid geometry.
      const panel = (lowLeft: number, highLeft: number, lowRight: number, highRight: number) =>
        facade.quad(at(bottom, lowLeft), at(top, highLeft), at(top, highRight), at(bottom, lowRight), 0, 10.4, 16.8);
      if (open) {
        panel(-bottom.x, -top.x, -bottom.opening, -top.opening);
        panel(bottom.opening, top.opening, bottom.x, top.x);
      } else {
        panel(-bottom.x, -top.x, bottom.x, top.x);
      }
      edges.quad(corner(bottom, sign, -sign), corner(top, sign, -sign),
        corner(top, sign, sign), corner(bottom, sign, sign), 2, 10.4, 16.8);
      for (const y of [70, 122, 185, 245, 310, 362, 410, 477]) {
        if (y < bottom.y || y + 1.7 > top.y) continue;
        const vent = (height: number, x: number): Point => {
          const t = (height - bottom.y) / (top.y - bottom.y);
          return [x * -sign, height, sign * (bottom.z + (top.z - bottom.z) * t + 0.08)];
        };
        const half = y === 477 ? 18.5 : 19;
        shutters.quad(vent(y, -half), vent(y + 1.7, -half), vent(y + 1.7, half), vent(y, half), 0, 10.4, 16.8);
      }
    }
    if (open) {
      const inner = (level: typeof last, sign: number, front: number): Point => [sign * level.opening, level.y, front * level.z];
      reveals.quad(inner(bottom, -1, -1), inner(top, -1, -1), inner(top, -1, 1), inner(bottom, -1, 1), 2, 12, 16);
      reveals.quad(inner(bottom, 1, 1), inner(top, 1, 1), inner(top, 1, -1), inner(bottom, 1, -1), 2, 12, 16);
      reveals.quad(inner(bottom, -1, -1), inner(bottom, -1, 1), inner(bottom, 1, 1), inner(bottom, 1, -1), 0, 12, 16);
      reveals.quad(inner(top, -1, 1), inner(top, -1, -1), inner(top, 1, -1), inner(top, 1, 1), 0, 12, 16);
    }
  }

  const blueGlass = towerGlazing({ color: 0x708d9f, column: 164, sill: 180, spandrel: 197, variation: 13, roughness: 0.49 });
  const silverGlass = blueGlass.clone();
  silverGlass.color.setHex(0x8b9da8);
  tower.add(new Mesh(glass.build(), blueGlass), new Mesh(edges.build(), silverGlass),
    new Mesh(reveals.build(), new MeshStandardMaterial({ color: 0x89989e, roughness: 0.64 })),
    new Mesh(shutters.build(), new MeshStandardMaterial({ color: 0x536678, roughness: 0.75 })));
  return tower;
}

export function createJinMao(): Group {
  const tower = new Group();
  tower.rotation.y = Math.PI / 4;
  const silver = 0xb5bebd, shadow = 0x818e94, crown = 0xbcc2bb;
  const trim = new VertexColorMesh(), facade = new Facade();
  const outline = [
    [-0.68, -1], [0.68, -1], [1, -0.68], [1, 0.68],
    [0.68, 1], [-0.68, 1], [-1, 0.68], [-1, -0.68],
  ] as const;
  const section = (half: number, y: number) => outline.map(([x, z]): Point => [half * x, y, half * z]);

  function octagon(half: number, low: number, high: number, color: number, upper = half) {
    // Alternate shallow diagonal edges and long straight faces as on the octagonal shaft.
    const geometry = new CylinderGeometry(upper, half, high - low, 8);
    const points = geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i);
      if (x !== 0 || z !== 0) {
        const side = (Math.round(Math.atan2(x, z) / (Math.PI / 4)) + 8) % 8;
        const point = outline[(4 - side + 8) % 8]!;
        const radius = points.getY(i) > 0 ? upper : half;
        points.setX(i, point[0] * radius);
        points.setZ(i, point[1] * radius);
      }
    }
    geometry.computeVertexNormals();
    trim.add(color, geometry.translate(0, (low + high) / 2, 0));
  }

  function glazedTier(half: number, low: number, high: number, divisions: number, rhythm: number) {
    const lower = section(half, low), upper = section(half, high);
    for (let side = 0; side < outline.length; side++) {
      const next = (side + 1) % outline.length;
      const a = lower[side]!, d = lower[next]!;
      facade.quad(a, upper[side]!, upper[next]!, d, side === 2 || side === 3 || side === 6 || side === 7 ? 2 : 0, 8, 16.8);
      for (let i = 0; i < divisions; i++) {
        const t = i / divisions;
        const x = a[0] + (d[0] - a[0]) * t;
        const z = a[2] + (d[2] - a[2]) * t;
        const corner = i === 0;
        trim.add(corner ? silver : shadow, new CylinderGeometry(corner ? 0.95 : 0.38, corner ? 0.95 : 0.38,
          high - low, 4).translate(x, (low + high) / 2, z));
      }
    }
    for (let y = low + rhythm; y < high - 2; y += rhythm) octagon(half + 0.32, y, y + 0.35, silver);
  }

  octagon(38.5, 0, 0.75, silver);
  glazedTier(37.9, 0.75, 13.6, 4, 4.2);
  octagon(38.5, 13.6, 15, silver);
  const tiers = [
    [85, 29.5], [148, 27], [203, 24.7], [250, 22.3],
    [292, 19.9], [328, 17.6], [358, 15.2], [377, 12.5],
  ] as const;
  let bottom = 15;
  for (const [top, half] of tiers) {
    glazedTier(half, bottom, top - 1.5, 3, 11.8);
    // The projecting corner piers catch light independently of the recessed glazing.
    for (let side = 0; side < 4; side++) {
      const rotation = side * Math.PI / 2;
      for (const offset of [-0.57, 0.57]) {
        const x = offset * half;
        const pierHeight = top - bottom - 1.8;
        trim.add(shadow, new BoxGeometry(2.45, pierHeight, 2.6)
          .translate(x, bottom + pierHeight / 2, half + 0.65).rotateY(rotation));
        trim.add(silver, new BoxGeometry(0.7, pierHeight, 0.8)
          .translate(x, bottom + pierHeight / 2, half + 2).rotateY(rotation));
        trim.add(silver, new BoxGeometry(2.9, 1, 2.7)
          .translate(x, top - 1.25, half + 0.9).rotateY(rotation));
      }
    }
    octagon(half + 0.9, top - 1.5, top - 0.9, silver);
    octagon(half + 0.9, top - 0.9, top, crown, half - 0.1);
    bottom = top;
  }
  for (const [low, high, radius, upper] of [
    [377, 383, 12.6, 10.3], [383, 389, 10.7, 7.6], [389, 394, 8.1, 5.3],
    [394, 399, 5.8, 3.3], [399, 405, 3.7, 1.65], [405, 410, 1.75, 1.1], [410, 420.5, 1.1, 0.25],
  ] as const) {
    octagon(radius, low, high, crown, upper);
    octagon(radius + 0.45, low, low + 0.55, silver, radius);
    if (low < 399) {
      for (let side = 0; side < 4; side++) {
        trim.add(silver, new BoxGeometry(1.1, high - low, 1.25)
          .translate(radius * 0.54, (low + high) / 2, (radius + upper) / 2).rotateY(side * Math.PI / 2));
      }
    }
  }
  tower.add(
    new Mesh(facade.build(), towerGlazing({ color: 0x79888e, column: 243, sill: 223, spandrel: 183, variation: 34, roughness: 0.54 })),
    new Mesh(trim.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })),
  );
  return tower;
}
