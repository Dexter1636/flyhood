import { BoxGeometry, ExtrudeGeometry } from 'three';
import { terminalRoofDepth } from './airport';
import { polygonShape, type Rings } from './map-shape';
import { containsPoint } from './point-in-polygon';
import { SceneMesh } from './scene-mesh';

const terminalFinishes = [
  { glass: 0x536c74, fascia: 0xabaead, roof: 0x9ca8a8, frame: 0x87999b, spacing: 11,
    levels: [3.1, 7.3, 11.8], roofSpacing: 12, skylightEvery: 0, roofYaw: 0 },
  { glass: 0x57747d, fascia: 0xd3dbd8, roof: 0xc1cece, frame: 0xaebcba, spacing: 9,
    levels: [3.2, 9.6, 15.1], roofSpacing: 16, skylightEvery: 4, roofYaw: 0 },
  { glass: 0x4e6975, fascia: 0xd4d9d7, roof: 0xc6cbc8, frame: 0x96a6a7, spacing: 12,
    levels: [4, 10.4, 17], roofSpacing: 18, skylightEvery: 5, roofYaw: 0.30 },
  { glass: 0x547785, fascia: 0xe0e5df, roof: 0xd8dcd2, frame: 0xafbbbb, spacing: 11,
    levels: [4, 11, 18], roofSpacing: 19, skylightEvery: 2, roofYaw: 0.30 },
] as const;

export type TerminalFinish = 0 | 1 | 2 | 3;

export function isTerminalFinish(value: unknown): value is TerminalFinish {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < terminalFinishes.length;
}

export function createAirportTerminal(rings: Rings, ground: number, height: number, terminal: TerminalFinish,
  walls = [rings]) {
  const model = new SceneMesh();
  const profile = terminalFinishes[terminal];
  const roof = ground + height;

  function shell(outline: Rings, color: number, bottom: number, top: number): void {
    model.add(color, new ExtrudeGeometry(polygonShape(outline), { depth: top - bottom, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }

  for (const wall of walls) {
    shell(wall, 0x959c96, ground - 0.25, ground + 2.1);
    shell(wall, profile.glass, ground + 2.1, roof - terminalRoofDepth);
  }
  shell(rings, profile.roof, roof - terminalRoofDepth, roof - 0.55);

  function edges(contours: Rings, visit: (length: number, angle: number, x: number, z: number) => void) {
    for (const contour of contours) {
      for (const [index, [x, z]] of contour.entries()) {
        const [endX, endZ] = contour[(index + 1) % contour.length]!;
        const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
        if (length < 2) continue;
        visit(length, Math.atan2(-dz, dx), (x + endX) / 2, (z + endZ) / 2);
      }
    }
  }

  edges(rings, (length, angle, x, z) => {
    model.add(profile.fascia, new BoxGeometry(length + 0.25, 1.6, 1.8)
      .rotateY(angle).translate(x, roof - 1.36, z));
  });
  for (const wall of walls) {
    edges(wall, (length, angle, x, z) => {
      for (const level of profile.levels) {
        model.add(profile.fascia, new BoxGeometry(length + 0.22, 0.53, 0.6)
          .rotateY(angle).translate(x, ground + level, z));
      }
      if (length < 7) return;
      const divisions = Math.ceil(length / profile.spacing);
      for (let column = 1; column < divisions; column++) {
        const along = length * (column / divisions - 0.5);
        model.add(profile.frame, new BoxGeometry(0.52, height - 5.6, 0.43)
          .rotateY(angle).translate(x + along * Math.cos(angle), ground + height / 2 + 0.1,
            z - along * Math.sin(angle)));
      }
    });
  }

  // Follow the real branching footprint above the concourse. The seams and glazed
  // roof bands terminate inside it, including around the interior cut-outs.
  const { roofYaw, roofSpacing: spacing, skylightEvery } = profile;
  const cos = Math.cos(roofYaw), sin = Math.sin(roofYaw);
  const roofRings: Rings = roofYaw
    ? rings.map(ring => ring.map(([x, z]) => [x * cos - z * sin, x * sin + z * cos]))
    : rings;
  const ring = roofRings[0]!;
  const north = Math.min(...ring.map(([, z]) => z)), south = Math.max(...ring.map(([, z]) => z));
  for (let z = north + spacing, row = 0; z < south - 4; z += spacing, row++) {
    const crossings: number[] = [];
    for (const contour of roofRings) {
      for (const [index, [x, a]] of contour.entries()) {
        const [endX, b] = contour[(index + 1) % contour.length]!;
        if ((a > z) !== (b > z)) crossings.push(x + (endX - x) * (z - a) / (b - a));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index < crossings.length - 1; index++) {
      const left = crossings[index]!, right = crossings[index + 1]!;
      const centre = (left + right) / 2;
      if (right - left < 12 || !containsPoint(roofRings, centre, z)) continue;
      const skylight = skylightEvery > 0 && row % skylightEvery === 1;
      const width = right - left - 7;
      model.add(skylight ? 0x91adb1 : profile.fascia,
        new BoxGeometry(width, 0.45, skylight ? 3.0 : 0.72)
          .rotateY(roofYaw).translate(centre * cos + z * sin, roof - 0.35, z * cos - centre * sin));
    }
  }
  return model.build();
}
