import {
  BoxGeometry, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry,
} from 'three';
import { papiWhiteCount, runwayAxis, type Airport } from '../airport';
import type { Vector } from './dynamics';

export function createAirportLighting(airport: Airport) {
  const group = new Group();
  const body = new SphereGeometry(1, 8, 5);
  const support = new BoxGeometry(1, 1, 1);
  const white = new Color(0xfff5d6), red = new Color(0xed3c32);
  const green = new Color(0x72ffc4);
  const fixture = new Color(0xb17c48);
  const marker = new Object3D();
  const updates: Array<(eye: Vector) => void> = [];

  function instances(positions: readonly Vector[], color: Color, width: number, height: number,
    raise: number, structure = false): InstancedMesh {
    const mesh = new InstancedMesh(structure ? support : body, new MeshBasicMaterial({ color }), positions.length);
    for (const [index, [x, y, z]] of positions.entries()) {
      marker.position.set(x, y + raise, z);
      marker.scale.set(width, height, width);
      marker.updateMatrix();
      mesh.setMatrixAt(index, marker.matrix);
    }
    group.add(mesh);
    return mesh;
  }

  const masts: Vector[] = [];
  for (const runway of airport.runways) {
    for (const end of [0, 1] as const) {
      const { x, z, dx, dz } = runwayAxis({ runway, end });
      const ref = runway.refs[end];
      const plan = airport.details?.approaches[ref];
      if (!plan) continue;
      const inset = runway.thresholdInset ?? 0;
      const endInset = runway.endInset ?? 0;
      const threshold: Vector[] = [], endLights: Vector[] = [];
      for (let meter = -runway.width / 2 + 2; meter <= runway.width / 2 - 1; meter += 3) {
        threshold.push([x + dx * inset - dz * meter, airport.elevation, z + dz * inset + dx * meter]);
        endLights.push([x + dx * endInset - dz * meter, airport.elevation, z + dz * endInset + dx * meter]);
      }
      const arrival = instances(threshold, green, 0.44, 0.23, 0.23);
      const departure = instances(endLights, red, 0.44, 0.23, 0.23);
      const outside = ([atX, , atZ]: Vector) => (atX - x) * dx + (atZ - z) * dz < -0.05;
      const raised = plan.white.filter(outside);
      const insetWhite = plan.white.filter(point => !outside(point));
      const raisedRed = plan.red?.filter(outside) ?? [];
      const insetRed = plan.red?.filter(point => !outside(point)) ?? [];
      const approach = [
        instances(raised, white, 0.50, 0.31, 0.75),
        instances(insetWhite, white, 0.48, 0.23, 0.14),
        instances(raisedRed, red, 0.42, 0.23, 0.68),
        instances(insetRed, red, 0.41, 0.20, 0.14),
      ];
      masts.push(...raised, ...raisedRed);
      const papi = plan.papi && [...plan.papi].sort(([a, , b], [c, , d]) => (b - d) * dx - (a - c) * dz);
      const lamps = papi && instances(papi, new Color(0xffffff), 0.77, 0.37, 0.62);
      if (papi) instances(papi, fixture, 0.52, 0.62, 0.31, true);

      let previous = -1;
      const controller = papi?.[0];
      updates.push(([eyeX, eyeY, eyeZ]) => {
        const fromEnd = (eyeX - x) * dx + (eyeZ - z) * dz;
        const toThreshold = inset - fromEnd;
        arrival.visible = toThreshold >= 0;
        departure.visible = fromEnd > endInset;
        for (const lights of approach) lights.visible = lights.count > 0 && toThreshold >= -40;
        if (!lamps || !controller) return;
        const distance = -(eyeX - controller[0]) * dx - (eyeZ - controller[2]) * dz;
        const offset = Math.abs((eyeX - controller[0]) * dz - (eyeZ - controller[2]) * dx);
        lamps.visible = distance > 32 && distance < 3_200 && offset < 28 + distance * 0.26;
        if (!lamps.visible) return;
        const whites = papiWhiteCount(eyeY - controller[1] - 0.62, distance);
        if (whites === previous) return;
        previous = whites;
        for (let index = 0; index < 4; index++) lamps.setColorAt(index, index < whites ? white : red);
        lamps.instanceColor!.needsUpdate = true;
      });
    }
  }
  if (masts.length) instances(masts, fixture, 0.12, 0.7, 0.35, true);

  return { group, update(eye: Vector) { for (const update of updates) update(eye); } };
}
