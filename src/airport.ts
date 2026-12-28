import type { Point, Rings } from './map-shape';

export type Runway = Readonly<{
  ends: readonly [Point, Point];
  refs: readonly [string, string];
  width: number;
  thresholdInset?: number;
  endInset?: number;
}>;
export type Terminal = Readonly<{ rings: Rings; base: number; roof: number; walls?: readonly Rings[] }>;
export const terminalRoofDepth = 2.7;

export function terminalPrisms({ rings, base, roof, walls }: Terminal) {
  if (!walls) return [{ rings, base, roof }];
  const canopyBase = roof - terminalRoofDepth;
  return [{ rings, base: canopyBase, roof }, ...walls.map(wall => ({ rings: wall, base, roof: canopyBase }))];
}
type Axis = readonly [Point, Point];
type WorldPoint = readonly [x: number, y: number, z: number];
type ApproachLights = Readonly<{ white: readonly WorldPoint[]; red?: readonly WorldPoint[]; papi?: readonly WorldPoint[] }>;
export type AirportDetails = Readonly<{
  parkingLines: readonly (readonly Point[])[];
  stands: readonly { ref: string; axis: Axis }[];
  holds: readonly { axis: Axis; width: number }[];
  bridges: readonly Axis[];
  apron?: { ref: string; axis: Axis };
  tower?: WorldPoint;
  approaches: Readonly<Record<string, ApproachLights>>;
}>;
export type Airport = Readonly<{
  name: string;
  elevation: number;
  runways: readonly Runway[];
  taxi: Axis;
  taxiLines: readonly (readonly Point[])[];
  terminals: readonly Terminal[];
  details?: AirportDetails;
}>;
export type RunwayDirection = Readonly<{ runway: Runway; end: 0 | 1 }>;

const isPoint = (value: unknown): value is Point =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

function isRunway(runway: Partial<Runway> | null): runway is Runway {
  const ends = runway?.ends;
  if (!runway || !isAxis(ends)) return false;
  const length = runwayLength(ends);
  return length > 200 && Array.isArray(runway.refs) && runway.refs.length === 2 &&
    runway.refs.every(ref => typeof ref === 'string' && /^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(ref)) &&
    typeof runway.width === 'number' && runway.width >= 5 && runway.width <= 120 &&
    [runway.thresholdInset ?? 0, runway.endInset ?? 0].every(inset =>
      Number.isFinite(inset) && inset >= 0 && inset < length / 3);
}

function isPolyline(line: unknown, minimum: number): line is readonly Point[] {
  return Array.isArray(line) && line.length >= minimum && line.every(isPoint);
}

function isFootprint(value: unknown): value is Rings {
  return Array.isArray(value) && value.length > 0 && value.every(ring => isPolyline(ring, 3));
}

function isAxis(value: unknown): value is Axis {
  return isPolyline(value, 2) && value.length === 2 && runwayLength(value as Axis) > 0.5;
}

function validStand(stand: { ref?: unknown; axis?: unknown } | null): boolean {
  return !!stand && typeof stand.ref === 'string' && /^[A-Z0-9-]{1,8}$/.test(stand.ref) && isAxis(stand.axis);
}

function validLights(value: unknown): value is readonly WorldPoint[] {
  return Array.isArray(value) && value.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite));
}

function validDetails(details: Partial<AirportDetails> | null, runways: readonly Runway[]): boolean {
  if (!details || !Array.isArray(details.parkingLines) || !details.parkingLines.every(line => isPolyline(line, 2)) ||
      !Array.isArray(details.stands) || !details.stands.every(validStand) ||
      !Array.isArray(details.holds) || !details.holds.every(hold => hold && isAxis(hold.axis) && hold.width >= 1 && hold.width <= 60) ||
      !Array.isArray(details.bridges) || !details.bridges.every(isAxis) ||
      (details.apron !== undefined && !validStand(details.apron)) ||
      (details.tower !== undefined && !validLights([details.tower])) ||
      !details.approaches || typeof details.approaches !== 'object' || Array.isArray(details.approaches)) return false;
  return Object.entries(details.approaches).every(([ref, system]) =>
    runways.some(runway => runway.refs.includes(ref)) && !!system && validLights(system.white) &&
    (system.red === undefined || validLights(system.red)) &&
    (system.papi === undefined || (validLights(system.papi) && system.papi.length === 4)));
}

export function readAirports(value: unknown): ReadonlyMap<string, Airport> {
  if (value === undefined) return new Map();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid airport index.');
  const airports = new Map<string, Airport>();
  for (const [id, airport] of Object.entries(value) as [string, Partial<Airport> | null][]) {
    if (!/^[A-Z]{4}$/.test(id) || !airport || typeof airport.name !== 'string' || !airport.name.trim() ||
        !Number.isFinite(airport.elevation) || !Array.isArray(airport.runways) ||
        !airport.runways.length || !airport.runways.every(isRunway) ||
        !isAxis(airport.taxi) ||
        !Array.isArray(airport.taxiLines) || !airport.taxiLines.every(line => isPolyline(line, 2)) ||
        !Array.isArray(airport.terminals) || !airport.terminals.every(terminal =>
          terminal && Number.isFinite(terminal.base) && Number.isFinite(terminal.roof) && terminal.roof > terminal.base &&
          isFootprint(terminal.rings) && (terminal.walls === undefined ||
            terminal.roof - terminal.base > terminalRoofDepth && Array.isArray(terminal.walls) &&
            terminal.walls.length > 0 && terminal.walls.every(isFootprint))) ||
        (airport.details !== undefined && !validDetails(airport.details, airport.runways))) throw new Error('Invalid airport layout.');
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

export function papiWhiteCount(height: number, distance: number): number {
  const angle = Math.atan2(height, distance) * 180 / Math.PI;
  return [2.5, 2 + 5 / 6, 3 + 1 / 6, 3.5].filter(limit => angle >= limit).length;
}
