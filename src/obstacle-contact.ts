import { Box3, Mesh, Ray, Vector3, type Object3D } from 'three';
import { SpatialBuckets } from './spatial-buckets.ts';
import { containsPoint } from './point-in-polygon.ts';
import type { Rings } from './map-shape.ts';
import type { Vector } from './flight/dynamics.ts';

type Prism = { rings: Rings; base: number; roof: number };
const cross = (x: number, z: number, u: number, v: number) => x * v - z * u;

function solid(prism: Prism, x = 0, z = 0) {
  const outer = prism.rings[0]!;
  let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
  for (const [px, pz] of outer) {
    west = Math.min(west, x + px);
    east = Math.max(east, x + px);
    north = Math.min(north, z + pz);
    south = Math.max(south, z + pz);
  }
  return { ...prism, x, z, west, north, east, south };
}

type Solid = ReturnType<typeof solid>;
type MeshObstacle = Pick<Solid, 'west' | 'north' | 'east' | 'south'> & {
  sweep(from: Vector, to: Vector): number | undefined;
};
type Obstacle = Solid | MeshObstacle;

function sweepSolid({ x: ox, z: oz, base, roof, rings, west, north, east, south }: Solid,
  from: Vector, to: Vector, clearance: number): number | undefined {
  const bottom = base - clearance, top = roof + clearance;
  if (Math.max(from[0], to[0]) < west || Math.min(from[0], to[0]) > east ||
      Math.max(from[2], to[2]) < north || Math.min(from[2], to[2]) > south ||
      Math.max(from[1], to[1]) < bottom || Math.min(from[1], to[1]) > top) return;

  const x = from[0] - ox, y = from[1], z = from[2] - oz;
  const dx = to[0] - from[0], dy = to[1] - y, dz = to[2] - from[2];
  const cuts = [0, 1];
  for (const height of [bottom, top]) {
    const fraction = (height - y) / dy;
    if (fraction > 0 && fraction < 1) cuts.push(fraction);
  }
  for (const ring of rings) {
    let previous = ring[ring.length - 1]!;
    for (const point of ring) {
      const u = point[0] - previous[0], v = point[1] - previous[1];
      const denominator = cross(dx, dz, u, v);
      if (Math.abs(denominator) > 1e-10) {
        const px = previous[0] - x, pz = previous[1] - z;
        const fraction = cross(px, pz, u, v) / denominator;
        const edge = cross(px, pz, dx, dz) / denominator;
        if (fraction > 0 && fraction < 1 && edge >= 0 && edge <= 1) cuts.push(fraction);
      }
      previous = point;
    }
  }
  cuts.sort((a, b) => a - b);
  // Between successive cuts the segment is wholly inside or outside the prism, including its holes.
  for (let index = 1; index < cuts.length; index++) {
    const enter = cuts[index - 1]!, exit = cuts[index]!;
    if (exit - enter < 1e-10) continue;
    const middle = (enter + exit) / 2;
    const height = y + dy * middle;
    if (height >= bottom && height <= top && containsPoint(rings, x + dx * middle, z + dz * middle)) return enter;
  }
}

function meshObstacles(mesh: Mesh, partition: boolean): MeshObstacle[] {
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  if (!positions) return [];
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  if (box.isEmpty()) return [];
  const inverse = mesh.matrixWorld.clone().invert();
  const indices = geometry.index;
  const end = new Vector3(), hit = new Vector3();
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const ray = new Ray();
  const count = indices?.count ?? positions.count;
  function readTriangle(i: number): void {
    a.fromBufferAttribute(positions, indices?.getX(i) ?? i);
    b.fromBufferAttribute(positions, indices?.getX(i + 1) ?? i + 1);
    c.fromBufferAttribute(positions, indices?.getX(i + 2) ?? i + 2);
  }
  function entry(local: Box3, triangles?: number[]): MeshObstacle {
    const world = local.clone().applyMatrix4(mesh.matrixWorld);
    return {
      west: world.min.x, north: world.min.z, east: world.max.x, south: world.max.z,
      sweep(from, to) {
        if (Math.max(from[0], to[0]) < world.min.x || Math.min(from[0], to[0]) > world.max.x ||
            Math.max(from[1], to[1]) < world.min.y || Math.min(from[1], to[1]) > world.max.y ||
            Math.max(from[2], to[2]) < world.min.z || Math.min(from[2], to[2]) > world.max.z) return;
        ray.origin.set(...from).applyMatrix4(inverse);
        end.set(...to).applyMatrix4(inverse);
        const length = ray.direction.subVectors(end, ray.origin).length();
        if (!length) return;
        ray.direction.multiplyScalar(1 / length);
        if (!ray.intersectsBox(local)) return;

        // Test both sides of the rendered triangles, leaving real openings clear.
        let first = Infinity;
        for (let i = 0; i < (triangles?.length ?? count / 3); i++) {
          readTriangle(triangles ? triangles[i]! : i * 3);
          if (ray.intersectTriangle(a, b, c, false, hit)) first = Math.min(first, hit.distanceTo(ray.origin));
        }
        if (first <= length) return first / length;
      },
    };
  }

  if (!partition || count < 300) return [entry(box)];
  // Road and pier batches can span a whole tile. Group nearby triangles before
  // indexing so a low pass through one part of a tile visits only local geometry.
  const sections = new Map<string, { bounds: Box3; triangles: number[] }>();
  for (let i = 0; i + 2 < count; i += 3) {
    readTriangle(i);
    end.copy(a).add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
    const key = Math.floor(end.x / 64) + ':' + Math.floor(end.z / 64);
    let section = sections.get(key);
    if (!section) sections.set(key, section = { bounds: new Box3(), triangles: [] });
    section.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    section.triangles.push(i);
  }
  return [...sections.values()].map(({ bounds, triangles }) => entry(bounds, triangles));
}

export class BuildingObstacles {
  private readonly index = new SpatialBuckets<Obstacle>();

  add(prisms: readonly Prism[], x: number, z: number, models: readonly Object3D[] = [],
    partitionMeshes = false): () => void {
    const entries: Obstacle[] = prisms.map(prism => solid(prism, x, z));
    for (const model of models) {
      model.updateWorldMatrix(true, true);
      model.traverse(object => {
        if (object instanceof Mesh) entries.push(...meshObstacles(object, partitionMeshes));
      });
    }
    return this.index.add(entries);
  }

  sweep(from: Vector, to: Vector, clearance = 0): number | undefined {
    let first: number | undefined;
    for (const entry of this.index.near(from[0], from[2], to[0], to[2])) {
      const hit = 'sweep' in entry ? entry.sweep(from, to) : sweepSolid(entry, from, to, clearance);
      if (hit === 0) return 0;
      if (hit !== undefined) first = Math.min(first ?? 1, hit);
    }
    return first;
  }
}
