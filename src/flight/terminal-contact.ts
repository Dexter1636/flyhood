import type { Terminal } from '../airport.ts';
import { containsPoint } from '../point-in-polygon.ts';
import type { Vector } from './dynamics.ts';

const cross = (x: number, z: number, u: number, v: number) => x * v - z * u;

export function terminalSweep(terminals: readonly Terminal[]) {
  const solids = terminals.map(terminal => {
    const outer = terminal.rings[0]!;
    const west = Math.min(...outer.map(([x]) => x));
    const east = Math.max(...outer.map(([x]) => x));
    const north = Math.min(...outer.map(([, z]) => z));
    const south = Math.max(...outer.map(([, z]) => z));
    return { terminal, west, east, north, south };
  });

  return (from: Vector, to: Vector, clearance: number): number | undefined => {
    const [x, y, z] = from;
    const dx = to[0] - x, dy = to[1] - y, dz = to[2] - z;
    let first: number | undefined;
    for (const { terminal: { base, roof, rings }, west, east, north, south } of solids) {
      const bottom = base - clearance, top = roof + clearance;
      if (Math.max(x, to[0]) < west || Math.min(x, to[0]) > east ||
          Math.max(z, to[2]) < north || Math.min(z, to[2]) > south ||
          Math.max(y, to[1]) < bottom || Math.min(y, to[1]) > top) continue;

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
      // The segment stays either inside or outside the prism between successive cuts.
      for (let index = 1; index < cuts.length; index++) {
        const enter = cuts[index - 1]!, exit = cuts[index]!;
        if (exit - enter < 1e-10) continue;
        const middle = (enter + exit) / 2;
        const height = y + dy * middle;
        if (height >= bottom && height <= top && containsPoint(rings, x + dx * middle, z + dz * middle)) {
          first = Math.min(enter, first ?? 1);
          break;
        }
      }
    }
    return first;
  };
}
