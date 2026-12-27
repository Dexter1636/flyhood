import { Path, Shape, Vector2 } from 'three';

export type Point = readonly [x: number, z: number];
export type Rings = readonly (readonly Point[])[];

export function validPoint(point: unknown): point is Point {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
}

export function validPolygon(polygon: unknown): polygon is Rings {
  return Array.isArray(polygon) && polygon.length > 0 &&
    polygon.every(ring => Array.isArray(ring) && ring.length >= 3 && ring.every(validPoint));
}

export function polygonShape([outer, ...holes]: Rings): Shape {
  if (!outer?.length) throw new Error('Empty polygon in map tile.');
  const outline = (ring: readonly Point[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const shape = new Shape(outline(outer));
  for (const hole of holes) shape.holes.push(new Path(outline(hole)));
  return shape;
}
