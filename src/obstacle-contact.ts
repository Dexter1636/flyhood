import { containsPoint } from './point-in-polygon.ts';
import { terminalPrisms, type Terminal } from './airport.ts';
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

export function terminalSweep(terminals: readonly Terminal[]) {
  const solids = terminals.flatMap(terminalPrisms).map(prism => solid(prism));
  return (from: Vector, to: Vector, clearance: number) => firstHit(solids, from, to, clearance);
}

function firstHit(solids: Iterable<Solid>, from: Vector, to: Vector, clearance: number): number | undefined {
  let first: number | undefined;
  for (const candidate of solids) {
    const hit = sweepSolid(candidate, from, to, clearance);
    if (hit === 0) return 0;
    if (hit !== undefined) first = Math.min(first ?? 1, hit);
  }
  return first;
}

const cellSize = 64;
function* cells(west: number, north: number, east: number, south: number) {
  for (let x = Math.floor(west / cellSize); x <= Math.floor(east / cellSize); x++) {
    for (let z = Math.floor(north / cellSize); z <= Math.floor(south / cellSize); z++) yield x + ':' + z;
  }
}

/** Index loaded footprints by their actual extent, even when they cross the tile that owns them. */
export class GroundObstacles {
  private readonly buckets = new Map<string, Set<Solid>>();

  add(prisms: readonly Prism[], x: number, z: number): () => void {
    const entries = prisms.map(prism => solid(prism, x, z));
    for (const entry of entries) {
      for (const key of cells(entry.west, entry.north, entry.east, entry.south)) {
        let bucket = this.buckets.get(key);
        if (!bucket) this.buckets.set(key, bucket = new Set());
        bucket.add(entry);
      }
    }
    return () => {
      for (const entry of entries) {
        for (const key of cells(entry.west, entry.north, entry.east, entry.south)) {
          const bucket = this.buckets.get(key);
          bucket?.delete(entry);
          if (bucket?.size === 0) this.buckets.delete(key);
        }
      }
    };
  }

  sweep(from: Vector, to: Vector, clearance: number): number | undefined {
    let first: number | undefined;
    for (const key of cells(Math.min(from[0], to[0]), Math.min(from[2], to[2]),
      Math.max(from[0], to[0]), Math.max(from[2], to[2]))) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      const hit = firstHit(bucket, from, to, clearance);
      if (hit === 0) return 0;
      if (hit !== undefined) first = Math.min(first ?? 1, hit);
    }
    return first;
  }
}
