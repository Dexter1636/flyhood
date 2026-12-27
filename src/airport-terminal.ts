import { BoxGeometry, ExtrudeGeometry } from 'three';
import { polygonShape, type Rings } from './map-shape';
import { containsPoint } from './point-in-polygon';
import { SceneMesh } from './scene-mesh';

const terminalFinishes = [
  { glass: 0x536c74, fascia: 0xabaead, roof: 0x9ca8a8, frame: 0x87999b, spacing: 11 },
  { glass: 0x57747d, fascia: 0xd3dbd8, roof: 0xc1cece, frame: 0xaebcba, spacing: 9 },
] as const;

export function createAirportTerminal(rings: Rings, ground: number, height: number, terminal: 0 | 1) {
  const model = new SceneMesh();
  const profile = terminalFinishes[terminal];
  const roof = ground + height;
  const ring = rings[0]!;

  function shell(color: number, bottom: number, top: number): void {
    model.add(color, new ExtrudeGeometry(polygonShape(rings), { depth: top - bottom, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }

  shell(0x959c96, ground - 0.25, ground + 2.1);
  shell(profile.glass, ground + 2.1, roof - 2.7);
  shell(profile.roof, roof - 2.7, roof - 0.55);

  for (const contour of rings) {
    for (const [index, [x, z]] of contour.entries()) {
      const [endX, endZ] = contour[(index + 1) % contour.length]!;
      const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
      if (length < 2) continue;
      const angle = Math.atan2(-dz, dx);
      const middleX = (x + endX) / 2, middleZ = (z + endZ) / 2;
      const levels = terminal === 1 ? [ground + 3.2, ground + 9.6, ground + 15.1] : [ground + 3.1, ground + 7.3, ground + 11.8];
      for (const y of levels) {
        model.add(profile.fascia, new BoxGeometry(length + 0.22, 0.53, 0.6)
          .rotateY(angle).translate(middleX, y, middleZ));
      }
      model.add(profile.fascia, new BoxGeometry(length + 0.25, 1.6, 1.8)
        .rotateY(angle).translate(middleX, roof - 1.36, middleZ));
      if (length < 7) continue;
      const divisions = Math.ceil(length / profile.spacing);
      for (let column = 1; column < divisions; column++) {
        const t = column / divisions;
        model.add(profile.frame, new BoxGeometry(0.52, height - 5.6, 0.43)
          .rotateY(angle).translate(x + t * dx, ground + height / 2 + 0.1, z + t * dz));
      }
    }
  }

  // Follow the real branching footprint above the concourse. The seams and glazed
  // roof bands terminate inside it, including around the interior cut-outs.
  const north = Math.min(...ring.map(([, z]) => z)), south = Math.max(...ring.map(([, z]) => z));
  const spacing = terminal === 1 ? 16 : 12;
  for (let z = north + spacing, row = 0; z < south - 4; z += spacing, row++) {
    const crossings: number[] = [];
    for (const contour of rings) {
      for (const [index, [x, a]] of contour.entries()) {
        const [endX, b] = contour[(index + 1) % contour.length]!;
        if ((a > z) !== (b > z)) crossings.push(x + (endX - x) * (z - a) / (b - a));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index < crossings.length - 1; index++) {
      const left = crossings[index]!, right = crossings[index + 1]!;
      const centre = (left + right) / 2;
      if (right - left < 12 || !containsPoint(rings, centre, z)) continue;
      const skylight = terminal === 1 && row % 4 === 1;
      model.box(skylight ? 0x91adb1 : profile.fascia, [centre, roof - 0.35, z],
        [right - left - 7, 0.45, skylight ? 3.0 : 0.72]);
    }
  }
  return model.build();
}
