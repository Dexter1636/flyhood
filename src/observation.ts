import { Vector3 } from 'three';

export type Point3 = readonly [number, number, number];

export const presets = [
  { eye: [-1470, 520, 50], focus: [-110, 145, -315] },
  { eye: [-850, 930, 1535], focus: [50, 105, -155] },
  { eye: [-16600, 560, 4660], focus: [-15636, 0, 4000] },
  { eye: [30180, 590, 11020], focus: [29256, 0, 10344] },
  { eye: [2550, 650, -16200], focus: [1020, 35, -17000] },
  { eye: [-860, 152, -437], focus: [-1412, 34, -414] },
  { eye: [-1550, 266, 4400], focus: [-1100, 35, 5210] },
  { eye: [-635, 272, 3700], focus: [-110, 76, 3120] },
  { eye: [4620, 302, -2440], focus: [3982, 96, -2281] },
  { eye: [-2910, 181, 1330], focus: [-3370, 18, 1030] },
  { eye: [-970, 136, -964], focus: [-1470, 32, -1100] },
  { eye: [-1120, 161, -355], focus: [-420, 105, -461] },
  { eye: [-6240, 144, 1970], focus: [-5510, 21, 1440] },
  { eye: [-854, 104, -831], focus: [-1328, 22, -819] },
  { eye: [-819, 111, -31], focus: [-1260, 20, -48] },
  { eye: [-11715, 149, 1830], focus: [-12222, 18, 1460] },
  { eye: [-2130, 265, 9030], focus: [-2680, 26, 8570] },
  { eye: [-17665, 315, 3480], focus: [-17565, 23, 4180] },
  { eye: [14800, 145, 10575], focus: [14662, 29, 10195] },
  { eye: [-5750, 292, 6230], focus: [-6230, 27, 5740] },
  { eye: [-18585, 560, 5325], focus: [-19360, 22, 4620] },
  { eye: [10565, 188, -72], focus: [10205, 18, -382] },
  { eye: [-1860, 178, -3860], focus: [-2195, 20, -4165] },
  { eye: [-3630, 465, 7870], focus: [-2310, 85, 8910] },
  { eye: [-1640, 231, 5150], focus: [-2318, 62, 4934] },
  { eye: [-2750, 245, 12075], focus: [-3548, 97, 11768] },
  { eye: [-14700, 175, 4530], focus: [-15125, 12, 4220] },
  { eye: [-16590, 236, 4480], focus: [-17145, 15, 4110] },
  { eye: [28590, 265, 10280], focus: [28590, 18, 9590] },
  { eye: [28240, 235, 8400], focus: [27785, 13, 7530] },
  { eye: [-3645, 115, 7267], focus: [-3979, 21, 7312] },
  { eye: [-6860, 230, 9260], focus: [-7287, 20, 8868] },
  { eye: [-1875, 315, 8750], focus: [-2375, 50, 9010] },
  { eye: [-2244, 154, 8969], focus: [-2039, 78, 9221] },
  { eye: [-1770, 88, 9120], focus: [-1975, 22, 9246] },
  { eye: [-2448, 89, 9604], focus: [-2310, 17, 9422] },
  { eye: [-2320, 118, 9462], focus: [-2328, 10, 9418] },
  { eye: [-1907, 113, 9120], focus: [-2028, 20, 9207] },
  { eye: [-2027.26, 7.15, 9225.8], focus: [-2035, 12, 9173], closeUp: true },
  { eye: [-2262, 80, 9311], focus: [-2288, 16, 9139], closeUp: true },
  { eye: [-2299.44, 11, 9083.55], focus: [-2291.75, 13, 9130.93], closeUp: true },
  { eye: [-1075, 88, -493], focus: [-755, 30, -476], closeUp: true },
  { eye: [-371, 180, 69], focus: [93, 55, -476], closeUp: true },
  { eye: [-196, 136, 758], focus: [-622, 44, 798], closeUp: true },
  { eye: [-279, 67, -389], focus: [-66, 21, -550], closeUp: true },
  { eye: [160, 72, 232], focus: [169, 26, -52], closeUp: true },
  { eye: [-410, 49, 790], focus: [-647, 20, 830], closeUp: true },
  { eye: [-725, 136, -584], focus: [-442, 60, -659], closeUp: true },
  { eye: [-849, 327, -886], focus: [-442, 300, -659], closeUp: true },
  { eye: [-279, 456, 360], focus: [120, 431, 51], closeUp: true },
  { eye: [640, 382, -500], focus: [290, 408, -60], closeUp: true },
  { eye: [-199, 285, -410], focus: [136, 278, -137], closeUp: true },
  { eye: [100, 446, 1435], focus: [-608, 179, -423] },
  { eye: [-1379, 80, -629], focus: [-470, 166, -410] },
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
  'hongqiao': {
    speed: 280,
    eye: [presets[2].eye, [-11300, 555, 3840], [-4600, 510, 2450], [-1200, 480, 540]],
    lookOffset: [[964, -560, -660], [1460, -410, -480]],
  },
  'pudong': {
    speed: 280,
    eye: [presets[3].eye, [24400, 600, 9000], [10900, 570, 6700], [690, 530, 940]],
    lookOffset: [[-924, -590, -676], [-900, -410, -1200]],
  },
  'nanpu': {
    speed: 82,
    eye: [[-690, 235, 3510], [-220, 243, 3760], [320, 235, 3840], [640, 228, 3725]],
    focus: [-55, 82, 3125],
  },
  'viaduct': {
    speed: 125,
    eye: [[-7310, 156, 1330], [-6110, 166, 1180], [-4900, 175, 1140], [-3270, 167, 1290]],
    lookOffset: [[870, -148, -260], [235, -133, -420]],
  },
  'bund-waterfront': {
    speed: 62,
    eye: [[-800, 126, 132], [-844, 121, -348], [-938, 123, -771], [-1010, 130, -1059]],
    lookOffset: [[-462, -107, -115], [-342, -104, 98]],
  },
  'lujiazui-waterfront': {
    speed: 66,
    eye: [[-570, 104, 390], [-803, 103, 75], [-1010, 106, -385], [-990, 112, -620], [-680, 115, -993], [-220, 119, -1280]],
    lookOffset: [[278, -80, -108], [220, -73, 288]],
  },
  'sports-centre': {
    speed: 80,
    eye: [[-1750, 272, 9100], [-2490, 249, 9360], [-3220, 225, 9090], [-3630, 247, 8580]],
    focus: [-2690, 29, 8560],
  },
  'west-bund': {
    speed: 110,
    eye: [[-3620, 190, 5540], [-3415, 195, 6430], [-3570, 200, 7240], [-3485, 208, 8040]],
    lookOffset: [[-385, -157, 65], [-495, -159, -70]],
  },
  'disney-resort': {
    speed: 74,
    eye: [[15420, 228, 10720], [14990, 220, 10820], [14480, 209, 10770], [14020, 212, 10530]],
    focus: [14525, 28, 10280],
  },
  'middle-ring': {
    speed: 105,
    eye: [[-11735, 182, 2480], [-11718, 158, 1610], [-11702, 172, 654], [-11525, 174, -120]],
    lookOffset: [[-444, -164, -450], [-469, -156, -310]],
  },
} satisfies Record<string, { speed: number; eye: Point3[]; focus?: Point3; lookOffset?: [Point3, Point3] }>;

export type RouteId = keyof typeof routes;

export function isRouteId(value: string | null | undefined): value is RouteId {
  return value != null && Object.hasOwn(routes, value);
}

export function createObservation(id: RouteId) {
  const route = routes[id];
  const positions = route.eye.map(point => new Vector3(...point));
  const segments = positions.slice(1).map((end, index) => {
    const start = positions[index]!;
    return { start, end, length: end.distanceTo(start) };
  });
  const length = segments.reduce((total, segment) => total + segment.length, 0);
  const duration = length * 1000 / route.speed;
  const offset = 'lookOffset' in route
    ? [new Vector3(...route.lookOffset[0]), new Vector3(...route.lookOffset[1])] as const : undefined;
  return {
    id,
    duration,
    aim(target: Vector3, eye: Vector3, elapsed: number) {
      if (offset) target.lerpVectors(...offset, Math.min(elapsed / duration, 1)).add(eye);
      else if ('focus' in route) target.set(...route.focus);
    },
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
