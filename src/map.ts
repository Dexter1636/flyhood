import {
  BufferGeometry, Color, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createOrientalPearl } from './oriental-pearl';
import { createJinMao, createShanghaiTower, createWorldFinancialCenter } from './lujiazui-towers';

const createLandmark = {
  'oriental-pearl': createOrientalPearl,
  'shanghai-tower': createShanghaiTower,
  'world-financial-center': createWorldFinancialCenter,
  'jin-mao': createJinMao,
};

type LandmarkId = keyof typeof createLandmark;
type Point = readonly [x: number, z: number];
type Rings = readonly (readonly Point[])[];
type Building = {
  rings: Rings;
  height: number;
  tone: 0 | 1 | 2 | 3;
};

export type MapTile = {
  landmarks: Partial<Record<LandmarkId, Point>>;
  buildings: Building[];
  water: Rings[];
  green: Rings[];
  roads: Rings[];
  bridges: Rings[];
};

function polygonShape([outer, ...holes]: Rings): Shape {
  if (!outer?.length) throw new Error('Empty polygon in map tile.');
  const outline = (ring: readonly Point[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const shape = new Shape(outline(outer));
  for (const hole of holes) shape.holes.push(new Path(outline(hole)));
  return shape;
}

function addBatch(map: Group, parts: BufferGeometry[], makeMaterial: () => MeshStandardMaterial): void {
  if (parts.length === 0) return;
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error('Incompatible geometry in map tile.');
  const mesh = new Mesh(geometry, makeMaterial());
  mesh.rotation.x = -Math.PI / 2;
  map.add(mesh);
}

function groundLayer(map: Group, polygons: Rings[], color: number, y: number): void {
  const parts = polygons.map(rings => new ShapeGeometry(polygonShape(rings)).translate(0, 0, y));
  addBatch(map, parts, () => new MeshStandardMaterial({ color, roughness: 0.92 }));
}

const roof = new Color(0xc2c1ad);
const facades = [
  new Color(0xadb5b0), new Color(0x9d9d91), new Color(0xb6afa0), new Color(0x9caeab),
] as const;
const towerFacade = new Color(0x8ba6ad);

function coloredBuilding(building: Building, facade: Color): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(polygonShape(building.rings), {
    depth: building.height, bevelEnabled: false,
  });
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (const { start, count, materialIndex } of geometry.groups) {
    const color = materialIndex === 0 ? roof : facade;
    for (let i = start; i < start + count; i++) color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createGround(): Mesh {
  const ground = new Mesh(
    new PlaneGeometry(20_000, 20_000),
    new MeshStandardMaterial({ color: 0xa1aa93, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  return ground;
}

export function createMapTile(tile: MapTile): Group {
  const map = new Group();
  groundLayer(map, tile.green, 0x748e69, 0.18);
  groundLayer(map, tile.roads, 0xb2b5a7, 0.26);
  groundLayer(map, tile.water, 0x527d82, 0.45);
  groundLayer(map, tile.bridges, 0x9faba3, 5);

  const low: BufferGeometry[] = [];
  const tall: BufferGeometry[] = [];
  for (const building of tile.buildings) {
    if (building.height > 90) tall.push(coloredBuilding(building, towerFacade));
    else low.push(coloredBuilding(building, facades[building.tone]));
  }
  addBatch(map, low, () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  addBatch(map, tall, () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.58 }));

  for (const id of Object.keys(createLandmark) as LandmarkId[]) {
    const point = tile.landmarks[id];
    if (!point) continue;
    const landmark = createLandmark[id]();
    landmark.position.set(point[0], 0, point[1]);
    map.add(landmark);
  }
  return map;
}
