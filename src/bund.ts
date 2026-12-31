import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, Vector2, type BufferGeometry } from 'three';
import { polygonShape, type Point } from './map-shape';
import { SceneMesh } from './scene-mesh';
import type { LandmarkFootprint } from './shanghai-landmarks';

const limestone = 0xb8ad98;
const granite = 0xa5a098;
const sandstone = 0xbda17f;
const brick = 0x94694f;
const pale = 0xc2b9a7;
const trim = 0xc9bba3;
const glass = 0x485858;
const slate = 0x626863;
const clay = 0x85564c;
const green = 0x4e6960;

type Profile = {
  height: number;
  floors: number;
  bays: number;
  stone: number;
  facade: 'columns' | 'arches' | 'vertical';
  crown: 'parapet' | 'pediment' | 'cupola' | 'paired' | 'stepped' | 'hip' | 'gothic' | 'pagoda';
};

// Heights and upper silhouettes are visual estimates. The level footprints come from OSM.
export const bundProfiles = {
  'bund-asia': { height: 27, floors: 6, bays: 9, stone: pale, facade: 'columns', crown: 'parapet' },
  'bund-shanghai-club': { height: 25, floors: 5, bays: 7, stone: 0xcdc9bd, facade: 'columns', crown: 'paired' },
  'bund-union': { height: 28, floors: 6, bays: 6, stone: granite, facade: 'arches', crown: 'cupola' },
  'bund-nissin': { height: 26, floors: 6, bays: 5, stone: sandstone, facade: 'arches', crown: 'parapet' },
  'bund-commercial-bank': { height: 20, floors: 5, bays: 7, stone: brick, facade: 'arches', crown: 'gothic' },
  'bund-telegraph': { height: 25, floors: 5, bays: 7, stone: limestone, facade: 'columns', crown: 'pediment' },
  'bund-steam-navigation': { height: 17, floors: 4, bays: 5, stone: brick, facade: 'arches', crown: 'hip' },
  'bund-communications': { height: 32, floors: 7, bays: 5, stone: granite, facade: 'vertical', crown: 'stepped' },
  'bund-public-service': { height: 19, floors: 5, bays: 5, stone: sandstone, facade: 'arches', crown: 'parapet' },
  'bund-russo-chinese': { height: 21, floors: 5, bays: 7, stone: pale, facade: 'columns', crown: 'pediment' },
  'bund-taiwan': { height: 23, floors: 5, bays: 4, stone: granite, facade: 'columns', crown: 'parapet' },
  'bund-daily-news': { height: 37, floors: 8, bays: 4, stone: sandstone, facade: 'vertical', crown: 'stepped' },
  'bund-chartered': { height: 25, floors: 6, bays: 6, stone: limestone, facade: 'columns', crown: 'pediment' },
  'bund-palace': { height: 30, floors: 7, bays: 3, stone: 0xd0c0ae, facade: 'arches', crown: 'paired' },
  'bund-bank-of-china': { height: 58, floors: 13, bays: 6, stone: granite, facade: 'vertical', crown: 'pagoda' },
  'bund-yokohama': { height: 26, floors: 6, bays: 6, stone: pale, facade: 'columns', crown: 'parapet' },
  'bund-yangtze': { height: 28, floors: 6, bays: 4, stone: limestone, facade: 'arches', crown: 'pediment' },
  'bund-jardine': { height: 28, floors: 6, bays: 9, stone: sandstone, facade: 'columns', crown: 'parapet' },
  'bund-glen-line': { height: 33, floors: 7, bays: 4, stone: granite, facade: 'vertical', crown: 'cupola' },
  'bund-indochina': { height: 23, floors: 5, bays: 5, stone: pale, facade: 'columns', crown: 'pediment' },
  'bund-consulate': { height: 13, floors: 2, bays: 3, stone: sandstone, facade: 'arches', crown: 'hip' },
  'bund-union-church': { height: 12, floors: 2, bays: 3, stone: brick, facade: 'arches', crown: 'gothic' },
} as const satisfies Record<string, Profile>;

export type BundBuildingId = keyof typeof bundProfiles;
export type BundBuilding = {
  id: BundBuildingId;
  footprint: LandmarkFootprint;
  location: Point;
  elevation: number;
};

function hippedRoof(width: number, rise: number, depth: number, top = 0.22) {
  return new CylinderGeometry(top, 1, rise, 4).rotateY(Math.PI / 4)
    .scale(width / Math.SQRT2, 1, depth / Math.SQRT2);
}

