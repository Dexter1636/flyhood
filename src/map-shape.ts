import { Path, Shape, Vector2 } from 'three';

export type Point = readonly [x: number, z: number];
export type Rings = readonly (readonly Point[])[];

export function polygonShape([outer, ...holes]: Rings): Shape {
  if (!outer?.length) throw new Error('Empty polygon in map tile.');
  const outline = (ring: readonly Point[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const shape = new Shape(outline(outer));
  for (const hole of holes) shape.holes.push(new Path(outline(hole)));
  return shape;
}
