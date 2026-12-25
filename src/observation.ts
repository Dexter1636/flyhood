import { Vector3 } from 'three';

export type Point3 = readonly [number, number, number];

export const presets = [
  { eye: [-1470, 520, 50], focus: [-110, 145, -315] },
  { eye: [-850, 930, 1535], focus: [50, 105, -155] },
] as const;

export const routes = {
  'skyline': {
    speed: 55,
    eye: [[-1340, 380, -180], [-790, 420, -810]],
    focus: [80, 180, -270],
  },
  'river': {
    speed: 95,
    eye: [[-370, 405, 1190], [-820, 405, 215], [-1050, 430, -570], [-560, 450, -1140], [470, 450, -1300]],
    focus: [-120, 135, -280],
  },
} satisfies Record<string, { speed: number; eye: Point3[]; focus: Point3 }>;

export type RouteId = keyof typeof routes;

export function isRouteId(value: string | null | undefined): value is RouteId {
  return value === 'skyline' || value === 'river';
}

export function createObservation(id: RouteId) {
  const route = routes[id];
  const positions = route.eye.map(point => new Vector3(...point));
  const segments = positions.slice(1).map((end, index) => {
    const start = positions[index]!;
    return { start, end, length: end.distanceTo(start) };
  });
  const length = segments.reduce((total, segment) => total + segment.length, 0);
  return {
    id,
    duration: length * 1000 / route.speed,
    focus: route.focus,
    move(eye: Vector3, elapsed: number) {
      let remaining = elapsed * route.speed / 1000;
      for (const segment of segments) {
        if (remaining <= segment.length) {
          eye.lerpVectors(segment.start, segment.end, remaining / segment.length);
          return;
        }
        remaining -= segment.length;
      }
      eye.copy(positions[positions.length - 1]!);
    },
  };
}