function addStreetBuilding(model: SceneMesh, { id, footprint, location, elevation }: BundBuilding) {
  const { height, floors, bays, stone, facade, crown } = bundProfiles[id];
  const { yaw, rings, facadeWidth: width } = footprint;
  const [worldX, worldZ] = location;
  const add = (finish: number, geometry: BufferGeometry) => model.add(finish,
    geometry.rotateY(yaw).translate(worldX, elevation, worldZ));
  const box = (finish: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    add(finish, new BoxGeometry(w, h, d).translate(x, y, z));
  const outline = polygonShape(rings);
  const slab = (finish: number, bottom: number, depth: number) =>
    add(finish, new ExtrudeGeometry(outline, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2)
      .translate(0, bottom, 0));

  slab(stone, 0, height);
  slab(slate, height, 0.48);
  const storey = (height - 3.8) / floors;
  const bayWidth = (width - 1.2) / bays;
  for (const y of [1.3, storey + 2.5, height - 0.72]) {
    box(trim, 0, y, 0, width, y > height - 2 ? 0.8 : 0.47, 0.78);
  }
  for (let bay = 0; bay < bays; bay++) {
    const x = (bay - (bays - 1) / 2) * bayWidth;
    if (facade !== 'arches') {
      const lower = facade === 'columns' ? storey + 3 : 2.7;
      const top = height - 1.5;
      box(trim, x - bayWidth * 0.36, (lower + top) / 2, 0.16,
        bayWidth * 0.19, top - lower, facade === 'columns' ? 0.8 : 0.48);
    }
    for (let floor = 0; floor < floors; floor++) {
      const y = 2.1 + (floor + 0.5) * storey;
      const w = bayWidth * (facade === 'vertical' ? 0.42 : 0.47);
      box(glass, x, y, 0.13, w, storey * 0.53, 0.32);
      if (facade === 'arches' && floor < 2) {
        add(glass, new CylinderGeometry(w / 2, w / 2, 0.36, 10).rotateX(Math.PI / 2)
          .translate(x, y + storey * 0.23, 0.14));
      }
    }
  }
  if (id === 'bund-shanghai-club') {
    for (const x of [-0.31, -0.19, -0.06, 0.06, 0.19, 0.31]) {
      add(stone, new CylinderGeometry(0.39, 0.51, 10.6, 12).translate(x * width, 13.5, 0.61));
      box(stone, x * width, 18.8, 0.61, 1.23, 0.51, 1.20);
    }
    for (const y of [8.1, 19.4, 24.6]) box(stone, 0, y, 0.34, width, 0.82, 1.15);
    box(glass, 0, 2.8, 0.55, width * 0.24, 4.5, 0.28);
    box(slate, 0, 5.0, 1.85, width * 0.36, 0.38, 3.4);
  }
  if (id === 'bund-palace') {
    const salmon = 0xb78469;
    for (let floor = 1; floor < floors; floor++) {
      box(salmon, 0, floor * storey + 2, 0.16, width, 0.46, 0.80);
    }
    for (const x of [-0.45, -0.18, 0.18, 0.45]) {
      box(salmon, x * width, height * 0.54, 0.20, 0.68, height * 0.78, 0.84);
    }
    box(salmon, 0, height - 0.3, 0.19, width, 0.90, 1.10);
  }

  const rear = Math.abs(Math.min(...rings[0]!.map(([, z]) => z)));
  const depth = Math.min(width * 0.75, rear * 0.64, 19);
  const roofZ = -depth * 0.62;
  if (crown === 'pediment') {
    const half = width * 0.22;
    const gable = new Shape([new Vector2(-half, 0), new Vector2(half, 0), new Vector2(0, 3.25)]);
    add(trim, new ExtrudeGeometry(gable, { depth: 0.85, bevelEnabled: false }).translate(0, height, -1.1));
    box(trim, 0, height + 0.4, -0.78, half * 2.2, 0.65, 1.9);
  }
  if (crown === 'hip' || crown === 'gothic') {
    const rise = crown === 'gothic' ? 4.4 : 3.8;
    add(clay, hippedRoof(width * 0.88, rise, depth, crown === 'gothic' ? 0.08 : 0.40)
      .translate(0, height + rise / 2, roofZ));
    if (id === 'bund-union-church') {
      box(brick, 0, height + 4.2, roofZ, 4.5, 8.4, 4.5);
      add(slate, hippedRoof(4.7, 9, 4.7, 0.025).translate(0, height + 12.9, roofZ));
    }
    if (id === 'bund-commercial-bank') {
      for (const x of [-width * 0.29, 0, width * 0.29]) {
        const half = width * 0.13;
        const gable = new Shape([new Vector2(-half, 0), new Vector2(half, 0), new Vector2(0, 3.6)]);
        add(stone, new ExtrudeGeometry(gable, { depth: 1.6, bevelEnabled: false }).translate(x, height - 0.1, -1.5));
      }
    }
  }
  if (crown === 'cupola' || crown === 'paired') {
    const offsets = id === 'bund-union' ? [-width * 0.34] :
      crown === 'paired' ? [-width * 0.35, width * 0.35] : [0];
    const radius = Math.min(width * (crown === 'paired' ? 0.124 : 0.16), 4.8, depth * 0.43);
    for (const x of offsets) {
      const plinthZ = id === 'bund-shanghai-club' || id === 'bund-palace' || id === 'bund-union' ? -radius - 1.0 : roofZ;
      add(stone, new CylinderGeometry(radius, radius, 2.9, 12).translate(x, height + 1.6, plinthZ));
      if (crown === 'paired' || id === 'bund-union') {
        for (let side = 0; side < 6; side++) {
          const yaw = side * Math.PI / 3;
          add(glass, new BoxGeometry(radius * 0.47, 1.68, 0.15).translate(0, 1.82, radius * 0.98)
            .rotateY(yaw).translate(x, height, plinthZ));
        }
      }
      const cap = id === 'bund-palace' ? 0x376f70 : id === 'bund-shanghai-club' ? stone : slate;
      add(cap,
        new SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
          .scale(1, 0.68, 1).translate(x, height + 3.03, plinthZ));
      box(trim, x, height + 3 + radius * 0.68, plinthZ, 0.56, 1.1, 0.56);
    }
  }
  if (crown === 'stepped' || crown === 'pagoda') {
    box(stone, 0, height + 1.8, roofZ, width * 0.72, 3.6, depth);
    box(stone, 0, height + 4.5, roofZ, width * 0.49, 1.8, depth * 0.77);
    if (crown === 'pagoda') {
      add(green, hippedRoof(width * 0.78, 2.8, depth * 1.14, 0.53).translate(0, height + 4.3, roofZ));
      add(green, hippedRoof(width * 0.54, 2.2, depth * 0.78, 0.42).translate(0, height + 6.5, roofZ));
    }
  }
}

export function createBundStreet(buildings: BundBuilding[]) {
  const batch = new SceneMesh();
  for (const building of buildings) addStreetBuilding(batch, building);
  return batch.build();
}

export function createPeoplesHeroesMonument() {
  const model = new SceneMesh();
  const concrete = 0xbabfb6;
  model.add(0x85877d, new CylinderGeometry(20.5, 21, 2.6, 48).translate(0, -0.82, 0));
  model.add(0xa4a195, new CylinderGeometry(19.9, 20.5, 0.32, 48).translate(0, 0.57, 0));
  model.box(0xa4a195, [-26.4, 0.28, -0.8], [23, 0.52, 12.8]);
  const arc = Array.from({ length: 40 }, (_, i) => -2.51 + i * 5.02 / 39);
  for (const [inner, outer, bottom, height, finish] of [
    [16.1, 19.4, 0.65, 1.9, 0x858477], [18.1, 19.75, 2.25, 0.41, concrete],
    [16.55, 18.1, 2.50, 0.25, 0x687b59],
  ] as const) {
    const point = (angle: number, radius: number): Point => [radius * Math.cos(angle), radius * Math.sin(angle)];
    const ring = [...arc.map(angle => point(angle, outer)), ...arc.slice().reverse().map(angle => point(angle, inner))];
    model.add(finish, new ExtrudeGeometry(polygonShape([ring]), { depth: height, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }
  for (let arm = 0; arm < 3; arm++) {
    const angle = arm * Math.PI * 2 / 3 + 0.3;
    const baseX = 6.1, crownX = 1.55, lower = 0.61, upper = 24.3;
    const span = Math.hypot(baseX - crownX, upper - lower);
    const tilt = Math.atan2(baseX - crownX, upper - lower);
    model.add(concrete, new CylinderGeometry(1.24, 2.9, span, 4).rotateY(Math.PI / 4)
      .rotateZ(tilt).translate((baseX + crownX) / 2, (upper + lower) / 2, 0).rotateY(angle));
  }
  return model.build();
}

export function createBundSignalTower() {
  const model = new SceneMesh();
  model.add(brick, new CylinderGeometry(4.4, 4.7, 5.2, 20).translate(0, 2.6, 0));
  model.add(pale, new CylinderGeometry(1.6, 2.34, 24, 20).translate(0, 16.9, 0));
  model.add(pale, new CylinderGeometry(2.95, 2.2, 1.6, 20).translate(0, 29.7, 0));
  model.add(brick, new CylinderGeometry(2.23, 2.23, 4.5, 20).translate(0, 32.2, 0));
  model.add(slate, new CylinderGeometry(0.3, 2.68, 3.4, 20).translate(0, 35.3, 0));
  model.add(slate, new CylinderGeometry(0.16, 0.18, 8, 8).translate(0, 40.2, 0));
  model.box(slate, [0, 42.9, 0], [4, 0.24, 0.22]);
  return model.build();
}

export function createChenYiStatue() {
  const model = new SceneMesh();
  const bronze = 0x454c41;
  model.box(granite, [0, 0.95, 0], [4.0, 1.9, 3.2]);
  for (const side of [-1, 1]) {
    model.box(bronze, [side * 0.27, 2.7, 0], [0.39, 1.6, 0.51]);
    model.add(bronze, new BoxGeometry(0.29, 1.25, 0.36)
      .rotateZ(side * -0.12).translate(side * 0.59, 4.0, -0.12));
  }
  model.add(bronze, new CylinderGeometry(0.64, 0.48, 1.3, 8).translate(0, 4.12, 0));
  model.add(bronze, new SphereGeometry(0.39, 12, 8).scale(0.85, 1.2, 0.93).translate(0, 5.11, 0));
  return model.build();
}
