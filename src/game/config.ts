import type { Airport } from '../airport.ts';
import type { Point } from '../map-shape.ts';

export const modes = {
  free: { title: '自由飞行', description: '从黄浦江上空或机场出发，照自己的节奏探索上海。' },
  takeoff: { title: '起飞挑战', description: '沿跑道加速，抬轮离地，再稳住爬升。' },
  landing: { title: '降落挑战', description: '从最后进近接手，在指定跑道接地并刹停。' },
} as const;
export type Mode = keyof typeof modes;
export type ChallengeMode = Exclude<Mode, 'free'>;

export const shanghaiAirports = {
  ZSSS: { name: '上海虹桥', takeoff: '18L', landing: '36R' },
  ZSPD: { name: '上海浦东', takeoff: '17L', landing: '35R' },
} as const;
export type ShanghaiAirport = keyof typeof shanghaiAirports;

export const freeSpawns = {
  river: '黄浦江观景',
  takeoff: '跑道',
  taxi: '滑行道',
  apron: '机位',
  cruise: '机场上空',
} as const;
type FreeSpawn = keyof typeof freeSpawns;

export function readMode(value: string | null | undefined): Mode {
  return value === 'takeoff' || value === 'landing' ? value : 'free';
}

export function readAirport(value: string | null): ShanghaiAirport | undefined {
  return value === 'ZSSS' || value === 'ZSPD' ? value : undefined;
}

export function readGame(query: URLSearchParams) {
  const mode = readMode(query.get('activity'));
  const airport = readAirport(query.get('airport')) ?? (mode === 'free' ? undefined : 'ZSSS');
  const requested = query.get('spawn') ?? '';
  const spawn: FreeSpawn = !airport ? 'river'
    : requested === 'cruise' || requested === 'taxi' || requested === 'apron' ? requested : 'takeoff';
  return { mode, airport, spawn };
}

export type GameSelection = ReturnType<typeof readGame>;

export type Destination = { name: string; point: Point };
export const landmarks: readonly Destination[] = [
  { name: '陆家嘴', point: [55, -255] },
  { name: '外滩', point: [-1412, -414] },
  { name: '南浦大桥', point: [-55, 3125] },
  { name: '东方体育中心', point: [-2690, 8560] },
  { name: '上海迪士尼', point: [14525, 10280] },
];

export function airportDestination(airport: Airport): Destination {
  const [[x, z], [endX, endZ]] = airport.runways[0]!.ends;
  return { name: airport.name, point: [(x + endX) / 2, (z + endZ) / 2] };
}
