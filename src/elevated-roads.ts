import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { SceneMesh } from './scene-mesh';
import type { TerrainGrid } from './terrain-grid';

type Point3 = readonly [x: number, y: number, z: number];
type Deck = readonly [corners: readonly [Point3, Point3, Point3, Point3], thickness: number];
type Pier = readonly [x: number, y: number, z: number, width: number];
type CableTower = readonly [
  x: number, deckY: number, z: number, dx: number, dz: number, span: number,
  towerTop: number, deckWidth: number, taper: number, shape?: 'a-frame',
];
type TrussBridge = readonly [
  x: number, deckY: number, z: number, dx: number, dz: number, span: number, width: number, height: number,
];
type ArchBridge = readonly [
  x: number, springY: number, z: number, dx: number, dz: number, span: number,
  width: number, rise: number, deckY: number,
];
export type ElevatedRoads = {
  decks?: Deck[];
  guideways?: Deck[];
  piers?: Pier[];
  cableTowers?: CableTower[];
  trussBridges?: TrussBridge[];
  archBridges?: ArchBridge[];
};

function validTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && Array.from(value).every(Number.isFinite);
}

function validSpan(value: unknown, length: number): value is number[] {
  return validTuple(value, length) && Math.abs(Math.hypot(value[3]!, value[4]!) - 1) < 0.001 && value[5]! > 0;
}

export function validElevatedRoads(tile: ElevatedRoads): boolean {
  const validDecks = (decks: Deck[] | undefined) => decks === undefined || Array.isArray(decks) && decks.every(deck =>
    Array.isArray(deck) && deck.length === 2 && Array.isArray(deck[0]) && deck[0].length === 4 &&
    deck[0].every(point => validTuple(point, 3)) && Number.isFinite(deck[1]) && deck[1] > 0);
  return validDecks(tile.decks) && validDecks(tile.guideways) &&
    (tile.piers === undefined || Array.isArray(tile.piers) &&
      tile.piers.every(pier => validTuple(pier, 4) && pier[3] > 0)) &&
    (tile.cableTowers === undefined || Array.isArray(tile.cableTowers) &&
      tile.cableTowers.every(tower => Array.isArray(tower) &&
        (tower.length === 9 || tower.length === 10 && tower[9] === 'a-frame') &&
        validSpan(tower.slice(0, 9), 9) &&
        tower[6] > tower[1] && tower[7] > 0 && tower[8] >= 0 && tower[8] < 1)) &&
    (tile.trussBridges === undefined || Array.isArray(tile.trussBridges) &&
      tile.trussBridges.every(bridge => validSpan(bridge, 8) && bridge[6] > 0 && bridge[7] > 0)) &&
    (tile.archBridges === undefined || Array.isArray(tile.archBridges) &&
      tile.archBridges.every(bridge => validSpan(bridge, 9) && bridge[6] > 0 &&
        bridge[8] > bridge[1] && bridge[8] < bridge[1] + bridge[7]));
}

const deckColor = 0x636b6a;
const edgeColor = 0xc0c5b9;
const concrete = 0x88958e;

function makeDecks(decks: Deck[], guideway = false): Group {
  const group = new Group();
  const tops: number[] = [];
  const sides: number[] = [];
  const shoulders: number[] = [];
  function quad(buffer: number[], a: Point3, b: Point3, c: Point3, d: Point3) {
    buffer.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  function shoulder(edge: Point3, across: Point3, metres: number): Point3 {
    const fraction = metres / Math.hypot(across[0] - edge[0], across[2] - edge[2]);
    return [edge[0] + (across[0] - edge[0]) * fraction, edge[1] + 0.045,
      edge[2] + (across[2] - edge[2]) * fraction];
  }
  for (const [[a, b, c, d], thickness] of decks) {
    const lower = ([x, y, z]: Point3): Point3 => [x, y - thickness, z];
    quad(tops, a, b, c, d);
    quad(sides, b, a, lower(a), lower(b));
    quad(sides, d, c, lower(c), lower(d));
    quad(sides, lower(d), lower(c), lower(b), lower(a));
    if (!guideway) {
      quad(shoulders, shoulder(a, d, 0.16), shoulder(b, c, 0.16), shoulder(b, c, 0.53), shoulder(a, d, 0.53));
      quad(shoulders, shoulder(d, a, 0.53), shoulder(c, b, 0.53), shoulder(c, b, 0.16), shoulder(d, a, 0.16));
    }
  }
  for (const [buffer, color] of [[tops, guideway ? 0xb1b7af : deckColor], [sides, concrete], [shoulders, edgeColor]] as const) {
    if (!buffer.length) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(buffer, 3));
    geometry.computeVertexNormals();
    group.add(new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85 })));
  }
  return group;
}

