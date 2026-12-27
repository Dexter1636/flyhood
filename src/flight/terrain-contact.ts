import type { FlightSurface, Vector } from './dynamics.ts';

export class TerrainUnavailable extends Error {
  readonly point: { x: number; z: number };

  constructor(point: { x: number; z: number }) {
    super('Terrain is unavailable.');
    this.point = point;
  }
}

type HeightAt = (x: number, z: number) => number | undefined;

type AirportContact = {
  roughGround(x: number, z: number): boolean;
  water?(x: number, z: number): boolean;
  obstacleSweep: NonNullable<FlightSurface['obstacleSweep']>;
  groundObstacleSweep?: FlightSurface['groundObstacleSweep'];
};

export function terrainSurface(heightAt: HeightAt, cell: number, airport?: AirportContact): FlightSurface {
  function elevationAt([x, , z]: Vector): number {
    const height = heightAt(x, z);
    if (height === undefined) throw new TerrainUnavailable({ x, z });
    return height;
  }

  const water = airport?.water;
  return {
    elevationAt,
    extraRollingDeceleration: airport && (([x, , z]) => airport.roughGround(x, z) ? 1.2 : 0),
    obstacleSweep: airport?.obstacleSweep,
    groundObstacleSweep: airport?.groundObstacleSweep,
    isWater: water && (([x, , z]) => water(x, z)),
    sweep(from, to, clearance) {
      const [x, y, z] = from;
      const [dx, dy, dz] = [to[0] - x, to[1] - y, to[2] - z];
      // Terrain is linear between intersections with grid edges and NE–SW diagonals.
      const cuts = [1];
      for (const [origin, delta] of [[x, dx], [z, dz], [x + z, dx + dz]] as const) {
        const low = Math.min(origin, origin + delta);
        const high = Math.max(origin, origin + delta);
        for (let edge = (Math.floor(low / cell) + 1) * cell; edge < high; edge += cell) {
          cuts.push((edge - origin) / delta);
        }
      }
      cuts.sort((a, b) => a - b);
      let previousT = 0;
      let previousGap = y - clearance - elevationAt(from);
      for (const t of cuts) {
        if (t - previousT < 1e-10) continue;
        const location: Vector = [x + dx * t, y + dy * t, z + dz * t];
        const gap = location[1] - clearance - elevationAt(location);
        if (gap <= 1e-8 && gap < previousGap - 1e-8) {
          const fraction = previousT + (t - previousT) * Math.min(1, Math.max(0, previousGap / (previousGap - gap)));
          return { fraction, elevation: elevationAt([x + dx * fraction, 0, z + dz * fraction]) };
        }
        previousT = t;
        previousGap = gap;
      }
    },
  };
}
