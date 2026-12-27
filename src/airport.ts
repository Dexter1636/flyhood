import type { Point, Rings } from './map-shape';

export type Runway = Readonly<{
  ends: readonly [Point, Point];
  refs: readonly [string, string];
  width: number;
}>;
export type Terminal = Readonly<{ rings: Rings; base: number; roof: number }>;
export type Airport = Readonly<{
  name: string;
  elevation: number;
  runways: readonly Runway[];
  taxi: readonly [Point, Point];
  taxiLines: readonly (readonly Point[])[];
  terminals: readonly Terminal[];
}>;
export type RunwayDirection = Readonly<{ runway: Runway; end: 0 | 1 }>;

const isPoint = (value: unknown): value is Point =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

function isRunway(runway: Partial<Runway> | null): runway is Runway {
  return !!runway && Array.isArray(runway.ends) && runway.ends.length === 2 &&
    runway.ends.every(isPoint) && runwayLength(runway.ends as Runway['ends']) > 200 &&
    Array.isArray(runway.refs) && runway.refs.length === 2 &&
    runway.refs.every(ref => typeof ref === 'string' && /^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(ref)) &&
    typeof runway.width === 'number' && runway.width >= 5 && runway.width <= 120;
}

function isPolyline(line: unknown, minimum: number): line is readonly Point[] {
  return Array.isArray(line) && line.length >= minimum && line.every(isPoint);
}

export function readAirports(value: unknown): ReadonlyMap<string, Airport> {
  if (value === undefined) return new Map();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid airport index.');
  const airports = new Map<string, Airport>();
  for (const [id, airport] of Object.entries(value) as [string, Partial<Airport> | null][]) {
    if (!/^[A-Z]{4}$/.test(id) || !airport || typeof airport.name !== 'string' || !airport.name.trim() ||
        !Number.isFinite(airport.elevation) || !Array.isArray(airport.runways) ||
        !airport.runways.length || !airport.runways.every(isRunway) ||
        !Array.isArray(airport.taxi) || airport.taxi.length !== 2 || !airport.taxi.every(isPoint) ||
        !Array.isArray(airport.taxiLines) || !airport.taxiLines.every(line => isPolyline(line, 2)) ||
        !Array.isArray(airport.terminals) || !airport.terminals.every(terminal =>
          terminal && Number.isFinite(terminal.base) && Number.isFinite(terminal.roof) && terminal.roof > terminal.base &&
          Array.isArray(terminal.rings) && terminal.rings.length && terminal.rings.every((ring: unknown) => isPolyline(ring, 3)))) throw new Error('Invalid airport layout.');
    airports.set(id, airport as Airport);
  }
  return airports;
}

export function runwayLength([a, b]: Runway['ends']): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function runwayAxis({ runway, end }: RunwayDirection) {
  const [x, z] = runway.ends[end];
  const [endX, endZ] = runway.ends[end === 0 ? 1 : 0];
  const length = runwayLength(runway.ends);
  const dx = (endX - x) / length;
  const dz = (endZ - z) / length;
  return { x, z, dx, dz, length, heading: (Math.atan2(dx, -dz) + 2 * Math.PI) % (2 * Math.PI) };
}

export function runwayContains(runway: Runway, x: number, z: number): boolean {
  const axis = runwayAxis({ runway, end: 0 });
  const u = x - axis.x;
  const v = z - axis.z;
  const distance = u * axis.dx + v * axis.dz;
  return distance >= 0 && distance <= axis.length && Math.abs(v * axis.dx - u * axis.dz) <= runway.width / 2;
}