function member(model: SceneMesh, color: number, from: Point3, to: Point3, radius: number, tip = radius) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const geometry = new CylinderGeometry(tip, radius, Math.hypot(dx, dy, dz), 6)
    .rotateZ(-Math.atan2(Math.hypot(dx, dz), dy)).rotateY(-Math.atan2(dz, dx))
    .translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
  model.add(color, geometry);
}

function createCableTower(tower: CableTower, terrain?: TerrainGrid): Group {
  const [x, deck, z, dx, dz, span, top, width, taper, shape] = tower;
  const bottom = Math.min(terrain?.height(x, z) ?? 0, deck - 5) - 1;
  const towerHeight = top - deck;
  const structure = new SceneMesh();
  const aFrame = shape === 'a-frame';
  const invertedY = !aFrame && taper > 0.5;
  const paint = aFrame ? 0xdbd9ce : invertedY ? 0xd9d3bc : 0xc3b9a5;
  const cable = 0xd1d9cf;
  const halfWidth = width / 2 + 2;
  const legTop = invertedY ? deck + towerHeight * 0.62 : top;
  const legTopHalfWidth = halfWidth * (1 - taper);
  for (const side of [-1, 1]) {
    const foot = side * halfWidth;
    const crown = side * legTopHalfWidth;
    const base = aFrame ? foot + (foot - crown) * (deck - bottom) / towerHeight : foot;
    if (aFrame) {
      structure.box(concrete, [0, bottom + 0.5, base], [16, 3, 15]);
      member(structure, paint, [0, bottom, base], [0, top, crown], 5.5, 3.1);
    } else {
      structure.box(concrete, [0, (deck + bottom) / 2, foot], [9, deck - bottom, 7]);
      member(structure, paint, [0, deck - 1, foot], [0, legTop, crown], invertedY ? 6.2 : 5.2, 4);
    }
    const stays = aFrame ? 21 : 12;
    const anchor = side * (width / 2 - 1);
    const radius = aFrame ? 0.28 : 0.48;
    for (let stay = 0; stay < stays; stay++) {
      const t = stay / (stays - 1);
      const elevation = top - towerHeight * (0.08 + t * (invertedY ? 0.26 : aFrame ? 0.44 : 0.38));
      const across = invertedY ? side * 3.9 : crown + (foot - crown) * (top - elevation) / towerHeight;
      const reach = span * (0.47 - (aFrame ? 0.40 : 0.33) * t);
      member(structure, cable, [0, elevation, across], [reach, deck + 0.65, anchor], radius);
      member(structure, cable, [0, elevation, across],
        [-reach * (aFrame ? 0.72 : 0.59), aFrame ? deck + 0.65 : deck - reach * 0.028, anchor], radius);
    }
  }
  if (invertedY) {
    member(structure, paint, [0, legTop - 8, 0], [0, top, 0], 7.6, 4.5);
  } else if (aFrame) {
    structure.box(paint, [0, top - towerHeight * 0.58, 0], [7, 8, width * 0.67]);
    structure.box(paint, [0, top - 1, 0], [10, 4, 2 * legTopHalfWidth + 8]);
  } else {
    structure.box(paint, [0, top - 18, 0], [8, 5.5, width * 0.94]);
    structure.box(paint, [0, top - 3, 0], [8, 6, 2 * legTopHalfWidth + 6]);
  }
  structure.box(concrete, [0, deck - 3.1, 0], [10, 4.5, width + 6]);
  const group = structure.build();
  group.rotation.y = -Math.atan2(dz, dx);
  group.position.set(x, 0, z);
  return group;
}

