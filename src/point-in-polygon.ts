import type { Point, Rings } from './map-shape.ts';

export function insideRing(ring: readonly Point[], x: number, z: number): boolean {
  let inside = false;
  let previous = ring[ring.length - 1]!;
  for (const point of ring) {
    if ((point[1] > z) !== (previous[1] > z) &&
        x < point[0] + (previous[0] - point[0]) * (z - point[1]) / (previous[1] - point[1])) inside = !inside;
    previous = point;
  }
  return inside;
}

export function containsPoint([outer, ...holes]: Rings, x: number, z: number): boolean {
  return !!outer && insideRing(outer, x, z) && !holes.some(hole => insideRing(hole, x, z));
}
