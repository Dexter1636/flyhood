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
export type MapPlace = Destination & { kind?: 'water' | 'district' };
// Approximate label anchors in city metres. District names do not describe boundaries.
export const mapRegions: readonly MapPlace[] = [
  { name: '黄浦江', point: [544, 2003], kind: 'water' },
  { name: '苏州河', point: [-5298, -1139], kind: 'water' },
  { name: '长江口', point: [16704, -10762], kind: 'water' },
  { name: '浦东新区', point: [6169, 1745], kind: 'district' },
  { name: '黄浦区', point: [-3077, 2064], kind: 'district' },
  { name: '徐汇区', point: [-4473, 6480], kind: 'district' },
  { name: '虹口区', point: [-1740, -5124], kind: 'district' },
  { name: '杨浦区', point: [2558, -6063], kind: 'district' },
  { name: '长宁区', point: [-10413, 1960], kind: 'district' },
  { name: '闵行区', point: [-11529, 13142], kind: 'district' },
];
export const landmarks: readonly Destination[] = [
  { name: '陆家嘴', point: [55, -255] },
  { name: '外滩', point: [-1412, -414] },
  { name: '东方明珠', point: [-442, -659] },
  { name: '上海中心大厦', point: [120, 51] },
  { name: '上海环球金融中心', point: [290, -60] },
  { name: '金茂大厦', point: [136, -137] },
  { name: '浦东美术馆', point: [-760, -481] },
  { name: '陆家嘴绿地', point: [177, -495] },
  { name: '复星艺术中心', point: [-622, 783] },
  { name: '人民英雄纪念塔', point: [-1229, -934] },
  { name: '上海邮政博物馆', point: [-1827, -1154] },
  { name: '虹口足球场', point: [-2197, -4154] },
  { name: '杨浦大桥', point: [3981, -2282] },
  { name: '南浦大桥', point: [-55, 3125] },
  { name: '卢浦大桥', point: [-2318, 4934] },
  { name: '中华艺术宫', point: [-1034, 5476] },
  { name: '梅赛德斯-奔驰文化中心', point: [-1147, 4973] },
  { name: '上海体育场', point: [-6047, 5742] },
  { name: '西岸美术馆', point: [-3979, 7312] },
  { name: '东方体育中心', point: [-2690, 8560] },
  { name: '前滩中心', point: [-2222, 9121] },
  { name: '上海南站', point: [-7287, 8868] },
  { name: '徐浦大桥', point: [-3548, 11768] },
  { name: '上海虹桥站', point: [-17574, 4225] },
  { name: '国家会展中心', point: [-19242, 4836] },
  { name: '浦东足球场', point: [10187, -450] },
  { name: '上海迪士尼', point: [14525, 10280] },
];

export function airportDestination(airport: Airport): Destination {
  const [[x, z], [endX, endZ]] = airport.runways[0]!.ends;
  return { name: airport.name, point: [(x + endX) / 2, (z + endZ) / 2] };
}
