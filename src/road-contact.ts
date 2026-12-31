import { Ray, Vector3 } from 'three';
import type { ElevatedRoads } from './elevated-roads.ts';
import { maxRoadGrade, type RoadContact, type RoadHeight, type Vector } from './flight/dynamics.ts';
import { SpatialBuckets } from './spatial-buckets.ts';

type Deck = NonNullable<ElevatedRoads['decks']>[number];
type Triangle = readonly [Vector3, Vector3, Vector3];
const tolerance = 1e-7;

function deckSection([corners, thickness]: Deck, x: number, z: number, road: boolean) {
  const world = ([dx, y, dz]: Vector) => new Vector3(x + dx, y, z + dz);
  const [a, b, c, d] = [world(corners[0]), world(corners[1]), world(corners[2]), world(corners[3])];
  const lower = (point: Vector3) => point.clone().setY(point.y - thickness);
  const aa = lower(a), bb = lower(b), cc = lower(c), dd = lower(d);
  const tops: Triangle[] = [[a, b, c], [a, c, d]];
  const shell: Triangle[] = [[dd, cc, bb], [dd, bb, aa],
    [a, b, bb], [a, bb, aa], [b, c, cc], [b, cc, bb],
    [c, d, dd], [c, dd, cc], [d, a, aa], [d, aa, dd]];
  const planes = tops.map(([a, b, c]) => {
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const n = u.clone().cross(v);
    if (Math.abs(n.y) < tolerance) return;
    const gx = -n.x / n.y, gz = -n.z / n.y;
    const height = (x: number, z: number) => a.y + gx * (x - a.x) + gz * (z - a.z);
    return {
      height,
      gx,
      gz,
      trackable: road && Math.hypot(gx, gz) <= maxRoadGrade,
      contains(x: number, z: number) {
        const dx = x - a.x, dz = z - a.z;
        const s = (v.x * dz - v.z * dx) / n.y;
        const t = (u.z * dx - u.x * dz) / n.y;
        return s >= -tolerance && t >= -tolerance && s + t <= 1 + tolerance;
      },
    };
  });
  return {
    west: Math.min(a.x, b.x, c.x, d.x), north: Math.min(a.z, b.z, c.z, d.z),
    east: Math.max(a.x, b.x, c.x, d.x), south: Math.max(a.z, b.z, c.z, d.z),
    bottom: Math.min(a.y, b.y, c.y, d.y) - thickness, top: Math.max(a.y, b.y, c.y, d.y),
    tops, shell, planes,
  };
}

export class RoadDecks {
  private readonly index = new SpatialBuckets<ReturnType<typeof deckSection>>();
  private readonly ray = new Ray();
  private readonly hit = new Vector3();

  add(roads: ElevatedRoads, x: number, z: number): () => void {
    return this.index.add([
      ...(roads.decks ?? []).map(deck => deckSection(deck, x, z, true)),
      ...(roads.guideways ?? []).map(deck => deckSection(deck, x, z, false)),
    ]);
  }

  at([x, y, z]: Vector, maxStep: number): RoadHeight | undefined {
    let closest = maxStep + tolerance;
    let result: RoadHeight | undefined;
    for (const section of this.index.near(x, z)) {
      if (y < section.bottom - closest || y > section.top + closest) continue;
      for (const plane of section.planes) {
        if (!plane?.trackable || !plane.contains(x, z)) continue;
        const elevation = plane.height(x, z);
        const distance = Math.abs(y - elevation);
        if (distance >= closest) continue;
        closest = distance;
        result = { elevation, gx: plane.gx, gz: plane.gz };
      }
    }
    return result;
  }

  supportSweep(from: Vector, to: Vector, clearance: number): RoadContact | undefined {
    let first: RoadContact | undefined;
    for (const section of this.index.near(from[0], from[2], to[0], to[2])) {
      if (Math.min(from[1], to[1]) - clearance > section.top + tolerance ||
          Math.max(from[1], to[1]) - clearance < section.bottom - tolerance) continue;
      for (const plane of section.planes) {
        if (!plane?.trackable) continue;
        const startGap = from[1] - clearance - plane.height(from[0], from[2]);
        const endGap = to[1] - clearance - plane.height(to[0], to[2]);
        if (startGap < -tolerance || endGap > 0 || endGap >= startGap - tolerance) continue;
        const fraction = Math.max(0, startGap / (startGap - endGap));
        if (first && first.fraction <= fraction) continue;
        const x = from[0] + (to[0] - from[0]) * fraction, z = from[2] + (to[2] - from[2]) * fraction;
        if (plane.contains(x, z)) first = { fraction, elevation: plane.height(x, z), gx: plane.gx, gz: plane.gz };
      }
    }
    return first;
  }

  obstacleSweep(from: Vector, to: Vector, wheel: boolean): number | undefined {
    const ray = this.ray;
    ray.origin.set(...from);
    const length = ray.direction.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).length();
    if (!length) return;
    ray.direction.divideScalar(length);
    let first = Infinity;
    const hit = this.hit;
    function test(face: Triangle): void {
      if (ray.intersectTriangle(...face, false, hit)) first = Math.min(first, hit.distanceTo(ray.origin));
    }
    for (const section of this.index.near(from[0], from[2], to[0], to[2])) {
      if (Math.min(from[0], to[0]) > section.east || Math.max(from[0], to[0]) < section.west ||
          Math.min(from[2], to[2]) > section.south || Math.max(from[2], to[2]) < section.north ||
          Math.min(from[1], to[1]) > section.top || Math.max(from[1], to[1]) < section.bottom) continue;
      for (const face of section.shell) test(face);
      // Landable tops use the nominal gear plane. The actual wheels still hit
      // the sides and underside, and every airframe sample hits the entire slab.
      for (const [i, face] of section.tops.entries()) {
        if (wheel && section.planes[i]?.trackable) continue;
        test(face);
      }
    }
    if (first <= length + tolerance) return Math.min(1, first / length);
  }
}