function createTrussBridge([x, y, z, dx, dz, span, width, height]: TrussBridge): Group {
  const structure = new SceneMesh();
  const steel = 0x667678;
  const halfWidth = width / 2 - 2;
  const bay = span / 12;

  // Two six-bay through spans. The upper chord runs flat over the middle
  // four bays and drops to the deck at each abutment and the river pier.
  for (const start of [-span / 2, 0]) {
    for (let i = 0; i < 6; i++) {
      const a = start + i * bay, b = a + bay;
      const low = 0.5;
      const upperA = i === 0 ? low : height;
      const upperB = i === 5 ? low : height;
      for (const side of [-halfWidth, halfWidth]) {
        member(structure, steel, [a, low, side], [b, low, side], 0.35);
        member(structure, steel, [a, upperA, side], [b, upperB, side], 0.34);
        if (i > 0 && i < 5) {
          member(structure, steel, [a, low, side], [a, height, side], 0.23);
          if (i < 3) member(structure, steel, [a, height, side], [b, low, side], 0.22);
          else member(structure, steel, [a, low, side], [b, height, side], 0.22);
        }
      }
      if (i < 5) {
        member(structure, steel, [b, height, -halfWidth], [b, height, halfWidth], 0.25);
      }
      if (i > 0 && i < 5) {
        member(structure, steel, [a, height, -halfWidth], [b, height, halfWidth], 0.15);
        member(structure, steel, [a, height, halfWidth], [b, height, -halfWidth], 0.15);
      }
    }
  }
  const group = structure.build();
  group.position.set(x, y, z);
  group.rotation.y = -Math.atan2(dz, dx);
  return group;
}

function createArchBridge([x, y, z, dx, dz, span, width, rise, deckY]: ArchBridge): Group {
  const structure = new SceneMesh();
  const steel = 0xc2cece;
  const hanger = 0xd7ddd8;
  const road = deckY - y;
  const bays = 36;
  const rib = (index: number, side: number): Point3 => {
    const t = 2 * index / bays - 1;
    const y = rise * (1 - t * t);
    return [t * span / 2, y, side * (width / 2 - 3.5 * y / rise)];
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < bays; i++) {
      const a = rib(i, side);
      const b = rib(i + 1, side);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      structure.add(steel, new BoxGeometry(length + 1.8, 4.8, 3.1)
        .rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0]))
        .rotateY(-Math.atan2(b[2] - a[2], b[0] - a[0]))
        .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
      if (a[1] > road + 3) member(structure, hanger, a, [a[0], road, side * width / 2], 0.22);
    }
  }
  for (let i = 2; i < bays; i += 2) {
    const left = rib(i, -1);
    const right = rib(i, 1);
    // Keep transverse braces clear of the traffic deck near the arch feet.
    if (left[1] > road + 9 || left[1] < road - 9) member(structure, steel, left, right, 1.15);
  }
  for (const end of [-1, 1]) {
    const at = end * span / 2;
    for (const side of [-1, 1]) {
      structure.box(concrete, [at, -3, side * width / 2], [14, 10, 9]);
    }
  }
  const group = structure.build();
  group.position.set(x, y, z);
  group.rotation.y = -Math.atan2(dz, dx);
  return group;
}

export function addElevatedRoads(map: Group, roads: ElevatedRoads, terrain?: TerrainGrid, structures?: Object3D[]): void {
  function addStructure(group: Group): void {
    map.add(group);
    structures?.push(group);
  }
  if (roads.decks?.length) map.add(makeDecks(roads.decks));
  if (roads.guideways?.length) map.add(makeDecks(roads.guideways, true));
  if (roads.piers?.length) {
    const supports = new SceneMesh();
    for (const [x, top, z, width] of roads.piers) {
      const bottom = (terrain?.height(x, z) ?? 0) - 0.7;
      if (top - bottom < 1) continue;
      supports.box(concrete, [x, (bottom + top) / 2, z], [width, top - bottom, width]);
      supports.box(concrete, [x, top - 0.5, z], [width * 1.5, 1, width * 1.5]);
    }
    addStructure(supports.build());
  }
  for (const tower of roads.cableTowers ?? []) addStructure(createCableTower(tower, terrain));
  for (const bridge of roads.trussBridges ?? []) addStructure(createTrussBridge(bridge));
  for (const bridge of roads.archBridges ?? []) addStructure(createArchBridge(bridge));
}
